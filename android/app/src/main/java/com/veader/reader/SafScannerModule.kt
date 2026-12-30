package com.veader.reader

import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Base64
import androidx.documentfile.provider.DocumentFile
import com.facebook.react.bridge.*
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry
import org.apache.commons.compress.archivers.zip.ZipFile
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.util.zip.ZipInputStream

class SafScannerModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "SafScanner"
  private val worker = NativeWorker()

  @ReactMethod
  fun scan(rootUri: String, promise: Promise) = worker.submit(promise) {
    try {
      val root = DocumentFile.fromTreeUri(reactApplicationContext, Uri.parse(rootUri)) ?: throw Exception("无法打开已授权目录")
      val series = Arguments.createArray()
      root.listFiles().filter { it.isDirectory }.forEach { folder ->
        val chapters = Arguments.createArray()
        collectBooks(folder, chapters)
        if (chapters.size() > 0) {
          val item = Arguments.createMap(); item.putString("name", folder.name ?: "未命名作品"); item.putString("uri", folder.uri.toString()); item.putArray("chapters", chapters); series.pushMap(item)
        }
      }
      promise.resolve(series)
    } catch (error: Exception) { promise.reject("SAF_SCAN_FAILED", error.message, error) }
  }

  @ReactMethod
  fun epubVersion(uri: String, promise: Promise) = worker.submit(promise) {
    val version = runCatching {
      val doc = DocumentFile.fromSingleUri(reactApplicationContext, Uri.parse(uri))
      val modified = doc?.lastModified() ?: 0L
      if (modified > 0L) "$modified:${doc?.length()}" else null
    }.getOrNull()
    promise.resolve(version)
  }

  @ReactMethod
  fun scanEpub(uri: String, promise: Promise) = worker.submit(promise) {
    try {
      val scan = scanEpubArchive(uri)
      val result = Arguments.createMap()
      result.putString("title", scan.title)
      result.putString("author", scan.author)
      result.putString("direction", scan.direction)
      val pages = Arguments.createArray()
      scan.pages.forEach { pages.pushString(it) }
      result.putArray("pages", pages)
      promise.resolve(result)
    } catch (error: Exception) { promise.reject("EPUB_SCAN_FAILED", error.message, error) }
  }

  @ReactMethod
  fun extractEpubEntry(uri: String, entryName: String, promise: Promise) = worker.submit(promise) {
    try {
      var bytes: ByteArray? = null
      openInput(uri).use { input ->
        ZipInputStream(input).use { zip ->
          while (true) {
            val entry = zip.nextEntry ?: break
            if (!entry.isDirectory && normalizePath(entry.name) == normalizePath(entryName)) {
              bytes = zip.readBytes()
              break
            }
          }
        }
      }
      if (bytes == null) throw Exception("EPUB 页面不存在")
      promise.resolve(Base64.encodeToString(bytes!!, Base64.NO_WRAP))
    } catch (error: Exception) { promise.reject("EPUB_ENTRY_FAILED", error.message, error) }
  }

  @ReactMethod
  fun extractEpubEntries(uri: String, entries: ReadableArray, targetDirUri: String, fileNames: ReadableArray, promise: Promise) = worker.submit(promise) {
    try {
      val wanted = mutableMapOf<String, String>()
      val count = minOf(entries.size(), fileNames.size())
      for (index in 0 until count) {
        val entry = entries.getString(index) ?: continue
        val fileName = fileNames.getString(index) ?: continue
        wanted[normalizePath(entry)] = fileName
      }
      val directory = File(Uri.parse(targetDirUri).path ?: throw Exception("无效的缓存目录"))
      if (!directory.exists() && !directory.mkdirs()) throw Exception("无法创建页面缓存目录")
      val written = Arguments.createArray()
      val archive = directZip(uri)
      if (archive != null) {
        archive.use { extractPages(it.zip, wanted, directory, written) }
      } else {
        ZipInputStream(openInput(uri).buffered()).use { zip ->
          while (wanted.isNotEmpty()) {
            val entry = zip.nextEntry ?: break
            val fileName = if (!entry.isDirectory) wanted.remove(normalizePath(entry.name)) else null
            if (fileName != null) {
              writePage(directory, fileName, zip)
              written.pushString(fileName)
            }
          }
        }
      }
      promise.resolve(written)
    } catch (error: Exception) { promise.reject("EPUB_ENTRIES_FAILED", error.message, error) }
  }

  // Keep one zero-copy random-access handle per active archive via FileChannel + Commons Compress.
  // This avoids /proc/self/fd failures on Android 11+ SAF and eliminates copying 100MB+ EPUBs to cache.
  private class LocalZipArchive(
    val zip: ZipFile,
    private val release: () -> Unit,
  ) : AutoCloseable {
    override fun close() {
      try { runCatching { zip.close() } } finally { runCatching { release() } }
    }
  }

  private val archives = mutableMapOf<String, LocalZipArchive>()

  private fun directZip(uri: String): LocalZipArchive? {
    val parsed = Uri.parse(uri)
    return try {
      if (parsed.scheme == "file") {
        val raf = RandomAccessFile(requireNotNull(parsed.path), "r")
        try {
          val zip = ZipFile.builder().setSeekableByteChannel(raf.channel).setIgnoreLocalFileHeader(true).get()
          LocalZipArchive(zip) { raf.close() }
        } catch (error: Exception) {
          raf.close()
          throw error
        }
      } else {
        val descriptor: ParcelFileDescriptor = reactApplicationContext.contentResolver.openFileDescriptor(parsed, "r")
          ?: return null
        if (descriptor.statSize <= 0L) {
          descriptor.close()
          return null
        }
        val stream = FileInputStream(descriptor.fileDescriptor)
        try {
          val channel = stream.channel
          // Verify the underlying descriptor is truly seekable before building the ZIP directory
          val size = channel.size()
          if (size <= 0L) {
            stream.close()
            descriptor.close()
            return null
          }
          val zip = ZipFile.builder().setSeekableByteChannel(channel).setIgnoreLocalFileHeader(true).get()
          LocalZipArchive(zip) {
            try { stream.close() } finally { descriptor.close() }
          }
        } catch (error: Exception) {
          runCatching { stream.close() }
          runCatching { descriptor.close() }
          throw error
        }
      }
    } catch (_: Exception) { null }
  }

  @ReactMethod
  fun prepareEpubSession(uri: String, sessionId: String, promise: Promise) = worker.submit(promise) {
    try {
      val key = safeSession(sessionId)
      archives.getOrPut(key) {
        directZip(uri) ?: run {
          val directory = File(reactApplicationContext.cacheDir, "epub-archives")
          directory.mkdirs()
          val target = File(directory, "$key.epub")
          try {
            openInput(uri).use { input -> FileOutputStream(target).use { input.copyTo(it, 256 * 1024) } }
            val raf = RandomAccessFile(target, "r")
            try {
              val zip = ZipFile.builder().setSeekableByteChannel(raf.channel).setIgnoreLocalFileHeader(true).get()
              LocalZipArchive(zip) { raf.close() }
            } catch (error: Exception) {
              raf.close()
              throw error
            }
          } catch (error: Exception) {
            target.delete()
            throw error
          }
        }
      }
      promise.resolve(key)
    } catch (error: Exception) { promise.reject("EPUB_SESSION_FAILED", error.message, error) }
  }

  override fun invalidate() {
    worker.shutdown {
      archives.values.forEach { runCatching { it.close() } }
      archives.clear()
    }
    super.invalidate()
  }

  private fun extractPages(zip: ZipFile, wanted: Map<String, String>, directory: File, written: WritableArray) {
    val entriesByNormalized = lazy {
      val map = mutableMapOf<String, ZipArchiveEntry>()
      for (entry in zip.entries) {
        if (!entry.isDirectory) map[normalizePath(entry.name)] = entry
      }
      map
    }
    wanted.forEach { (entryName, fileName) ->
      val entry = zip.getEntry(entryName) ?: entriesByNormalized.value[normalizePath(entryName)]
        ?: throw Exception("EPUB 页面不存在")
      zip.getInputStream(entry).use { writePage(directory, fileName, it) }
      written.pushString(fileName)
    }
  }

  @ReactMethod
  fun extractEpubEntriesFromSession(archiveUri: String, entries: ReadableArray, targetDirUri: String, fileNames: ReadableArray, promise: Promise) = worker.submit(promise) {
    try {
      val wanted = mutableMapOf<String, String>()
      val count = minOf(entries.size(), fileNames.size())
      for (index in 0 until count) {
        val entry = entries.getString(index) ?: continue
        val fileName = fileNames.getString(index) ?: continue
        wanted[normalizePath(entry)] = fileName
      }
      val directory = File(Uri.parse(targetDirUri).path ?: throw Exception("无效的缓存目录"))
      if (!directory.exists() && !directory.mkdirs()) throw Exception("无法创建页面缓存目录")
      val archive = archives[archiveUri] ?: throw Exception("无效的 EPUB 会话")
      val written = Arguments.createArray()
      extractPages(archive.zip, wanted, directory, written)
      promise.resolve(written)
    } catch (error: Exception) { promise.reject("EPUB_SESSION_ENTRY_FAILED", error.message, error) }
  }

  @ReactMethod
  fun releaseEpubSession(sessionId: String, promise: Promise) = worker.submit(promise) {
    try {
      archives.remove(safeSession(sessionId))?.close()
      val target = File(File(reactApplicationContext.cacheDir, "epub-archives"), "${safeSession(sessionId)}.epub")
      if (target.exists()) target.delete()
      promise.resolve(null)
    } catch (error: Exception) { promise.reject("EPUB_SESSION_RELEASE_FAILED", error.message, error) }
  }

  private fun scanEpubArchive(uri: String): EpubScan {
    val archive = directZip(uri)
    if (archive != null) {
      return archive.use { local ->
        val zip = local.zip
        val names = mutableSetOf<String>()
        val entryMap = mutableMapOf<String, ZipArchiveEntry>()
        for (entry in zip.entries) {
          val name = normalizePath(entry.name)
          names.add(name)
          if (!entry.isDirectory) entryMap[name] = entry
        }
        val budget = EpubMarkupBudget()
        parseEpubFast(names) { path ->
          val entry = entryMap[path] ?: return@parseEpubFast null
          zip.getInputStream(entry).use { budget.read(it, entry.size) }
        }
      }
    }
    val names = mutableSetOf<String>()
    val xmlEntries = mutableMapOf<String, ByteArray>()
    val budget = EpubMarkupBudget()
    ZipInputStream(openInput(uri).buffered()).use { zip ->
      while (true) {
        val entry = zip.nextEntry ?: break
        val name = normalizePath(entry.name)
        names.add(name)
        if (!entry.isDirectory && name.substringAfterLast('.').lowercase() in markupExtensions) {
          xmlEntries[name] = budget.read(zip, entry.size)
        }
      }
    }
    return parseEpubIndex(names, xmlEntries)
  }

  private fun openInput(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == "file") FileInputStream(parsed.path ?: throw Exception("无效文件路径"))
    else reactApplicationContext.contentResolver.openInputStream(parsed) ?: throw Exception("无法读取 EPUB")
  }

  private fun safeSession(value: String): String = value.replace(Regex("[^A-Za-z0-9._-]"), "_").take(120)

  private fun collectBooks(folder: DocumentFile, result: WritableArray) {
    folder.listFiles().forEach { file ->
      if (file.isDirectory) collectBooks(file, result)
      else if ((file.name ?: "").lowercase().let { it.endsWith(".epub") || it.endsWith(".pdf") || it.endsWith(".mobi") }) {
        val item = Arguments.createMap(); item.putString("name", file.name); item.putString("uri", file.uri.toString()); result.pushMap(item)
      }
    }
  }
}

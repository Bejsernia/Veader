package com.veader.reader

import android.net.Uri
import android.util.Base64
import androidx.documentfile.provider.DocumentFile
import com.facebook.react.bridge.*
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.net.URLDecoder
import java.util.zip.ZipInputStream
import java.util.zip.ZipFile
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Document

class SafScannerModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "SafScanner"

  @ReactMethod
  fun scan(rootUri: String, promise: Promise) {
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
  fun epubVersion(uri: String, promise: Promise) {
    val version = runCatching {
      val doc = DocumentFile.fromSingleUri(reactApplicationContext, Uri.parse(uri))
      val modified = doc?.lastModified() ?: 0L
      if (modified > 0L) "$modified:${doc?.length()}" else null
    }.getOrNull()
    promise.resolve(version)
  }

  @ReactMethod
  fun scanEpub(uri: String, promise: Promise) {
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
  fun extractEpubEntry(uri: String, entryName: String, promise: Promise) {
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
  fun extractEpubEntries(uri: String, entries: ReadableArray, targetDirUri: String, fileNames: ReadableArray, promise: Promise) {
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
        archive.use { extractPages(it, wanted, directory, written) }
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

  // Keep one random-access handle per active archive. Some SAF providers
  // expose a pipe, or disallow reopening the descriptor through procfs.
  private val archives = mutableMapOf<String, ZipFile>()

  private fun directZip(uri: String): ZipFile? = try {
    val parsed = Uri.parse(uri)
    if (parsed.scheme == "file") ZipFile(requireNotNull(parsed.path))
    else reactApplicationContext.contentResolver.openFileDescriptor(parsed, "r")?.use {
      if (it.statSize > 0L) ZipFile("/proc/self/fd/${it.fd}") else null
    }
  } catch (_: Exception) { null }

  @ReactMethod
  fun prepareEpubSession(uri: String, sessionId: String, promise: Promise) {
    try {
      val key = safeSession(sessionId)
      archives.getOrPut(key) {
        directZip(uri) ?: run {
          val directory = File(reactApplicationContext.cacheDir, "epub-archives")
          directory.mkdirs()
          val target = File(directory, "$key.epub")
          try {
            openInput(uri).use { input -> FileOutputStream(target).use { input.copyTo(it, 256 * 1024) } }
            ZipFile(target)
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
    archives.values.forEach { runCatching { it.close() } }
    archives.clear()
    super.invalidate()
  }

  private fun extractPages(zip: ZipFile, wanted: Map<String, String>, directory: File, written: WritableArray) {
    wanted.forEach { (entryName, fileName) ->
      val entry = zip.getEntry(entryName) ?: throw Exception("EPUB 页面不存在")
      zip.getInputStream(entry).use { writePage(directory, fileName, it) }
      written.pushString(fileName)
    }
  }

  private fun writePage(directory: File, fileName: String, input: InputStream) {
    require(File(fileName).name == fileName)
    val temp = File.createTempFile("page-", ".part", directory)
    try {
      temp.outputStream().use { input.copyTo(it, 256 * 1024) }
      check(temp.length() > 0 && temp.renameTo(File(directory, fileName))) { "无法保存 EPUB 页面" }
    } finally { temp.delete() }
  }

  @ReactMethod
  fun extractEpubEntriesFromSession(archiveUri: String, entries: ReadableArray, targetDirUri: String, fileNames: ReadableArray, promise: Promise) {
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
      extractPages(archive, wanted, directory, written)
      promise.resolve(written)
    } catch (error: Exception) { promise.reject("EPUB_SESSION_ENTRY_FAILED", error.message, error) }
  }

  @ReactMethod
  fun releaseEpubSession(sessionId: String, promise: Promise) {
    try {
      archives.remove(safeSession(sessionId))?.close()
      val target = File(File(reactApplicationContext.cacheDir, "epub-archives"), "${safeSession(sessionId)}.epub")
      if (target.exists()) target.delete()
      promise.resolve(null)
    } catch (error: Exception) { promise.reject("EPUB_SESSION_RELEASE_FAILED", error.message, error) }
  }

  private data class EpubScan(val title: String, val author: String, val direction: String, val pages: List<String>)

  private val markupExtensions = setOf("xml", "opf", "xhtml", "html", "htm")

  private fun scanEpubArchive(uri: String): EpubScan {
    val names = mutableSetOf<String>()
    val xmlEntries = mutableMapOf<String, ByteArray>()
    fun collect(entry: java.util.zip.ZipEntry, read: () -> ByteArray) {
      val name = normalizePath(entry.name)
      names.add(name)
      if (!entry.isDirectory && name.substringAfterLast('.').lowercase() in markupExtensions) {
        xmlEntries[name] = read()
      }
    }
    val archive = directZip(uri)
    if (archive != null) {
      archive.use { zip ->
        for (entry in zip.entries()) collect(entry) { zip.getInputStream(entry).use { it.readBytes() } }
      }
    } else {
      ZipInputStream(openInput(uri).buffered()).use { zip ->
        while (true) collect(zip.nextEntry ?: break) { zip.readBytes() }
      }
    }
    val container = xmlEntries["META-INF/container.xml"] ?: throw Exception("EPUB 缺少 container.xml")
    val containerDoc = parseXml(container) ?: throw Exception("EPUB container.xml 无法解析")
    val opfPath = elements(containerDoc, "rootfile").firstOrNull()?.getAttribute("full-path")?.let(::normalizePath)
      ?: throw Exception("EPUB 缺少 OPF 路径")
    val opf = parseXml(xmlEntries[opfPath] ?: throw Exception("EPUB 缺少 OPF 文件")) ?: throw Exception("EPUB OPF 无法解析")
    val manifest = elements(opf, "item").associate { it.getAttribute("id") to it.getAttribute("href") }
    val spine = elements(opf, "itemref").map { it.getAttribute("idref") }
    val basePath = opfPath.substringBeforeLast('/', "")
    val pages = mutableListOf<String>()
    val imageRegex = Regex("""<(?:img|image)[^>]+(?:src|href)\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
    spine.forEach { idref ->
      val href = manifest[idref] ?: return@forEach
      val chapterPath = resolvePath(basePath, href)
      val chapter = xmlEntries[chapterPath]?.toString(Charsets.UTF_8) ?: return@forEach
      val chapterDir = chapterPath.substringBeforeLast('/', "")
      imageRegex.findAll(chapter).forEach { match ->
        val source = match.groupValues.getOrNull(1) ?: return@forEach
        val imagePath = resolvePath(chapterDir, source.substringBefore('#').substringBefore('?'))
        if (imagePath in names) pages.add(imagePath)
      }
    }
    if (pages.isEmpty()) throw Exception("EPUB 中没有找到漫画页面")
    val metadata = elements(opf, "metadata").firstOrNull()
    val title = metadata?.let { elements(it, "title").firstOrNull()?.textContent?.trim() }.orEmpty()
    val author = metadata?.let { elements(it, "creator").map { creator -> creator.textContent.trim() }.filter(String::isNotEmpty).distinct().joinToString("、") }.orEmpty()
    val direction = metadata?.let { elements(it, "meta").firstOrNull { meta -> meta.getAttribute("name") == "primary-writing-mode" }?.getAttribute("content") }.orEmpty().let { if (it.endsWith("-rl")) "rtl" else "ltr" }
    return EpubScan(title, author, direction, pages)
  }

  private fun parseXml(bytes: ByteArray): Document? = try {
    DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }.newDocumentBuilder().parse(ByteArrayInputStream(bytes))
  } catch (_: Exception) { null }

  private fun elements(document: Document, name: String): List<org.w3c.dom.Element> {
    val namespaced = document.getElementsByTagNameNS("*", name)
    if (namespaced.length > 0) return (0 until namespaced.length).mapNotNull { namespaced.item(it) as? org.w3c.dom.Element }
    val plain = document.getElementsByTagName(name)
    return (0 until plain.length).mapNotNull { plain.item(it) as? org.w3c.dom.Element }
  }

  private fun elements(parent: org.w3c.dom.Element, name: String): List<org.w3c.dom.Element> {
    val namespaced = parent.getElementsByTagNameNS("*", name)
    if (namespaced.length > 0) return (0 until namespaced.length).mapNotNull { namespaced.item(it) as? org.w3c.dom.Element }
    val plain = parent.getElementsByTagName(name)
    return (0 until plain.length).mapNotNull { plain.item(it) as? org.w3c.dom.Element }
  }

  private fun openInput(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == "file") FileInputStream(parsed.path ?: throw Exception("无效文件路径"))
    else reactApplicationContext.contentResolver.openInputStream(parsed) ?: throw Exception("无法读取 EPUB")
  }

  private fun resolvePath(base: String, reference: String): String {
    val decoded = try { URLDecoder.decode(reference, "UTF-8") } catch (_: Exception) { reference }
    return normalizePath(if (base.isEmpty()) decoded else "$base/$decoded")
  }

  private fun normalizePath(value: String): String {
    val parts = mutableListOf<String>()
    value.replace('\\', '/').split('/').forEach { part ->
      when {
        part.isEmpty() || part == "." -> Unit
        part == ".." -> if (parts.isNotEmpty()) parts.removeAt(parts.lastIndex)
        else -> parts.add(part)
      }
    }
    return parts.joinToString("/")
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

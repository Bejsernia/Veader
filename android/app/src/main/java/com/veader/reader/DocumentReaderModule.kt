package com.veader.reader

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import com.facebook.react.bridge.*
import com.facebook.react.module.annotations.ReactModule
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.SeekableByteChannel
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.ProxyFileDescriptorCallback
import android.os.storage.StorageManager
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import android.os.ParcelFileDescriptor
import android.graphics.pdf.PdfRenderer
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import java.util.UUID

/** Native, bounded page operations. Original books always stay at their granted URI. */
@ReactModule(name = "DocumentReader")
class DocumentReaderModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "DocumentReader"

  private val coverWorker = NativeWorker()

  @ReactMethod
  fun inspectCover(uri: String, promise: Promise) = coverWorker.submit(promise) {
    try {
      require(uri.startsWith("file://"))
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      openInput(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
      val edge = maxOf(bounds.outWidth, bounds.outHeight)
      require(minOf(bounds.outWidth, bounds.outHeight) > 0)
      val options = BitmapFactory.Options().apply {
        while (edge / inSampleSize.coerceAtLeast(1) > 32) inSampleSize = inSampleSize.coerceAtLeast(1) * 2
      }
      val image = requireNotNull(openInput(uri).use { BitmapFactory.decodeStream(it, null, options) })
      try {
        var r = 0
        var g = 0
        var b = 0
        for (y in 0 until image.height) for (x in 0 until image.width) {
          val pixel = image.getPixel(x, y)
          r += (pixel shr 16) and 255
          g += (pixel shr 8) and 255
          b += pixel and 255
        }
        val n = image.width * image.height
        promise.resolve(Arguments.createMap().apply {
          putDouble("ratio", bounds.outHeight.toDouble() / bounds.outWidth)
          putString("color", "rgb(${r/n},${g/n},${b/n})")
        })
      } finally { image.recycle() }
    } catch (_: Exception) { promise.resolve(null) }
  }

  /** Stable cross-platform contract. Legacy format-specific methods remain as aliases. */
  @ReactMethod
  fun getInfo(uri: String, format: String?, promise: Promise) {
    if (isRemote(uri)) {
      worker.submit(promise) {
        try { promise.resolve(remoteIndex(uri, requireNotNull(format), false, false)) }
        catch (e: Exception) { promise.reject("SMB_DOCUMENT_INFO", e.message, e) }
      }
      return
    }
    when (format?.lowercase()) {
      "pdf" -> getPdfInfo(uri, promise)
      "mobi" -> getMobiInfo(uri, promise)
      else -> promise.reject("INVALID_FORMAT", "不支持的文档格式")
    }
  }

  @ReactMethod
  fun openSession(input: ReadableMap, promise: Promise) {
    val sessionId = input.getString("sessionId") ?: "reader-session"
    val uri = input.getString("uri")
    val format = input.getString("format")?.lowercase()
    if (!uri.isNullOrBlank() && (format == "pdf" || format == "mobi") && !isRemote(uri)) {
      worker.submit(promise) {
        sessionUris[sessionId] = uri
        promise.resolve(sessionId)
      }
      return
    }
    promise.resolve(sessionId)
  }

  @ReactMethod
  fun renderPage(input: ReadableMap, promise: Promise) {
    val uri = input.getString("uri")
    val format = input.getString("format")?.lowercase()
    val pageIndex = if (input.hasKey("pageIndex")) input.getInt("pageIndex") else -1
    val targetWidth = if (input.hasKey("targetWidth")) input.getInt("targetWidth") else 1200
    if (uri.isNullOrBlank() || pageIndex < 0) {
      promise.reject("INVALID_PAGE", "页面参数无效")
      return
    }
    // Both local and SMB renderers enter the same queue exactly once.
    when (format) {
      "pdf" -> renderPdfPage(uri, pageIndex, targetWidth, promise)
      "mobi" -> renderMobiPage(uri, pageIndex, targetWidth, promise)
      else -> promise.reject("INVALID_FORMAT", "不支持的文档格式")
    }
  }

  @ReactMethod
  fun prefetch(input: ReadableMap, promise: Promise) {
    // PageLoader owns prioritization and concurrency. Android rendering is
    // intentionally demand-driven so this bridge never blocks on a large batch.
    promise.resolve(null)
  }

  @ReactMethod
  fun closeSession(sessionId: String, promise: Promise) = worker.submit(promise) {
    val uri = sessionUris.remove(sessionId)
    if (uri != null && uri !in sessionUris.values) {
      runCatching { localPdfReaders.remove(uri)?.close() }
      runCatching { localMobiReaders.remove(uri)?.close() }
    }
    promise.resolve(null)
  }

  @ReactMethod
  fun getPdfInfo(uri: String, promise: Promise) = worker.submit(promise) {
    try {
      val handle = getLocalPdf(uri)
      val result = Arguments.createMap()
      result.putInt("pageCount", handle.renderer.pageCount)
      promise.resolve(result)
    } catch (error: Exception) {
      runCatching { localPdfReaders.remove(uri)?.close() }
      promise.reject("PDF_INFO_FAILED", error.message, error)
    }
  }

  @ReactMethod
  fun renderPdfPage(uri: String, pageIndex: Int, targetWidth: Int, promise: Promise) = worker.submit(promise) {
    try {
      val cacheDir = File(context.cacheDir, "pdf-pages")
      if (!cacheDir.exists()) cacheDir.mkdirs()
      val safeWidth = targetWidth.coerceIn(480, 2048)
      val output = File(cacheDir, "${digest("pdf-v3|${sourceVersion(uri)}|$pageIndex|$safeWidth")}.jpg")
      if (output.exists() && output.length() > 0) {
        promise.resolve(Uri.fromFile(output).toString())
        return@submit
      }
      if (isRemote(uri)) {
        val renderer = pdfReaders.getOrPut(uri) { remotePdf(uri, false) }
        renderPdf(renderer, pageIndex, safeWidth, output, true)
      } else {
        val handle = getLocalPdf(uri)
        renderPdf(handle.renderer, pageIndex, safeWidth, output, true)
      }
      promise.resolve(Uri.fromFile(output).toString())
    } catch (error: Exception) {
      if (isRemote(uri)) runCatching { pdfReaders.remove(uri)?.close() }
      else runCatching { localPdfReaders.remove(uri)?.close() }
      promise.reject("PDF_RENDER_FAILED", error.message, error)
    }
  }

  private fun renderPdf(renderer: PdfRenderer, pageIndex: Int, width: Int, output: File, cover: Boolean) {
    require(pageIndex in 0 until renderer.pageCount)
    renderer.openPage(pageIndex).use { page ->
      val height = (width * page.height.toFloat() / page.width).toInt().coerceIn(1, 8192)
      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      try {
        bitmap.eraseColor(Color.WHITE)
        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        publishBitmap(output, bitmap, if (cover) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG)
      } finally { bitmap.recycle() }
    }
  }

  /** Reads only the MOBI/PalmDB header and image record table. The book body is never
   * copied into a JS string or held in the heap. */
  @ReactMethod
  fun getMobiInfo(uri: String, promise: Promise) = worker.submit(promise) {
    try {
      val handle = getLocalMobi(uri)
      val index = handle.index
      val result = Arguments.createMap()
      result.putString("title", index.title)
      result.putString("author", index.author)
      val pages = Arguments.createArray()
      index.imageRecords.forEach { pages.pushInt(it) }
      result.putArray("imageRecords", pages)
      result.putInt("pageCount", index.imageRecords.size)
      promise.resolve(result)
    } catch (error: Exception) {
      runCatching { localMobiReaders.remove(uri)?.close() }
      promise.reject("MOBI_INFO_FAILED", error.message, error)
    }
  }

  @ReactMethod
  fun renderMobiPage(uri: String, recordIndex: Int, targetWidth: Int, promise: Promise) = worker.submit(promise) {
    try {
      val safeWidth = targetWidth.coerceIn(480, 2048)
      val cacheDir = File(context.cacheDir, "mobi-pages-native")
      if (!cacheDir.exists()) cacheDir.mkdirs()
      val output = File(cacheDir, "${digest("mobi-v2|${sourceVersion(uri)}|$recordIndex|$safeWidth")}.jpg")
      // Check the disk cache before opening SAF, parsing the record table, and
      // decoding a bitmap. A cache hit should not repeat those expensive steps.
      if (output.exists() && output.length() > 0L) {
        promise.resolve(Uri.fromFile(output).toString())
        return@submit
      }
      if (isRemote(uri)) {
        val (channel, index) = mobiReaders.getOrPut(uri) {
          val source = channel(uri, false)
          try { source to readMobiIndex(source) } catch (error: Exception) { source.close(); throw error }
        }
        renderMobi(channel, index, recordIndex, safeWidth, output)
      } else {
        val handle = getLocalMobi(uri)
        renderMobi(handle.channel, handle.index, recordIndex, safeWidth, output)
      }
      promise.resolve(Uri.fromFile(output).toString())
    } catch (error: Exception) {
      if (isRemote(uri)) runCatching { mobiReaders.remove(uri)?.first?.close() }
      else runCatching { localMobiReaders.remove(uri)?.close() }
      promise.reject("MOBI_RENDER_FAILED", error.message, error)
    }
  }

  private fun renderMobi(channel: SeekableByteChannel, index: MobiIndex, recordIndex: Int, safeWidth: Int, output: File) {
    if (recordIndex !in index.imageRecords) throw IllegalArgumentException("MOBI 图片页不存在")
    val position = index.recordOffsets[recordIndex]
    val end = if (recordIndex + 1 < index.recordOffsets.size) index.recordOffsets[recordIndex + 1] else channel.size()
    val length = end - position
    if (position < 0 || length <= 0 || length > 32L * 1024L * 1024L) throw IllegalArgumentException("MOBI 图片记录无效")
    val bytes = readChannel(channel, position, length.toInt())
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("MOBI 图片无法解码")
    val options = BitmapFactory.Options().apply { inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, safeWidth) }
    val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IllegalArgumentException("MOBI 图片无法解码")
    if (!output.exists() || output.length() == 0L) {
      publishBitmap(output, bitmap, Bitmap.CompressFormat.JPEG)
    }
    bitmap.recycle()
  }

  @ReactMethod
  fun cropImage(uri: String, promise: Promise) = worker.submit(promise) {
    try {
      val cacheDir = File(context.cacheDir, "cropped-pages")
      if (!cacheDir.exists()) cacheDir.mkdirs()
      val key = digest("crop-v3|${sourceVersion(uri)}")
      val jpeg = File(cacheDir, "$key.jpg")
      val png = File(cacheDir, "$key.png")
      val cached = when {
        jpeg.length() > 0 -> jpeg
        png.length() > 0 -> png
        else -> null
      }
      if (cached != null) {
        promise.resolve(Uri.fromFile(cached).toString())
        return@submit
      }
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      openInput(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) { promise.resolve(uri); return@submit }
      val options = BitmapFactory.Options().apply {
        inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight)
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      val bitmap = openInput(uri).use { BitmapFactory.decodeStream(it, null, options) }
      if (bitmap == null) { promise.resolve(uri); return@submit }
      try {
        val box = findContent(bitmap)
        if (box == null || (box.width() >= bitmap.width * 0.97f && box.height() >= bitmap.height * 0.97f)) {
          promise.resolve(uri)
          return@submit
        }
        val opaque = !bitmap.hasAlpha() || bounds.outMimeType == "image/jpeg"
        val output = if (opaque) jpeg else png
        val cropped = Bitmap.createBitmap(bitmap, box.left, box.top, box.width(), box.height())
        try {
          publishBitmap(output, cropped, if (opaque) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG)
        } finally {
          if (cropped !== bitmap) cropped.recycle()
        }
        promise.resolve(Uri.fromFile(output).toString())
      } finally {
        bitmap.recycle()
      }
    } catch (error: Exception) { promise.reject("IMAGE_CROP_FAILED", error.message, error) }
  }

  @ReactMethod
  fun sliceJacket(input: ReadableMap, promise: Promise) = coverWorker.submit(promise) {
    try {
      val sourceUri = input.getString("sourceUri") ?: throw IllegalArgumentException("缺少书衣图片路径")
      val rawOutputDir = input.getString("outputDir") ?: throw IllegalArgumentException("缺少输出目录")
      val outputDirPath = if (rawOutputDir.startsWith("file://")) Uri.parse(rawOutputDir).path ?: rawOutputDir.removePrefix("file://") else rawOutputDir
      val prefix = input.getString("prefix") ?: "jacket-${System.currentTimeMillis()}"
      val rotation = if (input.hasKey("rotation")) ((input.getInt("rotation") % 360) + 360) % 360 else 0
      val binding = input.getString("binding") ?: "rtl"
      val cropLeft = (if (input.hasKey("cropLeft")) input.getDouble("cropLeft") else 0.0).coerceIn(0.0, 0.9)
      val cropTop = (if (input.hasKey("cropTop")) input.getDouble("cropTop") else 0.0).coerceIn(0.0, 0.9)
      val cropRight = (if (input.hasKey("cropRight")) input.getDouble("cropRight") else 1.0).coerceIn(cropLeft + 0.05, 1.0)
      val cropBottom = (if (input.hasKey("cropBottom")) input.getDouble("cropBottom") else 1.0).coerceIn(cropTop + 0.05, 1.0)
      val spineLeft = (if (input.hasKey("spineLeft")) input.getDouble("spineLeft") else 0.455).coerceIn(0.05, 0.92)
      val spineRight = (if (input.hasKey("spineRight")) input.getDouble("spineRight") else 0.545).coerceIn(spineLeft + 0.02, 0.95)

      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      openInput(sourceUri).use { BitmapFactory.decodeStream(it, null, bounds) }
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        throw IllegalArgumentException("无法读取书衣图片尺寸")
      }
      val options = BitmapFactory.Options().apply {
        inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, 3200)
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      val decoded = openInput(sourceUri).use { BitmapFactory.decodeStream(it, null, options) }
        ?: throw IllegalStateException("书衣图片解码失败")
      var rotated: Bitmap? = null
      var cropped: Bitmap? = null
      var leftPanel: Bitmap? = null
      var spinePanel: Bitmap? = null
      var rightPanel: Bitmap? = null
      try {
        rotated = if (rotation != 0) {
          val matrix = Matrix().apply { postRotate(rotation.toFloat()) }
          Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
        } else decoded
        val base = rotated!!
        val cx = (base.width * cropLeft).toInt().coerceIn(0, (base.width - 3).coerceAtLeast(0))
        val cy = (base.height * cropTop).toInt().coerceIn(0, (base.height - 1).coerceAtLeast(0))
        val cw = (base.width * (cropRight - cropLeft)).toInt().coerceIn(3, (base.width - cx).coerceAtLeast(3))
        val ch = (base.height * (cropBottom - cropTop)).toInt().coerceIn(1, (base.height - cy).coerceAtLeast(1))
        cropped = if (cx == 0 && cy == 0 && cw == base.width && ch == base.height) base else Bitmap.createBitmap(base, cx, cy, cw, ch)
        val w = cropped!!.width
        val h = cropped!!.height
        if (w < 3 || h < 1) throw IllegalStateException("裁切区域过小")
        val leftEnd = (w * spineLeft).toInt().coerceIn(1, w - 2)
        val spineEnd = (w * spineRight).toInt().coerceIn(leftEnd + 1, w - 1)
        leftPanel = Bitmap.createBitmap(cropped!!, 0, 0, leftEnd, h)
        spinePanel = Bitmap.createBitmap(cropped!!, leftEnd, 0, spineEnd - leftEnd, h)
        rightPanel = Bitmap.createBitmap(cropped!!, spineEnd, 0, w - spineEnd, h)

        val outDir = File(outputDirPath)
        if (!outDir.exists()) outDir.mkdirs()
        val frontFile = File(outDir, "$prefix-front.jpg")
        val spineFile = File(outDir, "$prefix-spine.jpg")
        val backFile = File(outDir, "$prefix-back.jpg")

        val frontBitmap = if (binding == "ltr") rightPanel!! else leftPanel!!
        val backBitmap = if (binding == "ltr") leftPanel!! else rightPanel!!
        publishBitmap(frontFile, frontBitmap, Bitmap.CompressFormat.JPEG)
        publishBitmap(spineFile, spinePanel!!, Bitmap.CompressFormat.JPEG)
        publishBitmap(backFile, backBitmap, Bitmap.CompressFormat.JPEG)

        val result = Arguments.createMap().apply {
          putString("frontUri", Uri.fromFile(frontFile).toString())
          putString("spineUri", Uri.fromFile(spineFile).toString())
          putString("backUri", Uri.fromFile(backFile).toString())
        }
        promise.resolve(result)
      } finally {
        if (leftPanel != null && !leftPanel!!.isRecycled) leftPanel!!.recycle()
        if (spinePanel != null && !spinePanel!!.isRecycled) spinePanel!!.recycle()
        if (rightPanel != null && !rightPanel!!.isRecycled) rightPanel!!.recycle()
        if (cropped != null && cropped !== rotated && cropped !== decoded && !cropped!!.isRecycled) cropped!!.recycle()
        if (rotated != null && rotated !== decoded && !rotated!!.isRecycled) rotated!!.recycle()
        if (!decoded.isRecycled) decoded.recycle()
      }
    } catch (error: Exception) {
      promise.reject("JACKET_SLICE_FAILED", error.message, error)
    }
  }

  private fun sourceVersion(uri: String): String {
    if (isRemote(uri)) return uri
    val parsed = Uri.parse(uri)
    if (parsed.scheme == "file") {
      val file = File(parsed.path ?: throw IllegalArgumentException("无效文件路径"))
      if (!file.isFile) throw IllegalArgumentException("源文件不存在")
      return "$uri|${file.length()}|${file.lastModified()}"
    }
    try {
      context.contentResolver.query(parsed, arrayOf(OpenableColumns.SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
          val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
          val timeIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
          if (sizeIndex >= 0 && timeIndex >= 0 && !cursor.isNull(sizeIndex) && !cursor.isNull(timeIndex)) {
            val modified = cursor.getLong(timeIndex)
            if (modified > 0L) return "$uri|${cursor.getLong(sizeIndex)}|$modified"
          }
        }
      }
    } catch (_: Exception) { /* Some document providers do not expose timestamps. */ }
    // An unknown version must not turn into a permanent stale cache hit.
    return "$uri|uncached-${UUID.randomUUID()}"
  }

  private fun publishBitmap(output: File, bitmap: Bitmap, format: Bitmap.CompressFormat) {
    output.parentFile?.mkdirs()
    val temporary = File.createTempFile(output.name, ".part", output.parentFile)
    try {
      FileOutputStream(temporary).use { stream ->
        if (!bitmap.compress(format, if (format == Bitmap.CompressFormat.JPEG) 92 else 100, stream)) {
          throw IllegalStateException("页面图片写入失败")
        }
      }
      if (!temporary.renameTo(output)) throw IllegalStateException("页面缓存发布失败")
    } finally { temporary.delete() }
  }

  private fun isRemote(uri: String) = uri.startsWith("smb-document://")
  private val worker = NativeWorker()
  private val indexLock = Any()
  private var indexClosed = false
  private val proxyDelegate = lazy { HandlerThread("Veader-SMB-PDF").apply { start() } }
  private val proxyThread by proxyDelegate
  private class LocalPdfHandle(val descriptor: ParcelFileDescriptor, val renderer: PdfRenderer) : AutoCloseable {
    override fun close() {
      try { runCatching { renderer.close() } } finally { runCatching { descriptor.close() } }
    }
  }

  private class LocalMobiHandle(val channel: SeekableByteChannel, val index: MobiIndex, private val closer: () -> Unit) : AutoCloseable {
    override fun close() { runCatching { closer() } }
  }

  private val maxLocalHandles = 4
  private val sessionUris = mutableMapOf<String, String>()
  private val localPdfReaders = LinkedHashMap<String, LocalPdfHandle>(maxLocalHandles, 0.75f, true)
  private val localMobiReaders = LinkedHashMap<String, LocalMobiHandle>(maxLocalHandles, 0.75f, true)

  private fun getLocalPdf(uri: String): LocalPdfHandle {
    localPdfReaders[uri]?.let { return it }
    val descriptor = openPdf(uri)
    val handle = try { LocalPdfHandle(descriptor, PdfRenderer(descriptor)) } catch (error: Exception) {
      runCatching { descriptor.close() }
      throw error
    }
    localPdfReaders[uri] = handle
    while (localPdfReaders.size > maxLocalHandles) {
      val oldest = localPdfReaders.entries.iterator()
      if (oldest.hasNext()) {
        val entry = oldest.next()
        oldest.remove()
        runCatching { entry.value.close() }
      }
    }
    return handle
  }

  private fun getLocalMobi(uri: String): LocalMobiHandle {
    localMobiReaders[uri]?.let { return it }
    val parsed = Uri.parse(uri)
    val handle = if (parsed.scheme == "file") {
      val raf = RandomAccessFile(parsed.path ?: throw IllegalArgumentException("无效文件路径"), "r")
      try { LocalMobiHandle(raf.channel, readMobiIndex(raf.channel)) { raf.close() } } catch (error: Exception) {
        runCatching { raf.close() }
        throw error
      }
    } else {
      val descriptor = context.contentResolver.openFileDescriptor(parsed, "r")
        ?: throw IllegalArgumentException("无法随机读取文件")
      val stream = FileInputStream(descriptor.fileDescriptor)
      try {
        val ch = stream.channel
        LocalMobiHandle(ch, readMobiIndex(ch)) {
          try { stream.close() } finally { descriptor.close() }
        }
      } catch (error: Exception) {
        runCatching { stream.close() }
        runCatching { descriptor.close() }
        throw error
      }
    }
    localMobiReaders[uri] = handle
    while (localMobiReaders.size > maxLocalHandles) {
      val oldest = localMobiReaders.entries.iterator()
      if (oldest.hasNext()) {
        val entry = oldest.next()
        oldest.remove()
        runCatching { entry.value.close() }
      }
    }
    return handle
  }

  private val pdfReaders = mutableMapOf<String, PdfRenderer>()
  private val mobiReaders = mutableMapOf<String, Pair<SmbZipChannel, MobiIndex>>()

  private fun channel(uri: String, indexing: Boolean): SmbZipChannel =
    requireNotNull(context.getNativeModule(RemoteSourceModule::class.java)).openChannel(uri, indexing)

  private fun remotePdf(uri: String, indexing: Boolean): PdfRenderer {
    check(Build.VERSION.SDK_INT >= 26)
    val channel = channel(uri, indexing)
    val descriptor = try {
      val manager = requireNotNull(context.getSystemService(StorageManager::class.java))
      manager.openProxyFileDescriptor(ParcelFileDescriptor.MODE_READ_ONLY, object : ProxyFileDescriptorCallback() {
        override fun onGetSize() = channel.size()
        override fun onRead(offset: Long, size: Int, data: ByteArray): Int {
          val bytes = ByteBuffer.wrap(data, 0, size)
          channel.position(offset)
          while (bytes.hasRemaining() && channel.read(bytes) > 0) { }
          return bytes.position()
        }
        override fun onRelease() { channel.close() }
      }, Handler(proxyThread.looper))
    } catch (error: Exception) {
      channel.close()
      throw error
    }
    return try { PdfRenderer(descriptor) } catch (error: Exception) {
      descriptor.close()
      throw error
    }
  }

  private fun remoteIndex(uri: String, format: String, cover: Boolean, indexing: Boolean): WritableMap {
    val key = digest(uri)
    val index = File(File(context.filesDir, "smb-index"), "$key.json")
    val thumbnail = File(File(context.filesDir, "covers"), "smb-$key.jpg")
    var data = if (index.isFile) runCatching { JSONObject(index.readText()) }.getOrNull() else null
    if (data == null || (cover && !thumbnail.isFile)) {
      val result = JSONObject()
      if (format == "pdf") {
        remotePdf(uri, indexing).use { renderer ->
          result.put("pageCount", renderer.pageCount)
          if (cover && renderer.pageCount > 0) renderPdf(renderer, 0, 420, thumbnail, true)
        }
      } else {
        channel(uri, indexing).use { source ->
          val mobi = readMobiIndex(source)
          result.put("pageCount", mobi.imageRecords.size).put("imageRecords", JSONArray(mobi.imageRecords))
            .put("author", mobi.author).put("title", mobi.title)
          if (cover) renderMobi(source, mobi, mobi.imageRecords.first(), 420, thumbnail)
        }
      }
      index.parentFile?.mkdirs()
      val temp = File.createTempFile("index-", ".part", index.parentFile)
      try { temp.writeText(result.toString()); check(temp.renameTo(index)) } finally { temp.delete() }
      data = result
    }
    val map = Arguments.createMap()
    map.putInt("pageCount", data.getInt("pageCount"))
    map.putString("author", data.optString("author"))
    map.putString("title", data.optString("title"))
    if (thumbnail.isFile) map.putString("coverUri", Uri.fromFile(thumbnail).toString())
    val records = data.optJSONArray("imageRecords")
    if (records != null) {
      val pages = Arguments.createArray()
      for (i in 0 until records.length()) pages.pushInt(records.getInt(i))
      map.putArray("imageRecords", pages)
    }
    return map
  }

  // RemoteSource's index worker can still be using the proxy when this module is invalidated.
  internal fun indexRemote(uri: String, format: String, cover: Boolean) = synchronized(indexLock) {
    check(!indexClosed) { "阅读模块已关闭" }
    remoteIndex(uri, format, cover, true)
  }

  internal fun closeRemote(uri: String) {
    worker.submit {
      runCatching { pdfReaders.remove(uri)?.close() }
      runCatching { mobiReaders.remove(uri)?.first?.close() }
    }
  }

  override fun invalidate() {
    coverWorker.shutdown {}
    worker.shutdown {
      pdfReaders.values.forEach { runCatching { it.close() } }
      mobiReaders.values.forEach { runCatching { it.first.close() } }
      localPdfReaders.values.forEach { runCatching { it.close() } }
      localMobiReaders.values.forEach { runCatching { it.close() } }
      pdfReaders.clear()
      mobiReaders.clear()
      localPdfReaders.clear()
      localMobiReaders.clear()
      sessionUris.clear()
      synchronized(indexLock) {
        indexClosed = true
        if (proxyDelegate.isInitialized()) proxyThread.quitSafely()
      }
    }
    super.invalidate()
  }

  private fun openPdf(uri: String): ParcelFileDescriptor {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == "file") ParcelFileDescriptor.open(File(parsed.path!!), ParcelFileDescriptor.MODE_READ_ONLY)
    else context.contentResolver.openFileDescriptor(parsed, "r") ?: throw IllegalArgumentException("无法读取 PDF")
  }

  private fun openInput(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == "file") FileInputStream(parsed.path ?: throw IllegalArgumentException("无效文件路径"))
    else context.contentResolver.openInputStream(parsed) ?: throw IllegalArgumentException("无法读取图片")
  }

  private data class MobiIndex(
    val recordOffsets: LongArray,
    val imageRecords: List<Int>,
    val title: String,
    val author: String,
  )

  private fun <T> withChannel(uri: String, block: (SeekableByteChannel) -> T): T {
    val parsed = Uri.parse(uri)
    if (parsed.scheme == "file") return RandomAccessFile(parsed.path ?: throw IllegalArgumentException("无效文件路径"), "r").use { block(it.channel) }
    val descriptor = context.contentResolver.openFileDescriptor(parsed, "r") ?: throw IllegalArgumentException("无法随机读取文件")
    return try {
      FileInputStream(descriptor.fileDescriptor).use { block(it.channel) }
    } finally { descriptor.close() }
  }

  private fun readChannel(channel: SeekableByteChannel, position: Long, length: Int): ByteArray {
    val output = ByteArray(length)
    val buffer = ByteBuffer.wrap(output)
    channel.position(position)
    while (buffer.hasRemaining()) if (channel.read(buffer) < 0) throw IllegalArgumentException("File read incomplete")
    return output
  }

  private fun readMobiIndex(channel: SeekableByteChannel): MobiIndex {
    val fileSize = channel.size()
    if (fileSize < 78) throw IllegalArgumentException("MOBI 文件过小")
    val header = readChannel(channel, 0, 78)
    val count = u16(header, 76)
    if (count <= 0 || 78L + count * 8L > fileSize) throw IllegalArgumentException("Invalid MOBI record table")
    val table = readChannel(channel, 78, count * 8)
    val offsets = LongArray(count)
    for (index in 0 until count) offsets[index] = u32(table, index * 8).toLong()
    val record0 = offsets[0]
    if (record0 < 0 || record0 + 16 > fileSize) throw IllegalArgumentException("Invalid MOBI first record")
    val palmHeader = readChannel(channel, record0, 16)
    val textRecordCount = u16(palmHeader, 8)
    val imageRecords = mutableListOf<Int>()
    for (index in (textRecordCount + 1) until count) {
      val position = offsets[index]
      if (position < 0 || position + 4 > fileSize) continue
      val signature = readChannel(channel, position, 4)
      if ((signature[0].toInt() and 0xff) == 0xff && (signature[1].toInt() and 0xff) == 0xd8 ||
        signature[0].toInt() == 0x89 && signature[1].toInt() == 0x50 && signature[2].toInt() == 0x4e && signature[3].toInt() == 0x47 ||
        signature[0].toInt() == 0x47 && signature[1].toInt() == 0x49 && signature[2].toInt() == 0x46) imageRecords.add(index)
    }
    if (imageRecords.isEmpty()) throw IllegalArgumentException("No comic images found in MOBI")
    val metadata = readMobiMetadata(channel, record0, fileSize)
    return MobiIndex(offsets, imageRecords, metadata.first, metadata.second)
  }

  private fun readMobiMetadata(channel: SeekableByteChannel, record0: Long, fileSize: Long): Pair<String, String> {
    if (record0 + 120 > fileSize) return "" to ""
    val mobi = readChannel(channel, record0 + 16, 104)
    if (String(mobi, 0, 4, Charsets.US_ASCII) != "MOBI") return "" to ""
    var title = ""
    val titleOffset = u32(mobi, 84); val titleLength = u32(mobi, 88)
    if (titleLength > 0 && titleOffset + titleLength <= fileSize - record0) {
      title = decodeMobiText(readChannel(channel, record0 + titleOffset, titleLength))
    }
    val headerLength = u32(mobi, 4)
    val exth = record0 + 16 + headerLength
    var author = ""
    if (exth + 12 <= fileSize && String(readChannel(channel, exth, 4), Charsets.US_ASCII) == "EXTH") {
      val count = u32(readChannel(channel, exth + 8, 4), 0)
      var cursor = exth + 12
      repeat(count) {
        if (cursor + 8 > fileSize) return@repeat
        val recordHeader = readChannel(channel, cursor, 8)
        val type = u32(recordHeader, 0); val size = u32(recordHeader, 4)
        if (size < 8 || cursor + size > fileSize) return@repeat
        if (type == 100) author = decodeMobiText(readChannel(channel, cursor + 8, size - 8))
        if (type == 503 && title.isEmpty()) title = decodeMobiText(readChannel(channel, cursor + 8, size - 8))
        cursor += size
      }
    }
    return title to author
  }

  private fun decodeMobiText(bytes: ByteArray): String {
    val cleaned = bytes.toString(Charsets.UTF_8).replace("\u0000", "").trim()
    if (cleaned.isNotEmpty() && !cleaned.contains('\uFFFD')) return cleaned
    return bytes.toString(Charsets.UTF_16BE).replace("\u0000", "").trim()
  }

  private fun u16(bytes: ByteArray, offset: Int): Int = ((bytes[offset].toInt() and 0xff) shl 8) or (bytes[offset + 1].toInt() and 0xff)
  private fun u32(bytes: ByteArray, offset: Int): Int = ((bytes[offset].toInt() and 0xff) shl 24) or ((bytes[offset + 1].toInt() and 0xff) shl 16) or ((bytes[offset + 2].toInt() and 0xff) shl 8) or (bytes[offset + 3].toInt() and 0xff)

  private fun sampleSize(width: Int, height: Int, targetWidth: Int = 1600): Int {
    var sample = 1
    while (width / sample > targetWidth || height / sample > targetWidth * 2) sample *= 2
    return sample
  }

  private fun findContent(bitmap: Bitmap): Rect? {
    val step = (maxOf(bitmap.width, bitmap.height) / 900).coerceAtLeast(1)
    val pixels = IntArray(bitmap.width * bitmap.height)
    bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    var left = bitmap.width; var top = bitmap.height; var right = -1; var bottom = -1
    for (y in 0 until bitmap.height step step) {
      val row = y * bitmap.width
      for (x in 0 until bitmap.width step step) {
        val pixel = pixels[row + x]
        val alpha = Color.alpha(pixel)
        val red = Color.red(pixel); val green = Color.green(pixel); val blue = Color.blue(pixel)
        if (alpha > 12 && (red < 246 || green < 246 || blue < 246)) {
          left = minOf(left, x); top = minOf(top, y); right = maxOf(right, x); bottom = maxOf(bottom, y)
        }
      }
    }
    if (right < left || bottom < top) return null
    val paddingX = (bitmap.width * 0.0125f).toInt(); val paddingY = (bitmap.height * 0.0125f).toInt()
    return Rect((left - paddingX).coerceAtLeast(0), (top - paddingY).coerceAtLeast(0), (right + paddingX + 1).coerceAtMost(bitmap.width), (bottom + paddingY + 1).coerceAtMost(bitmap.height))
  }

  private fun digest(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
}

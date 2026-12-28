package com.veader.reader

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.hierynomus.smbj.share.File as SmbFile
import org.apache.commons.compress.archivers.zip.ZipFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.channels.ClosedChannelException
import java.nio.channels.NonWritableChannelException
import java.nio.channels.SeekableByteChannel
import java.util.concurrent.TimeUnit
import java.util.zip.CRC32

/** Read only the ZIP directory, its markup and requested entries. No full archive on disk. */
internal class SmbZipChannel(private val file: SmbFile, private val release: () -> Unit) : SeekableByteChannel {
  private val info = file.fileInformation
  private val length = info.standardInformation.endOfFile
  val version = "$length:${info.basicInformation.lastWriteTime.toEpoch(TimeUnit.MILLISECONDS)}"
  private var offset = 0L
  private var open = true
  private var bufferStart = -1L
  private val buffer = ByteArray(512 * 1024)
  private var available = 0

  override fun read(dst: ByteBuffer): Int {
    if (!open) throw ClosedChannelException()
    if (!dst.hasRemaining()) return 0
    if (offset >= length) return -1
    if (offset < bufferStart || offset >= bufferStart + available) {
      val size = minOf(length - offset, maxOf(32 * 1024, dst.remaining()).toLong(), buffer.size.toLong()).toInt()
      available = file.read(buffer, offset, 0, size)
      if (available <= 0) throw java.io.EOFException("SMB 文件读取不完整")
      bufferStart = offset
    }
    val start = (offset - bufferStart).toInt()
    val count = minOf(dst.remaining(), available - start)
    dst.put(buffer, start, count)
    offset += count
    return count
  }

  override fun size() = length
  override fun position() = offset
  override fun position(newPosition: Long): SeekableByteChannel {
    require(newPosition >= 0)
    offset = newPosition
    return this
  }
  override fun isOpen() = open
  override fun close() {
    if (!open) return
    open = false
    release()
  }
  override fun write(src: ByteBuffer): Int = throw NonWritableChannelException()
  override fun truncate(size: Long): SeekableByteChannel = throw NonWritableChannelException()
}

internal class SmbEpub(
  root: File, key: String, private val connect: () -> SmbZipChannel
) : AutoCloseable {
  private val index = File(File(root, "smb-index"), "$key.json")
  private val cover = File(File(root, "covers"), "smb-$key.jpg")
  private var archive: ZipFile? = null

  private fun zip(): ZipFile {
    archive?.let { return it }
    val channel = connect()
    try {
      return ZipFile.builder().setSeekableByteChannel(channel).setIgnoreLocalFileHeader(true).get()
        .also { archive = it }
    } catch (e: Exception) {
      channel.close()
      throw e
    }
  }

  private fun scan(): JSONObject {
    val zip = zip()
    val names = mutableSetOf<String>()
    val markup = mutableMapOf<String, ByteArray>()
    var bytes = 0L
    for (entry in zip.entries) {
      val name = normalizePath(entry.name)
      names.add(name)
      if (entry.isDirectory || name.substringAfterLast('.').lowercase() !in markupExtensions) continue
      require(entry.size in 0..4L * 1024 * 1024)
      bytes += entry.size
      require(bytes <= 32L * 1024 * 1024)
      markup[name] = zip.getInputStream(entry).use { it.readBytes() }
    }
    val scan = parseEpubIndex(names, markup)
    val data = JSONObject().put("title", scan.title).put("author", scan.author)
      .put("direction", scan.direction).put("pages", JSONArray(scan.pages))
    index.parentFile?.mkdirs()
    val tmp = File.createTempFile("index-", ".part", index.parentFile)
    try {
      tmp.writeText(data.toString())
      check(tmp.renameTo(index))
    } finally { tmp.delete() }
    return data
  }

  fun metadata(withCover: Boolean, forReader: Boolean): WritableMap {
    val data = if (index.isFile) runCatching { JSONObject(index.readText()) }.getOrNull() ?: scan() else scan()
    val pages = data.getJSONArray("pages")
    val map = Arguments.createMap()
    map.putString("title", data.getString("title"))
    map.putString("author", data.getString("author"))
    map.putString("direction", data.getString("direction"))
    map.putInt("pageCount", pages.length())
    if (withCover && !cover.isFile) saveCover(pages.getString(0))
    if (cover.isFile) map.putString("coverUri", Uri.fromFile(cover).toString())
    if (forReader) {
      val list = Arguments.createArray()
      for (i in 0 until pages.length()) list.pushString(pages.getString(i))
      map.putArray("pages", list)
    }
    return map
  }

  private fun saveCover(name: String) {
    val zip = zip()
    val entry = requireNotNull(zip.getEntry(name))
    check(entry.size in 1..32L * 1024 * 1024)
    val bytes = zip.getInputStream(entry).use { it.readBytes() }
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    var sample = 1
    while (maxOf(options.outWidth, options.outHeight) / sample > 720) sample *= 2
    options.inJustDecodeBounds = false
    options.inSampleSize = sample
    val image = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: return
    cover.parentFile?.mkdirs()
    val tmp = File.createTempFile("cover-", ".part", cover.parentFile)
    try {
      tmp.outputStream().use { check(image.compress(Bitmap.CompressFormat.JPEG, 85, it)) }
      check(tmp.renameTo(cover))
    } finally { image.recycle(); tmp.delete() }
  }

  fun extract(name: String, directory: File, filename: String) {
    val zip = zip()
    val entry = requireNotNull(zip.getEntry(name))
    require(entry.size in 1..64L * 1024 * 1024)
    val crc = CRC32()
    val check = java.util.zip.CheckedInputStream(zip.getInputStream(entry), crc)
    check.use { writePage(directory, filename, it) }
    val target = File(directory, filename)
    if (target.length() != entry.size || crc.value != entry.crc) {
      target.delete()
      throw java.io.IOException("SMB 页面读取不完整")
    }
  }

  override fun close() {
    archive?.close()
    archive = null
  }
}

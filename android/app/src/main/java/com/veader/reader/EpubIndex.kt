package com.veader.reader

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.URLDecoder
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Document

data class EpubScan(val title: String, val author: String, val direction: String, val pages: List<String>)

val markupExtensions = setOf("xml", "opf", "xhtml", "html", "htm")

/** ZIP streams may omit or misreport entry sizes. Limit the actual inflated bytes as well. */
internal class EpubMarkupBudget {
  private var remaining = 32 * 1024 * 1024

  fun read(input: InputStream, declaredSize: Long): ByteArray {
    val limit = minOf(4 * 1024 * 1024, remaining)
    require(declaredSize <= limit) { "EPUB XML 超出大小限制" }
    val output = ByteArrayOutputStream(if (declaredSize > 0) declaredSize.toInt() else 8192)
    val buffer = ByteArray(8192)
    while (true) {
      val length = input.read(buffer, 0, minOf(buffer.size, limit - output.size() + 1))
      if (length < 0) break
      require(output.size() + length <= limit) { "EPUB XML 超出大小限制" }
      output.write(buffer, 0, length)
    }
    remaining -= output.size()
    return output.toByteArray()
  }
}

fun parseEpubFast(names: Set<String>, readEntry: (String) -> ByteArray?): EpubScan {
  val container = readEntry("META-INF/container.xml") ?: throw Exception("EPUB 缺少 container.xml")
  val containerDoc = parseXml(container) ?: throw Exception("EPUB container.xml 无法解析")
  val opfPath = elements(containerDoc, "rootfile").firstOrNull()?.getAttribute("full-path")?.let(::normalizePath)
    ?: throw Exception("EPUB 缺少 OPF 路径")
  val opfBytes = readEntry(opfPath) ?: throw Exception("EPUB 缺少 OPF 文件")
  val opf = parseXml(opfBytes) ?: throw Exception("EPUB OPF 无法解析")
  val basePath = opfPath.substringBeforeLast('/', "")
  val items = elements(opf, "item")
  val manifest = mutableMapOf<String, String>()
  val imagePaths = mutableListOf<String>()
  val imageExtensions = setOf("jpg", "jpeg", "png", "webp", "gif", "bmp", "avif")
  items.forEach { item ->
    val id = item.getAttribute("id")
    val href = item.getAttribute("href")
    if (id.isNotEmpty() && href.isNotEmpty()) manifest[id] = href
    val mediaType = item.getAttribute("media-type").lowercase()
    val resolved = resolvePath(basePath, href.substringBefore('#').substringBefore('?'))
    val isImage = mediaType.startsWith("image/") || resolved.substringAfterLast('.', "").lowercase() in imageExtensions
    if (isImage && resolved in names) imagePaths.add(resolved)
  }
  val spineIds = elements(opf, "itemref").mapNotNull { it.getAttribute("idref").takeIf(String::isNotEmpty) }
  val spinePaths = spineIds.mapNotNull { idref -> manifest[idref]?.let { resolvePath(basePath, it.substringBefore('#').substringBefore('?')) } }

  // Fast path A: spine directly references image items (0 XHTML reads)
  val directSpineImages = spinePaths.filter { it in names && it.substringAfterLast('.', "").lowercase() in imageExtensions }
  if (directSpineImages.isNotEmpty() && directSpineImages.size == spinePaths.size) {
    return buildEpubScan(opf, directSpineImages)
  }

  // Fast path B: 1-to-1 Kmoe-style manga EPUB where manifest image items match spine XHTML count.
  // Sample at most 3 XHTML pages (first, mid, last) to confirm exact ordering without reading 400 files.
  val imageRegex = Regex("""<(?:img|image)[^>]+(?:src|href)\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
  fun extractImagesFromChapter(chapterPath: String): List<String>? {
    val bytes = readEntry(chapterPath) ?: return null
    val chapterDir = chapterPath.substringBeforeLast('/', "")
    val html = bytes.toString(Charsets.UTF_8)
    return imageRegex.findAll(html).mapNotNull { match ->
      val source = match.groupValues.getOrNull(1) ?: return@mapNotNull null
      val imagePath = resolvePath(chapterDir, source.substringBefore('#').substringBefore('?'))
      imagePath.takeIf { it in names }
    }.toList()
  }

  if (spinePaths.isNotEmpty()) {
    val uniqueImages = imagePaths.distinct()
    val canTryOneToOne = uniqueImages.size == spinePaths.size ||
      (uniqueImages.size > spinePaths.size && uniqueImages.drop(1).size == spinePaths.size)
    if (canTryOneToOne) {
      val candidates = if (uniqueImages.size == spinePaths.size) uniqueImages else uniqueImages.drop(1)
      val sampleIndices = listOf(0, spinePaths.size / 2, spinePaths.lastIndex).distinct()
      var matched = true
      for (idx in sampleIndices) {
        val found = extractImagesFromChapter(spinePaths[idx])
        if (found == null || found.size != 1 || found[0] != candidates[idx]) {
          matched = false
          break
        }
      }
      if (matched) return buildEpubScan(opf, candidates)
    }
  }

  // Safe fallback: read only XHTML entries actually referenced by <spine>
  val pages = mutableListOf<String>()
  spinePaths.forEach { chapterPath ->
    extractImagesFromChapter(chapterPath)?.let { pages.addAll(it) }
  }
  if (pages.isEmpty()) throw Exception("EPUB 中没有找到漫画页面")
  return buildEpubScan(opf, pages)
}

private fun buildEpubScan(opf: Document, pages: List<String>): EpubScan {
  val metadata = elements(opf, "metadata").firstOrNull()
  val title = metadata?.let { elements(it, "title").firstOrNull()?.textContent?.trim() }.orEmpty()
  val author = metadata?.let { elements(it, "creator").map { creator -> creator.textContent.trim() }.filter(String::isNotEmpty).distinct().joinToString("、") }.orEmpty()
  val direction = metadata?.let { elements(it, "meta").firstOrNull { meta -> meta.getAttribute("name") == "primary-writing-mode" }?.getAttribute("content") }.orEmpty().let { if (it.endsWith("-rl")) "rtl" else "ltr" }
  return EpubScan(title, author, direction, pages)
}

fun parseEpubIndex(names: Set<String>, xmlEntries: Map<String, ByteArray>): EpubScan =
  parseEpubFast(names) { path -> xmlEntries[path] }

private fun parseXml(bytes: ByteArray): Document? = try {
  DocumentBuilderFactory.newInstance().apply {
    isNamespaceAware = true
    runCatching { setFeature("http://xml.org/sax/features/external-general-entities", false) }
    runCatching { setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
  }.newDocumentBuilder().apply {
    setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) }
  }.parse(ByteArrayInputStream(bytes))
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

private fun resolvePath(base: String, reference: String): String {
  val decoded = try { URLDecoder.decode(reference, "UTF-8") } catch (_: Exception) { reference }
  return normalizePath(if (base.isEmpty()) decoded else "$base/$decoded")
}

fun normalizePath(value: String): String {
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

fun writePage(directory: File, fileName: String, input: InputStream) {
  require(File(fileName).name == fileName)
  val temp = File.createTempFile("page-", ".part", directory)
  try {
    temp.outputStream().use { input.copyTo(it, 256 * 1024) }
    check(temp.length() > 0 && temp.renameTo(File(directory, fileName))) { "无法保存 EPUB 页面" }
  } finally { temp.delete() }
}


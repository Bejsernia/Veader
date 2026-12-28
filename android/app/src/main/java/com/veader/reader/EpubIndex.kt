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

fun parseEpubIndex(names: Set<String>, xmlEntries: Map<String, ByteArray>): EpubScan {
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


package com.veader.reader

import org.w3c.dom.Document
import org.w3c.dom.Element
import java.io.ByteArrayInputStream
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import javax.xml.parsers.DocumentBuilderFactory

internal data class WebDavEntry(
  val name: String,
  val path: String,
  val size: Long,
  val directory: Boolean,
  val modifiedAt: Long? = null,
)

/** Normalize http/https/webdav/webdavs endpoints and drop trailing slashes. */
internal fun normalizeWebDavEndpoint(raw: String): String {
  val trimmed = raw.trim()
  require(trimmed.isNotEmpty()) { "WebDAV 地址不能为空" }
  val mapped = when {
    trimmed.startsWith("webdavs://", ignoreCase = true) -> "https://" + trimmed.substring(10)
    trimmed.startsWith("webdav://", ignoreCase = true) -> "http://" + trimmed.substring(9)
    trimmed.startsWith("https://", ignoreCase = true) || trimmed.startsWith("http://", ignoreCase = true) -> trimmed
    else -> throw IllegalArgumentException("WebDAV 地址应以 http://、https://、webdav:// 或 webdavs:// 开头")
  }
  val uri = URI(mapped)
  val host = uri.host
  require(!host.isNullOrBlank()) { "WebDAV 地址缺少服务器主机名" }
  val cleanPath = (uri.rawPath ?: "").trimEnd('/')
  val portPart = if (uri.port > 0) ":${uri.port}" else ""
  val hostPart = if (host.contains(':') && !host.startsWith("[")) "[$host]" else host
  return "${uri.scheme.lowercase(Locale.US)}://$hostPart$portPart$cleanPath"
}

private fun encodeSegment(segment: String): String =
  URLEncoder.encode(segment, "UTF-8")
    .replace("+", "%20")
    .replace("%28", "(")
    .replace("%29", ")")

/** Safely append a decoded relative path onto a normalized WebDAV endpoint. */
internal fun resolveWebDavUrl(endpoint: String, relativePath: String, trailingSlash: Boolean = false): String {
  val base = normalizeWebDavEndpoint(endpoint)
  val encoded = relativePath
    .replace('\\', '/')
    .split('/')
    .filter { it.isNotEmpty() && it != "." && it != ".." }
    .joinToString("/") { encodeSegment(it) }
  val joined = if (encoded.isEmpty()) base else "$base/$encoded"
  return if (trailingSlash && !joined.endsWith('/')) "$joined/" else joined
}

internal fun parseWebDavPropfind(xml: ByteArray, endpoint: String, currentDirPath: String): List<WebDavEntry> {
  val baseUri = URI(normalizeWebDavEndpoint(endpoint))
  val basePath = decodeHrefPath(baseUri.rawPath ?: "/").trimEnd('/')
  val normalizedCurrent = normalizeRelativeDavPath(currentDirPath)
  val doc = parseSafeXml(xml) ?: throw IllegalStateException("WebDAV 目录响应无法解析")
  val responses = getElementsNs(doc, "response")
  val entries = mutableListOf<WebDavEntry>()
  val seen = mutableSetOf<String>()

  for (response in responses) {
    val hrefRaw = firstElementText(response, "href")?.trim().orEmpty()
    if (hrefRaw.isEmpty()) continue
    val isHrefCollection = hrefRaw.endsWith('/')
    val decodedHrefPath = extractHrefPath(hrefRaw)
    val relative = stripBasePath(decodedHrefPath, basePath) ?: continue
    if (relative == normalizedCurrent || relative == "/") continue

    val prop = findOkProp(response) ?: continue
    val resType = getChildElementsNs(prop, "resourcetype").firstOrNull()
    val isDir = isHrefCollection || (resType != null && getChildElementsNs(resType, "collection").isNotEmpty())
    val name = relative.trimEnd('/').substringAfterLast('/').trim()
    if (name.isEmpty() || !seen.add(relative)) continue

    val size = firstElementText(prop, "getcontentlength")?.trim()?.toLongOrNull()?.coerceAtLeast(0L) ?: 0L
    val modifiedAt = firstElementText(prop, "getlastmodified")?.trim()?.let(::parseWebDavDate)
    entries.add(WebDavEntry(name = name, path = relative, size = if (isDir) 0L else size, directory = isDir, modifiedAt = modifiedAt))
  }
  return entries
}

private fun findOkProp(response: Element): Element? {
  val propstats = getChildElementsNs(response, "propstat")
  if (propstats.isEmpty()) return getChildElementsNs(response, "prop").firstOrNull()
  for (stat in propstats) {
    val status = firstElementText(stat, "status")?.trim().orEmpty()
    if (status.isEmpty() || Regex("""\s2\d\d(?:\s|$)""").containsMatchIn(status)) {
      val prop = getChildElementsNs(stat, "prop").firstOrNull()
      if (prop != null) return prop
    }
  }
  return null
}

private fun extractHrefPath(href: String): String {
  val rawPath = try {
    if (href.startsWith("http://", true) || href.startsWith("https://", true)) {
      URI(href).rawPath ?: "/"
    } else {
      href.substringBefore('?').substringBefore('#')
    }
  } catch (_: Exception) {
    href.substringBefore('?').substringBefore('#')
  }
  return decodeHrefPath(rawPath)
}

private fun decodeHrefPath(raw: String): String {
  val normalized = raw.replace('\\', '/')
  return try {
    // Preserve literal '+' characters by avoiding URLEncoder form decoding semantics.
    URLDecoder.decode(normalized.replace("+", "%2B"), "UTF-8")
  } catch (_: Exception) {
    normalized
  }
}

private fun stripBasePath(fullPath: String, basePath: String): String? {
  val cleanFull = normalizeRelativeDavPath(fullPath)
  val cleanBase = basePath.trimEnd('/')
  if (cleanBase.isEmpty() || cleanBase == "/") return cleanFull
  return when {
    cleanFull == cleanBase -> "/"
    cleanFull.startsWith("$cleanBase/") -> normalizeRelativeDavPath(cleanFull.substring(cleanBase.length))
    else -> null
  }
}

private fun normalizeRelativeDavPath(path: String): String {
  val parts = path.replace('\\', '/').split('/').filter { it.isNotEmpty() && it != "." }
  val stack = mutableListOf<String>()
  for (part in parts) {
    if (part == "..") {
      if (stack.isNotEmpty()) stack.removeAt(stack.lastIndex)
    } else {
      stack.add(part)
    }
  }
  return if (stack.isEmpty()) "/" else "/" + stack.joinToString("/")
}

private fun parseWebDavDate(value: String): Long? {
  val patterns = arrayOf(
    "EEE, dd MMM yyyy HH:mm:ss zzz",
    "EEE, dd-MMM-yy HH:mm:ss zzz",
    "yyyy-MM-dd'T'HH:mm:ss'Z'",
    "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
    "yyyy-MM-dd'T'HH:mm:ssXXX",
  )
  for (pattern in patterns) {
    try {
      val sdf = SimpleDateFormat(pattern, Locale.US).apply {
        timeZone = TimeZone.getTimeZone("GMT")
        isLenient = true
      }
      return sdf.parse(value)?.time
    } catch (_: Exception) { /* Try next format. */ }
  }
  return null
}

private fun parseSafeXml(bytes: ByteArray): Document? = try {
  DocumentBuilderFactory.newInstance().apply {
    isNamespaceAware = true
    runCatching { setFeature("http://xml.org/sax/features/external-general-entities", false) }
    runCatching { setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
  }.newDocumentBuilder().apply {
    setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) }
  }.parse(ByteArrayInputStream(bytes))
} catch (_: Exception) { null }

private fun getElementsNs(doc: Document, name: String): List<Element> {
  val list = doc.getElementsByTagNameNS("*", name)
  if (list.length > 0) return (0 until list.length).mapNotNull { list.item(it) as? Element }
  val plain = doc.getElementsByTagName(name)
  return (0 until plain.length).mapNotNull { plain.item(it) as? Element }
}

private fun getChildElementsNs(parent: Element, name: String): List<Element> {
  val list = parent.getElementsByTagNameNS("*", name)
  if (list.length > 0) return (0 until list.length).mapNotNull { list.item(it) as? Element }
  val plain = parent.getElementsByTagName(name)
  return (0 until plain.length).mapNotNull { plain.item(it) as? Element }
}

private fun firstElementText(parent: Element, name: String): String? =
  getChildElementsNs(parent, name).firstOrNull()?.textContent

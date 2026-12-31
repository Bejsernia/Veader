package com.veader.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Test

class WebDavSupportTest {
  @Test fun normalizesHttpHttpsWebDavAndRejectsInvalidSchemes() {
    assertEquals("http://192.168.1.2:5005/dav", normalizeWebDavEndpoint("webdav://192.168.1.2:5005/dav/"))
    assertEquals("https://nas.example.com/dav", normalizeWebDavEndpoint(" webdavs://nas.example.com/dav/// "))
    assertEquals("http://nas.local/books", normalizeWebDavEndpoint("http://nas.local/books/"))
    assertEquals("https://nas.local:8443/manga", normalizeWebDavEndpoint("https://nas.local:8443/manga"))
    assertThrows(IllegalArgumentException::class.java) { normalizeWebDavEndpoint("ftp://nas.local/books") }
    assertThrows(IllegalArgumentException::class.java) { normalizeWebDavEndpoint("") }
  }

  @Test fun encodesChineseAndSpecialSegmentsInResolvedUrls() {
    assertEquals(
      "https://nas.example.com/dav/%E4%BC%8A%E8%97%A4%E6%B6%A6%E4%BA%8C/%5BKmoe%5D%20Vol%2001.epub",
      resolveWebDavUrl("https://nas.example.com/dav/", "/伊藤润二/[Kmoe] Vol 01.epub"),
    )
    assertEquals(
      "http://192.168.1.10:5005/dav/%E6%BC%AB%E7%94%BB/",
      resolveWebDavUrl("webdav://192.168.1.10:5005/dav", "/漫画", trailingSlash = true),
    )
  }

  @Test fun parsesMultiNamespacePropfindXmlAndSkipsCurrentDirectoryAnd404Propstat() {
    val xml = """
      <?xml version="1.0" encoding="utf-8"?>
      <D:multistatus xmlns:D="DAV:">
        <D:response>
          <D:href>/dav/manga/</D:href>
          <D:propstat>
            <D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop>
            <D:status>HTTP/1.1 200 OK</D:status>
          </D:propstat>
        </D:response>
        <D:response>
          <D:href>/dav/manga/%E5%AF%8C%E6%B1%9F/</D:href>
          <D:propstat>
            <D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop>
            <D:status>HTTP/1.1 200 OK</D:status>
          </D:propstat>
        </D:response>
        <D:response>
          <D:href>https://nas.example.com/dav/manga/%5BKmoe%5D%20Vol%2001.epub</D:href>
          <D:propstat>
            <D:prop>
              <D:resourcetype/>
              <D:getcontentlength>654321</D:getcontentlength>
              <D:getlastmodified>Wed, 30 Dec 2026 12:00:00 GMT</D:getlastmodified>
            </D:prop>
            <D:status>HTTP/1.1 200 OK</D:status>
          </D:propstat>
          <D:propstat>
            <D:prop><D:getetag/></D:prop>
            <D:status>HTTP/1.1 404 Not Found</D:status>
          </D:propstat>
        </D:response>
        <D:response>
          <D:href>/dav/manga/missing.epub</D:href>
          <D:propstat>
            <D:prop><D:getcontentlength>10</D:getcontentlength></D:prop>
            <D:status>HTTP/1.1 404 Not Found</D:status>
          </D:propstat>
        </D:response>
      </D:multistatus>
    """.trimIndent().toByteArray(Charsets.UTF_8)

    val items = parseWebDavPropfind(xml, "https://nas.example.com/dav/manga", "/")
    assertEquals(2, items.size)
    assertEquals(true, items[0].directory)
    assertEquals("富江", items[0].name)
    assertEquals("/富江", items[0].path)

    assertEquals(false, items[1].directory)
    assertEquals("[Kmoe] Vol 01.epub", items[1].name)
    assertEquals("/[Kmoe] Vol 01.epub", items[1].path)
    assertEquals(654321L, items[1].size)
    assertNotNull(items[1].modifiedAt)
  }
}

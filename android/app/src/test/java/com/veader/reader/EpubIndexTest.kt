package com.veader.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.ByteArrayInputStream

class EpubIndexTest {
  @Test fun normalizesSeparatorsAndParentSegments() {
    assertEquals("OEBPS/images/1.jpg", normalizePath("/OEBPS/text/../images//./1.jpg"))
    assertEquals("a/b.jpg", normalizePath("..\\..\\a\\b.jpg"))
    assertEquals("", normalizePath("./../"))
  }

  @Test fun readsNamespacedMetadataAndResolvesPagesInSpineOrder() {
    val xml = mapOf(
      "META-INF/container.xml" to "<container><rootfile full-path='OPS/./book.opf'/></container>",
      "OPS/book.opf" to """
        <package xmlns:dc="http://purl.org/dc/elements/1.1/">
          <metadata><dc:title>  漫画  </dc:title><dc:creator>甲</dc:creator><dc:creator>甲</dc:creator>
            <dc:creator>乙</dc:creator><meta name="primary-writing-mode" content="horizontal-rl"/></metadata>
          <manifest><item id="a" href="text/a.xhtml"/><item id="b" href="text/b.xhtml"/></manifest>
          <spine><itemref idref="b"/><itemref idref="a"/></spine>
        </package>
      """.trimIndent(),
      "OPS/text/a.xhtml" to "<img src='../images/1.jpg#top'/>",
      "OPS/text/b.xhtml" to "<image xlink:href='../images/2%20a.jpg?v=1'/><img src='missing.jpg'/>",
    ).mapValues { it.value.toByteArray() }
    val pages = listOf("OPS/images/2 a.jpg", "OPS/images/1.jpg")
    assertEquals(EpubScan("漫画", "甲、乙", "rtl", pages), parseEpubIndex(pages.toSet(), xml))
    assertThrows(Exception::class.java) { parseEpubIndex(emptySet(), xml) }
  }

  @Test fun rejectsMissingContainerAndOpf() {
    assertThrows(Exception::class.java) { parseEpubIndex(emptySet(), emptyMap()) }
    val container = "<container><rootfile full-path='missing.opf'/></container>".toByteArray()
    assertThrows(Exception::class.java) { parseEpubIndex(emptySet(), mapOf("META-INF/container.xml" to container)) }
  }

  @Test fun fastPathIndexes50PageMangaWithAtMost5Reads() {
    val entries = mutableMapOf<String, ByteArray>()
    val names = mutableSetOf<String>()
    entries["META-INF/container.xml"] = "<container><rootfile full-path='OEBPS/content.opf'/></container>".toByteArray()
    val manifest = StringBuilder()
    val spine = StringBuilder()
    val expected = mutableListOf<String>()
    for (i in 1..50) {
      val id = String.format("%03d", i)
      val img = "OEBPS/images/$id.jpg"
      val xhtml = "OEBPS/text/$id.xhtml"
      names.add(img)
      names.add(xhtml)
      expected.add(img)
      manifest.append("<item id='img$id' href='images/$id.jpg' media-type='image/jpeg'/>")
      manifest.append("<item id='page$id' href='text/$id.xhtml' media-type='application/xhtml+xml'/>")
      spine.append("<itemref idref='page$id'/>")
      entries[xhtml] = "<html xmlns='http://www.w3.org/1999/xhtml'><body><img src='../images/$id.jpg'/></body></html>".toByteArray()
    }
    entries["OEBPS/content.opf"] = """
      <package xmlns:dc="http://purl.org/dc/elements/1.1/">
        <metadata><dc:title>Kmoe测试</dc:title><dc:creator>作者</dc:creator><meta name="primary-writing-mode" content="horizontal-rl"/></metadata>
        <manifest>$manifest</manifest>
        <spine>$spine</spine>
      </package>
    """.trimIndent().toByteArray()
    var reads = 0
    val scan = parseEpubFast(names) { path ->
      reads += 1
      entries[path]
    }
    assertEquals(EpubScan("Kmoe测试", "作者", "rtl", expected), scan)
    assertEquals(true, reads <= 5)
  }

  @Test fun fastPathFallsBackWhenSampleMismatchOrMultiImagePerPage() {
    val names = setOf("OEBPS/images/1.jpg", "OEBPS/images/2.jpg", "OEBPS/text/a.xhtml", "OEBPS/text/b.xhtml")
    val entries = mapOf(
      "META-INF/container.xml" to "<container><rootfile full-path='OEBPS/book.opf'/></container>".toByteArray(),
      "OEBPS/book.opf" to """
        <package><metadata><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">乱序</dc:title></metadata>
          <manifest>
            <item id="i1" href="images/1.jpg" media-type="image/jpeg"/>
            <item id="i2" href="images/2.jpg" media-type="image/jpeg"/>
            <item id="a" href="text/a.xhtml" media-type="application/xhtml+xml"/>
            <item id="b" href="text/b.xhtml" media-type="application/xhtml+xml"/>
          </manifest>
          <spine><itemref idref="a"/><itemref idref="b"/></spine>
        </package>
      """.trimIndent().toByteArray(),
      "OEBPS/text/a.xhtml" to "<img src='../images/2.jpg'/>".toByteArray(),
      "OEBPS/text/b.xhtml" to "<img src='../images/1.jpg'/>".toByteArray(),
    )
    val scan = parseEpubFast(names) { path -> entries[path] }
    assertEquals(listOf("OEBPS/images/2.jpg", "OEBPS/images/1.jpg"), scan.pages)
  }

  @Test fun boundsBothDeclaredAndStreamedMarkup() {
    val budget = EpubMarkupBudget()
    val limit = 4 * 1024 * 1024
    assertThrows(IllegalArgumentException::class.java) {
      budget.read(ByteArrayInputStream(byteArrayOf()), limit.toLong() + 1)
    }
    val data = ByteArray(limit + 1)
    for (size in listOf(-1L, 1L)) {
      assertThrows(IllegalArgumentException::class.java) { budget.read(ByteArrayInputStream(data), size) }
    }
    repeat(8) {
      assertEquals(limit, budget.read(ByteArrayInputStream(data, 0, limit), -1).size)
    }
    assertThrows(IllegalArgumentException::class.java) { budget.read(ByteArrayInputStream(data), -1) }
  }
}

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

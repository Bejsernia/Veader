package com.veader.reader

import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.math.max

/**
 * Mirrors VeaderRulerView's prop-order invariant:
 * React Native delivers @ReactProp setters alphabetically (currentGroup before groupCount),
 * so requestedGroup must stay unclamped until evaluated against the settled groupCount.
 */
private class RulerPropState {
  var groupCount: Int = 1
    private set
  var requestedGroup: Int = 0
    private set
  var currentGroup: Int = 0
    private set
  var isLtr: Boolean = true
    private set

  fun maxGroup(): Int = max(0, groupCount - 1)
  fun logicalPage(): Int = if (isLtr) currentGroup + 1 else maxGroup() - currentGroup + 1

  fun applyCurrentGroup(value: Int) {
    requestedGroup = value
    sync()
  }

  fun applyGroupCount(value: Int) {
    groupCount = max(1, value)
    sync()
  }

  fun applyIsLtr(value: Boolean) {
    isLtr = value
    sync()
  }

  private fun sync() {
    currentGroup = requestedGroup.coerceIn(0, maxGroup())
  }
}

class VeaderRulerPropTest {
  @Test fun preservesRtlFirstPageWhenCurrentGroupArrivesBeforeGroupCount() {
    val state = RulerPropState()
    // Alphabetical React Native mount order: currentGroup -> groupCount -> isLtr
    state.applyCurrentGroup(380)
    state.applyGroupCount(381)
    state.applyIsLtr(false)

    assertEquals(380, state.currentGroup)
    assertEquals(1, state.logicalPage())
  }

  @Test fun clampsSafelyWhenGroupCountShrinksOnChapterChange() {
    val state = RulerPropState()
    state.applyCurrentGroup(380)
    state.applyGroupCount(381)
    state.applyIsLtr(false)
    assertEquals(380, state.currentGroup)

    // Switch to shorter chapter with 200 pages
    state.applyGroupCount(200)
    assertEquals(199, state.currentGroup)
    assertEquals(1, state.logicalPage())
  }
}

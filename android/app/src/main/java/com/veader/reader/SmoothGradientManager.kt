package com.veader.reader

import android.graphics.drawable.GradientDrawable
import android.view.View
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

/** Lightweight native linear gradient using Android's GradientDrawable to avoid JS strip banding. */
class SmoothGradientManager : SimpleViewManager<View>() {
  override fun getName() = "VeaderGradient"

  private class GradientState(
    var colors: IntArray = intArrayOf(),
    var orientation: GradientDrawable.Orientation = GradientDrawable.Orientation.LEFT_RIGHT,
  )

  override fun createViewInstance(reactContext: ThemedReactContext): View =
    View(reactContext).apply { tag = GradientState() }

  private fun state(view: View): GradientState =
    (view.tag as? GradientState) ?: GradientState().also { view.tag = it }

  private fun apply(view: View, state: GradientState) {
    view.background = if (state.colors.size >= 2) GradientDrawable(state.orientation, state.colors) else null
  }

  @ReactProp(name = "colors")
  fun setColors(view: View, colors: ReadableArray?) {
    val current = state(view)
    current.colors = if (colors == null) intArrayOf() else IntArray(colors.size()) { index -> colors.getInt(index) }
    apply(view, current)
  }

  @ReactProp(name = "orientation")
  fun setOrientation(view: View, orientation: String?) {
    val current = state(view)
    current.orientation = if (orientation == "vertical") {
      GradientDrawable.Orientation.TOP_BOTTOM
    } else {
      GradientDrawable.Orientation.LEFT_RIGHT
    }
    apply(view, current)
  }
}

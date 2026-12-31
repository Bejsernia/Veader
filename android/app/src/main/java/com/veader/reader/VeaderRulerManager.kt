package com.veader.reader

import android.graphics.Color
import com.facebook.react.common.MapBuilder
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class VeaderRulerManager : SimpleViewManager<VeaderRulerView>() {
  override fun getName() = "VeaderRuler"

  override fun createViewInstance(reactContext: ThemedReactContext): VeaderRulerView =
    VeaderRulerView(reactContext)

  override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
    MapBuilder.builder<String, Any>()
      .put("onDragStateChange", MapBuilder.of("registrationName", "onDragStateChange"))
      .put("onPreviewGroup", MapBuilder.of("registrationName", "onPreviewGroup"))
      .put("onSeekGroup", MapBuilder.of("registrationName", "onSeekGroup"))
      .build()

  @ReactProp(name = "groupCount", defaultInt = 1)
  fun setGroupCount(view: VeaderRulerView, value: Int) = view.setGroupCount(value)

  @ReactProp(name = "currentGroup", defaultInt = 0)
  fun setCurrentGroup(view: VeaderRulerView, value: Int) = view.setCurrentGroup(value)

  @ReactProp(name = "pageCount", defaultInt = 1)
  fun setPageCount(view: VeaderRulerView, value: Int) = view.setPageCount(value)

  @ReactProp(name = "isLtr", defaultBoolean = true)
  fun setIsLtr(view: VeaderRulerView, value: Boolean) = view.setIsLtr(value)

  @ReactProp(name = "doublePage", defaultBoolean = false)
  fun setDoublePage(view: VeaderRulerView, value: Boolean) = view.setDoublePage(value)

  @ReactProp(name = "doubleCoverSolo", defaultBoolean = true)
  fun setDoubleCoverSolo(view: VeaderRulerView, value: Boolean) = view.setDoubleCoverSolo(value)

  @ReactProp(name = "showCounter", defaultBoolean = true)
  fun setShowCounter(view: VeaderRulerView, value: Boolean) = view.setShowCounter(value)

  @ReactProp(name = "reducedMotion", defaultBoolean = false)
  fun setReducedMotion(view: VeaderRulerView, value: Boolean) = view.setReducedMotion(value)

  @ReactProp(name = "isDark", defaultBoolean = true)
  fun setIsDark(view: VeaderRulerView, value: Boolean) = view.setIsDark(value)

  @ReactProp(name = "accentColor", customType = "Color", defaultInt = Color.WHITE)
  fun setAccentColor(view: VeaderRulerView, value: Int) = view.setAccentColor(value)

  @ReactProp(name = "accentTextColor", customType = "Color", defaultInt = Color.WHITE)
  fun setAccentTextColor(view: VeaderRulerView, value: Int) = view.setAccentTextColor(value)

  @ReactProp(name = "textColor", customType = "Color", defaultInt = Color.GRAY)
  fun setTextColor(view: VeaderRulerView, value: Int) = view.setTextColor(value)

  @ReactProp(name = "fadeColor", customType = "Color", defaultInt = Color.BLACK)
  fun setFadeColor(view: VeaderRulerView, value: Int) = view.setFadeColor(value)

  override fun onAfterUpdateTransaction(view: VeaderRulerView) {
    super.onAfterUpdateTransaction(view)
    view.onPropsUpdated()
  }
}

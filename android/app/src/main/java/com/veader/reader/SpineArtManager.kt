package com.veader.reader

import android.graphics.*
import android.text.TextPaint
import android.text.TextUtils
import android.util.LruCache
import android.view.View
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

// Small samples from the cover worker. Never open files during layout or drawing.
internal val spineSamples = LruCache<String, Bitmap>(128)

class SpineArtManager : SimpleViewManager<SpineArt>() {
  override fun getName() = "VeaderSpineArt"
  override fun createViewInstance(context: ThemedReactContext) = SpineArt(context)

  @ReactProp(name = "binding")
  fun setBinding(view: SpineArt, binding: ReadableMap?) = view.bind(binding)
}

class SpineArt(context: ThemedReactContext) : View(context) {
  private val dp = resources.displayMetrics.density
  private val paint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
    textAlign = Paint.Align.CENTER
    typeface = Typeface.DEFAULT_BOLD
  }
  private var hue = Color.GRAY
  private var ink = Color.BLACK
  private var footer = Color.GRAY
  private var label = ""
  private var number = ""
  private var sample: Bitmap? = null

  fun bind(data: ReadableMap?) {
    hue = data?.getInt("hue") ?: Color.GRAY
    ink = data?.getInt("ink") ?: Color.BLACK
    footer = data?.getInt("footer") ?: hue
    label = data?.getString("title").orEmpty()
    number = data?.getString("number").orEmpty()
    sample = data?.getString("source")?.let { spineSamples.get(it) }
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    val w = width.toFloat()
    val h = height.toFloat()
    val cx = w / 2
    paint.color = hue
    paint.alpha = 82
    canvas.drawRect(0f, 0f, w, h, paint)
    paint.color = hue
    canvas.drawRect(0f, 0f, w, 5*dp, paint)
    val strip = RectF(0f, h-30*dp, w, h-4*dp)
    canvas.drawRect(strip, paint)
    sample?.let { image ->
      val side = minOf(image.width, image.height)
      val x = (image.width - side)/2
      val y = (image.height - side)/2
      canvas.drawBitmap(image, Rect(x,y,x+side,y+side), strip, paint)
    }
    paint.color = footer
    canvas.drawRect(0f,h-4*dp,w,h,paint)
    paint.color = ink
    paint.textSize = 13*dp
    paint.textSize *= minOf(1f,(w-4*dp)/paint.measureText(number).coerceAtLeast(1f))
    canvas.drawText(number,cx,h-37*dp,paint)
    paint.textSize = 12*dp
    val cy = (h-48*dp)/2
    if (label.contains('\n')) {
      val lines = label.split('\n')
      val top = cy - (lines.size-1)*7*dp
      lines.forEachIndexed { i,line -> canvas.drawText(line,cx,top+(i*14+4)*dp,paint) }
    } else {
      canvas.save()
      canvas.rotate(90f,cx,cy)
      val short = TextUtils.ellipsize(label,paint,(h-62*dp).coerceAtLeast(0f),TextUtils.TruncateAt.END)
      canvas.drawText(short.toString(),cx,cy+4*dp,paint)
      canvas.restore()
    }
    paint.color = 0x27ffffff
    canvas.drawRect(dp,0f,3*dp,h,paint)
    paint.color = 0x26000000
    canvas.drawRect(w-3*dp,0f,w,h,paint)
  }
}

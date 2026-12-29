package com.veader.reader

import android.graphics.*
import android.text.TextPaint
import android.text.TextUtils
import android.util.LruCache
import android.view.View
import android.view.ViewGroup
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.RCTEventEmitter
import kotlin.math.roundToInt

internal data class SpineSample(val image: Bitmap, val accent: Int)
internal val spineSamples = LruCache<String, SpineSample>(128)

class SpineArtManager : SimpleViewManager<SpineArt>() {
  override fun getName() = "VeaderSpineArt"
  override fun createViewInstance(context: ThemedReactContext) = SpineArt(context)
  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    mutableMapOf("topSpineAction" to mapOf("registrationName" to "onSpineAction"))

  @ReactProp(name = "bindings")
  fun setBindings(view: SpineArt, bindings: ReadableArray?) = view.bind(bindings)
}

// One bridge update per recycled row. Keep real, separate accessible buttons for each volume.
class SpineArt(private val react: ThemedReactContext) : ViewGroup(react) {
  private val dp = resources.displayMetrics.density
  private val buttons = mutableListOf<VolumeButton>()

  fun bind(data: ReadableArray?) {
    val count = data?.size() ?: 0
    while (buttons.size < count) {
      val button = VolumeButton(react)
      button.setOnClickListener { send(button, false) }
      button.setOnLongClickListener { send(button, true); true }
      buttons.add(button)
      addView(button)
    }
    var x = 0
    buttons.forEachIndexed { index, button ->
      if (index >= count) {
        button.visibility = GONE
        button.art = null
        button.illustration = null
        return@forEachIndexed
      }
      val item = requireNotNull(data?.getMap(index))
      button.visibility = VISIBLE
      x += item.getInt("gap")
      button.start = (x * dp).roundToInt()
      x += item.getInt("width")
      button.end = (x * dp).roundToInt()
      button.tall = (item.getInt("height") * dp).roundToInt()
      button.volume = item.getDouble("id")
      button.contentDescription = item.getString("description")
      button.number = item.getString("number").orEmpty()
      button.read = item.getBoolean("read")
      val sample = spineSamples.get(item.getString("source").orEmpty())
      button.setIllustration(sample?.image, item.getInt("illustration"))
      val key = Template(item.getInt("series"), item.getBoolean("dark"),
        item.getString("title").orEmpty(), item.getBoolean("vertical"),
        button.end - button.start, button.tall, dp, sample)
      button.art = templates.get(key) ?: key.render().also { templates.put(key, it) }
      button.invalidate()
    }
    if (height > 0) place()
  }

  private fun send(button: VolumeButton, manage: Boolean) {
    react.getJSModule(RCTEventEmitter::class.java).receiveEvent(id, "topSpineAction",
      Arguments.createMap().apply { putDouble("id", button.volume); putBoolean("manage", manage) })
  }

  private fun place() {
    for (b in buttons) if (b.visibility == VISIBLE)
      b.layout(b.start, height-b.tall, b.end, height)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = place()
}

private class VolumeButton(context: ThemedReactContext) : View(context) {
  var start = 0
  var end = 0
  var tall = 0
  var volume = 0.0
  var number = ""
  var read = false
  var art: Bitmap? = null
  var illustration: Bitmap? = null
  private val crop = Rect()
  private val panel = RectF()
  private val photo = Paint(Paint.FILTER_BITMAP_FLAG)
  fun setIllustration(image: Bitmap?, index: Int) {
    illustration = image
    if (image == null) return
    // Use different details of the local illustration without decoding seven copies.
    val size = (minOf(image.width,image.height) * 0.46f).roundToInt().coerceAtLeast(1)
    val x = ((image.width - size) * ((index * 3) % 7) / 6f).roundToInt()
    val y = ((image.height - size) * (0.24f + ((index * 5) % 7) * 0.076f)).roundToInt()
    crop.set(x,y,x+size,y+size)
  }
  private val dp = resources.displayMetrics.density
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    typeface = Typeface.DEFAULT_BOLD
    textAlign = Paint.Align.CENTER
  }
  init {
    isFocusable = true
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
  }
  override fun getAccessibilityClassName() = "android.widget.Button"
  override fun drawableStateChanged() {
    super.drawableStateChanged()
    alpha = if (isPressed) 0.65f else 1f
  }
  override fun onDraw(canvas: Canvas) {
    art?.let { canvas.drawBitmap(it, 0f, 0f, null) }
    illustration?.let { image ->
      val side = minOf(width - 4*dp, 22*dp)
      panel.set((width-side)/2,height-15.5f*dp-side/2,(width+side)/2,height-15.5f*dp+side/2)
      canvas.drawBitmap(image,crop,panel,photo)
    }
    paint.color = Color.WHITE
    paint.textSize = 13*dp
    paint.textSize *= minOf(1f, (width-5*dp)/paint.measureText(number).coerceAtLeast(1f))
    canvas.drawText(number,width/2f,height-33*dp,paint)
    if (read) {
      paint.color = 0xff35ca93.toInt()
      canvas.drawRect(dp,height-4*dp,width-dp,height-1*dp,paint)
    }
  }
}

// Cache only immutable printed artwork. Progress and numbering never enter the shared image.
private val templates = object : LruCache<Template,Bitmap>(8 * 1024 * 1024) {
  override fun sizeOf(key: Template, value: Bitmap) = value.allocationByteCount
}

private data class Template(val series: Int, val dark: Boolean, val title: String, val vertical: Boolean,
  val w: Int, val h: Int, val dp: Float, val sample: SpineSample?) {
  fun render(): Bitmap {
    val result = Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888)
    val c = Canvas(result)
    c.scale(dp,dp)
    val width = w/dp
    val height = h/dp
    val mid = width/2
    val variant = series % 3
    val hue = (sample?.accent?.takeIf { it >= 0 } ?: ((series * 137L) % 360).toInt()).toFloat()
    fun tone(s: Float, v: Float) = Color.HSVToColor(floatArrayOf(hue,s,v))
    val ink = tone(0.61f,0.28f)
    val accent = tone(0.8f,0.61f)
    val paper = if (dark) 0xffeee8d8.toInt() else 0xfffff9ed.toInt()
    val reverse = variant == 1
    val p = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
      textAlign = Paint.Align.CENTER
      typeface = Typeface.DEFAULT_BOLD
      color = if (reverse) ink else paper
    }
    val bounds = RectF(0f,0f,width,height)
    c.clipPath(Path().apply { addRoundRect(bounds,2.4f,2.4f,Path.Direction.CW) })
    c.drawRect(bounds,p)
    fun band(y: Float, size: Float, color: Int) {
      p.color = color
      c.drawRect(0f,y,width,y+size,p)
    }
    val foil = 0xffedbf65.toInt()
    band(0f,6f,accent)
    band(7f,1f,if (reverse) foil else accent)
    if (variant == 2) {
      band(1f,4f,ink)
      p.color = foil
      c.drawCircle(mid,3f,1.8f,p)
    }
    val center = (height-42f)/2
    p.color = if (reverse) paper else ink
    p.textSize = 11.7f
    if (vertical) {
      val lines = title.split('\n')
      val leading = minOf(18f,(height-63)/lines.size)
      p.textSize = minOf(16f,leading-0.8f)
      p.isFakeBoldText = lines.size <= 3
      val top = center-(lines.size-1)*leading/2
      lines.forEachIndexed { i,line -> c.drawText(line,mid,top+i*leading+p.textSize*0.36f,p) }
      if (height-61-lines.size*leading >= 14) {
        // Small foil printer's ornament under short vertical titles.
        val y = (center + lines.size*leading/2 + height-49)/2
        p.color = if (reverse) foil else accent
        c.drawRect(mid-7,y-0.45f,mid+7,y+0.45f,p)
        c.save()
        c.rotate(45f,mid,y)
        c.drawRect(mid-2,y-2,mid+2,y+2,p)
        c.restore()
      }
    } else {
      c.save()
      c.rotate(90f,mid,center)
      c.drawText(TextUtils.ellipsize(title,p,height-62,TextUtils.TruncateAt.END).toString(),mid,center+4,p)
      c.restore()
    }
    band(height-49,49f,if (reverse) accent else ink)
    band(height-49,1f,if (reverse) foil else accent)
    if (variant == 0) {
      p.color = accent
      c.drawCircle(mid,height-38,9.3f,p)
    }
    // A geometric endpaper remains visible around the illustration and on unillustrated books.
    band(height-28,25f,accent)
    c.save()
    c.clipRect(0f,height-28,width,height-3)
    p.style = Paint.Style.STROKE
    p.strokeWidth = 0.7f
    p.color = foil
    p.alpha = 156
    for (i in 0..5) {
      val y = height-26f + i*5
      for (j in -1..4) {
        val x = j*12f + (i%2)*6f
        c.drawArc(x-6,y-6,x+6,y+6,180f,180f,false,p)
        c.drawArc(x-3,y-3,x+3,y+3,180f,180f,false,p)
      }
    }
    p.style = Paint.Style.FILL
    c.restore()
    if (sample != null) {
      val side = minOf(width-4,22f)/2+0.6f
      p.color = foil
      c.drawRect(mid-side,height-15.5f-side,mid+side,height-15.5f+side,p)
    }
    band(height-3,2f,if (variant == 1) foil else accent)
    p.shader = LinearGradient(0f,0f,width,0f,
      intArrayOf(0x50000000,0x42ffffff,0x00ffffff,0x00000000,0x56000000),
      floatArrayOf(0f,0.12f,0.32f,0.81f,1f),Shader.TileMode.CLAMP)
    c.drawRect(bounds,p)
    return result
  }
}

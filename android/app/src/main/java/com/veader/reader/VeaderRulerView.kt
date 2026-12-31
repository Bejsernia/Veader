package com.veader.reader

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.SystemClock
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.events.RCTEventEmitter
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * 100% native Android comic page vernier ruler.
 * Touch tracking, exponential inertia, magnetic snap, Canvas drawing (ticks, labels,
 * live counter, center needle, fade masks) and hardware micro-haptics all run
 * synchronously inside the same Choreographer VSYNC frame.
 */
class VeaderRulerView(context: Context) : View(context) {

  companion object {
    private const val MODE_IDLE = 0
    private const val MODE_DRAGGING = 1
    private const val MODE_COASTING = 2
    private const val MODE_SNAPPING = 3

    private const val FRICTION = 4.2f
    private const val SNAP_DURATION_MS = 110f
    private const val MIN_COAST_SPEED_DP = 420f
    private const val STOP_COAST_SPEED_DP = 35f
    private const val IDLE_THRESHOLD_MS = 80L
  }

  private val density = resources.displayMetrics.density
  private val scaledDensity = resources.displayMetrics.scaledDensity

  // Configurable properties
  private var groupCount: Int = 1
  private var requestedGroup: Int = 0
  private var currentGroup: Int = 0
  private var pageCount: Int = 1
  private var isLtr: Boolean = true
  private var doublePage: Boolean = false
  private var doubleCoverSolo: Boolean = true
  private var showCounter: Boolean = true
  private var reducedMotion: Boolean = false
  private var isDark: Boolean = true

  private var accentColor: Int = Color.parseColor("#E89242")
  private var accentTextColor: Int = Color.parseColor("#E89242")
  private var textColor: Int = Color.parseColor("#9A9AA3")
  private var fadeColor: Int = Color.parseColor("#16161B")

  // Physics state (pixels)
  private var mode: Int = MODE_IDLE
  private var offsetPx: Float = 0f
  private var velocityPxPerSec: Float = 0f
  private var dragOriginGroup: Int = 0
  private var lastTickGroup: Int = 0
  private var lastTouchX: Float = 0f
  private var lastMoveTimeMs: Long = 0L
  private var lastFrameTimeNanos: Long = 0L
  private var lastHapticTimeMs: Long = 0L
  private var lastPreviewEmitMs: Long = 0L

  // Snap state
  private var snapStartPx: Float = 0f
  private var snapTargetPx: Float = 0f
  private var snapTargetGroup: Int = 0
  private var snapStartTimeMs: Long = 0L

  private var velocityTracker: VelocityTracker? = null

  // Paints
  private val tickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val needlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textSize = 11f * scaledDensity
    textAlign = Paint.Align.CENTER
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    fontFeatureSettings = "tnum"
  }
  private val counterLeftPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textSize = 15f * scaledDensity
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    fontFeatureSettings = "tnum"
  }
  private val counterRightPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textSize = 15f * scaledDensity
    typeface = Typeface.create("sans-serif", Typeface.NORMAL)
    fontFeatureSettings = "tnum"
  }
  private val maskPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
  }
  private val tmpRect = RectF()
  private var gradientCacheWidth = -1
  private var gradientCacheHeight = -1
  private var gradientCacheTop = -1f

  private val frameRunnable = object : Runnable {
    override fun run() {
      if (mode != MODE_COASTING && mode != MODE_SNAPPING) return
      val nowNanos = System.nanoTime()
      val dt = if (lastFrameTimeNanos == 0L) 0.016f
      else ((nowNanos - lastFrameTimeNanos) / 1_000_000_000.0).toFloat().coerceIn(0.001f, 0.05f)
      lastFrameTimeNanos = nowNanos

      val maxPx = maxOffsetPx()
      if (mode == MODE_COASTING) {
        val decay = exp(-FRICTION * dt)
        offsetPx += velocityPxPerSec * (1f - decay) / FRICTION
        velocityPxPerSec *= decay

        if (offsetPx <= 0f) {
          offsetPx = 0f
          checkTickCrossing()
          invalidate()
          commitAndFinish(0)
          return
        }
        if (offsetPx >= maxPx) {
          offsetPx = maxPx
          checkTickCrossing()
          invalidate()
          commitAndFinish(maxGroup())
          return
        }

        checkTickCrossing()
        invalidate()

        if (abs(velocityPxPerSec) < STOP_COAST_SPEED_DP * density) {
          startSnap()
        } else {
          postOnAnimation(this)
        }
      } else if (mode == MODE_SNAPPING) {
        val elapsed = (SystemClock.uptimeMillis() - snapStartTimeMs).toFloat()
        val t = (elapsed / SNAP_DURATION_MS).coerceIn(0f, 1f)
        val eased = 1f - (1f - t).pow(3)
        offsetPx = snapStartPx + (snapTargetPx - snapStartPx) * eased
        checkTickCrossing()
        invalidate()
        if (t >= 1f) {
          offsetPx = snapTargetPx
          commitAndFinish(snapTargetGroup)
        } else {
          postOnAnimation(this)
        }
      }
    }
  }

  private fun stepPx(): Float = (if (doublePage) 14f else 10f) * density
  private fun maxGroup(): Int = max(0, groupCount - 1)
  private fun maxOffsetPx(): Float = maxGroup() * stepPx()
  private fun logicalOf(group: Int): Int = if (isLtr) group else maxGroup() - group

  private fun firstPageOf(group: Int): Int {
    val logical = logicalOf(group)
    if (logical < 0) return 0
    if (logical >= groupCount) return max(0, pageCount - 1)
    val step = if (doublePage) 2 else 1
    val offset = if (doublePage && doubleCoverSolo) 1 else 0
    return max(0, logical * step - offset)
  }

  private fun groupOfPage(page: Int): Int {
    val step = if (doublePage) 2 else 1
    val offset = if (doublePage && doubleCoverSolo) 1 else 0
    val logical = (page + offset) / step
    return if (isLtr) logical else maxGroup() - logical
  }

  private fun labelForGroup(group: Int): String {
    val first = firstPageOf(group)
    val next = first + 1
    return if (doublePage && next < pageCount && groupOfPage(next) == group) {
      "${first + 1}–${next + 1}"
    } else {
      "${first + 1}"
    }
  }

  private fun updateA11y(displayGroup: Int) {
    val pageNum = firstPageOf(displayGroup) + 1
    contentDescription = "第 $pageNum 页，共 $pageCount 页"
  }

  private fun syncIdleOffset() {
    if (mode != MODE_IDLE) return
    val clamped = requestedGroup.coerceIn(0, maxGroup())
    currentGroup = clamped
    offsetPx = clamped * stepPx()
    lastTickGroup = clamped
    updateA11y(clamped)
    invalidate()
  }

  fun onPropsUpdated() {
    syncIdleOffset()
  }

  // Property setters
  fun setGroupCount(value: Int) {
    val safe = max(1, value)
    if (groupCount == safe) return
    groupCount = safe
    syncIdleOffset()
  }

  fun setCurrentGroup(value: Int) {
    // Store the raw requested group before clamping: React Native delivers
    // props alphabetically (currentGroup before groupCount), so clamping
    // early with default groupCount=1 wrongly collapses RTL page 1 to 0 (last page).
    if (requestedGroup == value && mode == MODE_IDLE) return
    requestedGroup = value
    syncIdleOffset()
  }

  fun setPageCount(value: Int) {
    val safe = max(1, value)
    if (pageCount == safe) return
    pageCount = safe
    updateA11y(if (mode == MODE_IDLE) currentGroup else lastTickGroup)
    invalidate()
  }

  fun setIsLtr(value: Boolean) {
    if (isLtr == value) return
    isLtr = value
    syncIdleOffset()
  }

  fun setDoublePage(value: Boolean) {
    if (doublePage == value) return
    doublePage = value
    syncIdleOffset()
  }

  fun setDoubleCoverSolo(value: Boolean) {
    if (doubleCoverSolo == value) return
    doubleCoverSolo = value
    invalidate()
  }

  fun setShowCounter(value: Boolean) {
    if (showCounter == value) return
    showCounter = value
    gradientCacheHeight = -1
    requestLayout()
    invalidate()
  }

  fun setReducedMotion(value: Boolean) {
    reducedMotion = value
  }

  fun setIsDark(value: Boolean) {
    if (isDark == value) return
    isDark = value
    invalidate()
  }

  fun setAccentColor(value: Int) {
    if (accentColor == value) return
    accentColor = value
    invalidate()
  }

  fun setAccentTextColor(value: Int) {
    if (accentTextColor == value) return
    accentTextColor = value
    invalidate()
  }

  fun setTextColor(value: Int) {
    if (textColor == value) return
    textColor = value
    invalidate()
  }

  fun setFadeColor(value: Int) {
    if (fadeColor == value) return
    fadeColor = value
    gradientCacheHeight = -1
    invalidate()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val desiredH = ((if (showCounter) 82f else 54f) * density).roundToInt()
    val w = resolveSize(0, widthMeasureSpec)
    val h = resolveSize(desiredH, heightMeasureSpec)
    setMeasuredDimension(w, h)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    gradientCacheWidth = -1
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(frameRunnable)
    velocityTracker?.recycle()
    velocityTracker = null
    mode = MODE_IDLE
    super.onDetachedFromWindow()
  }

  private fun emitEvent(name: String, params: WritableMap) {
    val reactContext = context as? ReactContext ?: return
    reactContext.getJSModule(RCTEventEmitter::class.java).receiveEvent(id, name, params)
  }

  private fun emitDragState(dragging: Boolean) {
    val map = Arguments.createMap()
    map.putBoolean("dragging", dragging)
    emitEvent("onDragStateChange", map)
  }

  private fun emitPreview(group: Int) {
    val map = Arguments.createMap()
    map.putInt("group", group)
    emitEvent("onPreviewGroup", map)
  }

  private fun emitSeek(group: Int) {
    val map = Arguments.createMap()
    map.putInt("group", group)
    emitEvent("onSeekGroup", map)
  }

  private fun checkTickCrossing() {
    val step = stepPx()
    if (step <= 0f) return
    val pos = offsetPx / step
    val prev = lastTickGroup
    var crossed = prev
    if (pos >= prev + 0.94f) {
      crossed = min(maxGroup(), floor(pos + 0.06f).toInt())
    } else if (pos <= prev - 0.94f) {
      crossed = max(0, ceil(pos - 0.06f).toInt())
    }
    if (crossed != prev) {
      lastTickGroup = crossed
      val now = SystemClock.uptimeMillis()
      val logical = logicalOf(crossed)
      val isMajor = logical == 0 || logical == maxGroup() || (logical + 1) % 5 == 0
      val minGap = if (isMajor) 22L else 34L
      if (lastHapticTimeMs == 0L || now - lastHapticTimeMs >= minGap) {
        lastHapticTimeMs = now
        VeaderHapticsEngine.trigger(context, this, isMajor)
      }
      if (!showCounter && (lastPreviewEmitMs == 0L || now - lastPreviewEmitMs >= 32L)) {
        lastPreviewEmitMs = now
        emitPreview(crossed)
      }
    }
  }

  private fun startSnap() {
    val step = stepPx()
    val target = (offsetPx / step).roundToInt().coerceIn(0, maxGroup())
    val targetPx = target * step
    if (abs(offsetPx - targetPx) < 0.5f * density) {
      offsetPx = targetPx
      commitAndFinish(target)
      return
    }
    mode = MODE_SNAPPING
    snapStartPx = offsetPx
    snapTargetPx = targetPx
    snapTargetGroup = target
    snapStartTimeMs = SystemClock.uptimeMillis()
    lastFrameTimeNanos = System.nanoTime()
    postOnAnimation(frameRunnable)
  }

  private fun commitAndFinish(targetGroup: Int) {
    removeCallbacks(frameRunnable)
    val clamped = targetGroup.coerceIn(0, maxGroup())
    if (clamped != lastTickGroup) {
      lastTickGroup = clamped
      val logical = logicalOf(clamped)
      val isMajor = logical == 0 || logical == maxGroup() || (logical + 1) % 5 == 0
      VeaderHapticsEngine.trigger(context, this, isMajor)
    }
    val origin = dragOriginGroup
    mode = MODE_IDLE
    requestedGroup = clamped
    currentGroup = clamped
    offsetPx = clamped * stepPx()
    velocityPxPerSec = 0f
    updateA11y(clamped)
    invalidate()
    emitDragState(false)
    if (clamped != origin) {
      emitSeek(clamped)
    }
  }

  private fun cancelDragAndRestore() {
    removeCallbacks(frameRunnable)
    mode = MODE_IDLE
    velocityPxPerSec = 0f
    offsetPx = dragOriginGroup * stepPx()
    lastTickGroup = dragOriginGroup
    updateA11y(dragOriginGroup)
    invalidate()
    emitDragState(false)
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (groupCount <= 1) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        parent?.requestDisallowInterceptTouchEvent(true)
        removeCallbacks(frameRunnable)
        val wasMoving = mode == MODE_COASTING || mode == MODE_SNAPPING
        dragOriginGroup = currentGroup
        if (!wasMoving) {
          offsetPx = currentGroup * stepPx()
          lastTickGroup = currentGroup
        }
        velocityPxPerSec = 0f
        mode = MODE_DRAGGING
        lastTouchX = event.x
        lastMoveTimeMs = event.eventTime
        lastHapticTimeMs = 0L
        lastPreviewEmitMs = 0L
        velocityTracker?.recycle()
        velocityTracker = VelocityTracker.obtain().apply { addMovement(event) }
        emitDragState(true)
        return true
      }

      MotionEvent.ACTION_MOVE -> {
        if (mode != MODE_DRAGGING) return true
        val tracker = velocityTracker ?: VelocityTracker.obtain().also { velocityTracker = it }
        tracker.addMovement(event)
        tracker.computeCurrentVelocity(1000)

        val dx = lastTouchX - event.x
        lastTouchX = event.x
        if (abs(dx) >= 0.75f * density) {
          lastMoveTimeMs = event.eventTime
        }
        val speedDpPerSec = abs(tracker.xVelocity) / density
        val gain = if (speedDpPerSec < 600f) 1f
        else min(2.8f, 1f + (speedDpPerSec - 600f) / 1000f * 0.9f)
        offsetPx = (offsetPx + dx * gain).coerceIn(0f, maxOffsetPx())
        checkTickCrossing()
        invalidate()
        return true
      }

      MotionEvent.ACTION_UP -> {
        parent?.requestDisallowInterceptTouchEvent(false)
        if (mode != MODE_DRAGGING) return true
        val tracker = velocityTracker
        tracker?.addMovement(event)
        tracker?.computeCurrentVelocity(1000)
        val vx = tracker?.xVelocity ?: 0f
        velocityTracker?.recycle()
        velocityTracker = null

        val speedDpPerSec = abs(vx) / density
        val idleMs = event.eventTime - lastMoveTimeMs
        if (reducedMotion) {
          val target = (offsetPx / stepPx()).roundToInt().coerceIn(0, maxGroup())
          commitAndFinish(target)
        } else if (idleMs < IDLE_THRESHOLD_MS && speedDpPerSec > MIN_COAST_SPEED_DP) {
          val coastGain = ((speedDpPerSec / 1000f) * 0.75f).coerceIn(1f, 1.6f)
          velocityPxPerSec = -vx * coastGain
          mode = MODE_COASTING
          lastFrameTimeNanos = System.nanoTime()
          postOnAnimation(frameRunnable)
        } else {
          startSnap()
        }
        return true
      }

      MotionEvent.ACTION_CANCEL -> {
        parent?.requestDisallowInterceptTouchEvent(false)
        velocityTracker?.recycle()
        velocityTracker = null
        if (mode == MODE_DRAGGING) {
          cancelDragAndRestore()
        }
        return true
      }
    }
    return super.onTouchEvent(event)
  }

  private fun ensureGradients(w: Int, h: Int, rulerTop: Float) {
    if (
      gradientCacheWidth == w &&
      gradientCacheHeight == h &&
      gradientCacheTop == rulerTop
    ) {
      return
    }
    val fadeRatio = (44f * density / w.toFloat()).coerceIn(0.05f, 0.45f)
    maskPaint.shader = LinearGradient(
      0f, rulerTop, w.toFloat(), rulerTop,
      intArrayOf(Color.TRANSPARENT, Color.BLACK, Color.BLACK, Color.TRANSPARENT),
      floatArrayOf(0f, fadeRatio, 1f - fadeRatio, 1f),
      Shader.TileMode.CLAMP,
    )
    gradientCacheWidth = w
    gradientCacheHeight = h
    gradientCacheTop = rulerTop
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val w = width
    val h = height
    if (w <= 0 || h <= 0) return

    val step = stepPx()
    val centerX = w / 2f
    val maxG = maxGroup()
    val rulerTop = if (showCounter) 28f * density else 0f

    // 1. Visual position with subtle detent curve only while finger is dragging.
    val rawPx = offsetPx
    val visualPx = if (mode == MODE_DRAGGING && step > 0f) {
      val rawGroup = rawPx / step
      val nearest = rawGroup.roundToInt()
      val frac = rawGroup - nearest
      val sign = if (frac < 0f) -1f else 1f
      (nearest + sign * ((min(1f, abs(frac) * 2f)).pow(1.32f) / 2f)) * step
    } else {
      rawPx
    }

    // 2. Centered live counter (portrait) drawn in the exact same VSYNC frame!
    if (showCounter) {
      val displayGroup = (rawPx / step).roundToInt().coerceIn(0, maxG)
      val leftText = labelForGroup(displayGroup)
      val rightText = " / $pageCount"
      counterLeftPaint.color = accentTextColor
      counterRightPaint.color = textColor
      val leftW = counterLeftPaint.measureText(leftText)
      val rightW = counterRightPaint.measureText(rightText)
      val startX = (w - (leftW + rightW)) / 2f
      val baselineY = 19f * density
      canvas.drawText(leftText, startX, baselineY, counterLeftPaint)
      canvas.drawText(rightText, startX + leftW, baselineY, counterRightPaint)
    }

    // 3. Dense ticks & labels inside alpha-masked layer so edges fade cleanly over any background.
    ensureGradients(w, h, rulerTop)
    val layerId = canvas.saveLayer(0f, rulerTop, w.toFloat(), h.toFloat(), null)

    val halfVisibleGroups = ceil((w / 2f) / step).toInt() + 4
    val centerGroupApprox = (visualPx / step).roundToInt()
    val startG = max(0, centerGroupApprox - halfVisibleGroups)
    val endG = min(maxG, centerGroupApprox + halfVisibleGroups)

    val tallColor = if (isDark) Color.argb(138, 255, 255, 255) else Color.argb(118, 29, 28, 34)
    val mediumColor = if (isDark) Color.argb(87, 255, 255, 255) else Color.argb(77, 29, 28, 34)
    val shortColor = if (isDark) Color.argb(51, 255, 255, 255) else Color.argb(46, 29, 28, 34)
    val labelAlpha = (0.72f * 255f).roundToInt()
    val labelColorWithAlpha = (textColor and 0x00FFFFFF) or (labelAlpha shl 24)
    labelPaint.color = labelColorWithAlpha

    val tickBottom = rulerTop + 28f * density
    val labelBaseline = rulerTop + 44f * density
    val labelStride = if (groupCount <= 25) 5 else 10
    val leftMargin = if (doublePage) 2 else 4
    val rightMargin = if (doublePage) 3 else 5

    for (g in startG..endG) {
      val x = centerX + g * step - visualPx
      val logical = logicalOf(g)
      val pageNum = logical + 1
      val isFirst = logical == 0
      val isLast = logical == maxG
      val isTall = isFirst || isLast || pageNum % 10 == 0
      val isMedium = !isTall && pageNum % 5 == 0

      val tickW = (if (isTall) 2f else if (isMedium) 1.5f else 1f) * density
      val tickH = (if (isTall) 20f else if (isMedium) 14f else 8f) * density
      tickPaint.color = if (isTall) tallColor else if (isMedium) mediumColor else shortColor
      val r = tickW / 2f
      tmpRect.set(x - r, tickBottom - tickH, x + r, tickBottom)
      canvas.drawRoundRect(tmpRect, r, r, tickPaint)

      val showLabel =
        groupCount <= 6 ||
          isFirst ||
          isLast ||
          (pageNum % labelStride == 0 && logical >= leftMargin && maxG - logical >= rightMargin)
      if (showLabel) {
        canvas.drawText(labelForGroup(g), x, labelBaseline, labelPaint)
      }
    }

    canvas.drawRect(0f, rulerTop, w.toFloat(), h.toFloat(), maskPaint)
    canvas.restoreToCount(layerId)

    // 4. Fixed center accent dot + needle.
    needlePaint.color = accentColor
    val dotR = 2f * density
    canvas.drawCircle(centerX, rulerTop + dotR, dotR, needlePaint)
    val barW = 2.5f * density
    val barR = barW / 2f
    tmpRect.set(centerX - barR, rulerTop + 5f * density, centerX + barR, rulerTop + 28f * density)
    canvas.drawRoundRect(tmpRect, barR, barR, needlePaint)
  }
}

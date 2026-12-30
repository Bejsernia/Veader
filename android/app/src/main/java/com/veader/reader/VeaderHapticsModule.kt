package com.veader.reader

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

internal object VeaderHapticsEngine {
  private const val SETTING_TTL_MS = 2000L

  @Volatile private var initialized = false
  @Volatile private var cachedVibrator: Vibrator? = null
  @Volatile private var tickEffect: VibrationEffect? = null
  @Volatile private var majorEffect: VibrationEffect? = null
  @Volatile private var touchAttrs: VibrationAttributes? = null

  @Volatile private var lastSettingCheckMs = 0L
  @Volatile private var cachedHapticsEnabled = true

  private fun isSystemHapticsEnabled(context: Context): Boolean {
    val now = SystemClock.elapsedRealtime()
    if (lastSettingCheckMs != 0L && now - lastSettingCheckMs < SETTING_TTL_MS) {
      return cachedHapticsEnabled
    }
    val enabled = try {
      Settings.System.getInt(
        context.contentResolver,
        Settings.System.HAPTIC_FEEDBACK_ENABLED,
        1,
      ) != 0
    } catch (_: Throwable) {
      true
    }
    cachedHapticsEnabled = enabled
    lastSettingCheckMs = now
    return enabled
  }

  private fun ensureInitialized(context: Context) {
    if (initialized) return
    synchronized(this) {
      if (initialized) return
      val appContext = context.applicationContext ?: context
      val vibrator = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val manager = appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
          manager?.defaultVibrator
        } else {
          @Suppress("DEPRECATION")
          appContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
      } catch (_: Throwable) {
        null
      }
      cachedVibrator = vibrator
      if (vibrator != null && vibrator.hasVibrator()) {
        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val lowTickSupported = vibrator.areAllPrimitivesSupported(
              VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
            )
            val tickSupported = vibrator.areAllPrimitivesSupported(
              VibrationEffect.Composition.PRIMITIVE_TICK,
            )
            tickEffect = when {
              lowTickSupported -> VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.16f)
                .compose()
              tickSupported -> VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.12f)
                .compose()
              else -> null
            }
            majorEffect = when {
              tickSupported -> VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.26f)
                .compose()
              lowTickSupported -> VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.32f)
                .compose()
              else -> null
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              touchAttrs = VibrationAttributes.Builder()
                .setUsage(VibrationAttributes.USAGE_TOUCH)
                .build()
            }
          } else if (Build.VERSION.SDK_INT == Build.VERSION_CODES.R) {
            if (vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)) {
              tickEffect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.12f)
                .compose()
              majorEffect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.26f)
                .compose()
            }
          }
        } catch (_: Throwable) {
          tickEffect = null
          majorEffect = null
        }
      }
      initialized = true
    }
  }

  fun trigger(context: Context, view: View?, isMajor: Boolean) {
    if (!isSystemHapticsEnabled(context)) return
    ensureInitialized(context)
    val vibrator = cachedVibrator
    val effect = if (isMajor) majorEffect else tickEffect
    if (vibrator != null && effect != null) {
      try {
        val attrs = touchAttrs
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && attrs != null) {
          vibrator.vibrate(effect, attrs)
        } else {
          vibrator.vibrate(effect)
        }
        return
      } catch (_: Throwable) {
        // Fall through to View.performHapticFeedback below.
      }
    }
    if (view == null) return
    val constant = when {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> {
        if (isMajor) HapticFeedbackConstants.SEGMENT_TICK
        else HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
      }
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1 -> {
        if (isMajor) HapticFeedbackConstants.CLOCK_TICK
        else HapticFeedbackConstants.TEXT_HANDLE_MOVE
      }
      else -> HapticFeedbackConstants.CLOCK_TICK
    }
    view.performHapticFeedback(constant)
  }
}

class VeaderHapticsModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  override fun getName() = "VeaderHaptics"

  @ReactMethod
  fun trigger(kind: String) {
    val isMajor = kind == "major"
    val view = currentActivity?.window?.decorView
    if (view != null) {
      view.post { VeaderHapticsEngine.trigger(reactContext, view, isMajor) }
    } else {
      VeaderHapticsEngine.trigger(reactContext, null, isMajor)
    }
  }
}

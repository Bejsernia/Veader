package com.veader.reader

import android.content.Context
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.view.HapticFeedbackConstants
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class VeaderHapticsModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  override fun getName() = "VeaderHaptics"

  private fun isSystemHapticsEnabled(): Boolean = try {
    Settings.System.getInt(
      reactContext.contentResolver,
      Settings.System.HAPTIC_FEEDBACK_ENABLED,
      1,
    ) != 0
  } catch (_: Throwable) {
    true
  }

  private fun getVibrator(): Vibrator? = try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val manager = reactContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
      manager?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      reactContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }
  } catch (_: Throwable) {
    null
  }

  @ReactMethod
  fun trigger(kind: String) {
    if (!isSystemHapticsEnabled()) return
    val isMajor = kind == "major"
    val vibrator = getVibrator()

    if (vibrator != null && vibrator.hasVibrator()) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val lowTickSupported = vibrator.areAllPrimitivesSupported(
            VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
          )
          val tickSupported = vibrator.areAllPrimitivesSupported(
            VibrationEffect.Composition.PRIMITIVE_TICK,
          )
          val primitive = if (isMajor) {
            when {
              tickSupported -> VibrationEffect.Composition.PRIMITIVE_TICK to 0.26f
              lowTickSupported -> VibrationEffect.Composition.PRIMITIVE_LOW_TICK to 0.32f
              else -> null
            }
          } else {
            when {
              lowTickSupported -> VibrationEffect.Composition.PRIMITIVE_LOW_TICK to 0.16f
              tickSupported -> VibrationEffect.Composition.PRIMITIVE_TICK to 0.12f
              else -> null
            }
          }
          if (primitive != null) {
            val effect = VibrationEffect.startComposition()
              .addPrimitive(primitive.first, primitive.second)
              .compose()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              val attrs = VibrationAttributes.Builder()
                .setUsage(VibrationAttributes.USAGE_TOUCH)
                .build()
              vibrator.vibrate(effect, attrs)
            } else {
              vibrator.vibrate(effect)
            }
            return
          }
        } else if (Build.VERSION.SDK_INT == Build.VERSION_CODES.R) {
          if (vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)) {
            val scale = if (isMajor) 0.26f else 0.12f
            val effect = VibrationEffect.startComposition()
              .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, scale)
              .compose()
            vibrator.vibrate(effect)
            return
          }
        }
      } catch (_: Throwable) {
        // Fall through to View.performHapticFeedback below.
      }
    }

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

    val activity = currentActivity ?: return
    activity.runOnUiThread {
      activity.window?.decorView?.performHapticFeedback(constant)
    }
  }
}

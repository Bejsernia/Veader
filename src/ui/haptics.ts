import { NativeModules, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

function triggerAndroid(kind: 'tick' | 'major'): boolean {
  if (Platform.OS !== 'android') return false;
  const trigger = NativeModules.VeaderHaptics?.trigger;
  if (typeof trigger !== 'function') return false;
  try {
    trigger(kind);
    return true;
  } catch {
    return false;
  }
}

export function selectionTick() {
  if (Platform.OS === 'web') return;
  if (triggerAndroid('tick')) return;
  void Haptics.selectionAsync().catch(() => undefined);
}

export function lightImpact() {
  if (Platform.OS === 'web') return;
  if (triggerAndroid('major')) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

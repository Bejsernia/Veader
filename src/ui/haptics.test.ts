import { NativeModules, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { lightImpact, selectionTick } from './haptics';

const originalOS = Platform.OS;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  delete (NativeModules as { VeaderHaptics?: unknown }).VeaderHaptics;
  jest.clearAllMocks();
});

it('dispatches crisp Android native ticks through VeaderHaptics when available', () => {
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  const trigger = jest.fn();
  (NativeModules as { VeaderHaptics?: unknown }).VeaderHaptics = { trigger };

  selectionTick();
  lightImpact();

  expect(trigger.mock.calls).toEqual([['tick'], ['major']]);
  expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
});

it('falls back to expo-haptics on Android when VeaderHaptics is missing or throws', () => {
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });

  selectionTick();
  lightImpact();
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

  (NativeModules as { VeaderHaptics?: unknown }).VeaderHaptics = {
    trigger: jest.fn(() => {
      throw new Error('unavailable');
    }),
  };
  selectionTick();
  lightImpact();
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);
});

it('uses expo-haptics on iOS and is a no-op on web', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  selectionTick();
  lightImpact();
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  selectionTick();
  lightImpact();
  expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
});

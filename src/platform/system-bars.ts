import { NativeModules, Platform } from 'react-native';

type SystemBarsNativeModule = {
  setModalNavigationBar: (tag: number, backgroundColor: string, lightIcons: boolean) => void;
  setNavigationBarAppearance: (backgroundColor: string, lightIcons: boolean) => void;
};

export function setNavigationBarAppearance(backgroundColor: string, lightIcons: boolean) {
  if (Platform.OS !== 'android') return;
  const native = NativeModules.SystemBars as SystemBarsNativeModule | undefined;
  native?.setNavigationBarAppearance(backgroundColor, lightIcons);
}

export function setModalNavigationBar(tag: number | null, backgroundColor: string, dark: boolean) {
  if (Platform.OS !== 'android' || tag == null) return;
  const native = NativeModules.SystemBars as SystemBarsNativeModule | undefined;
  native?.setModalNavigationBar?.(tag, backgroundColor, !dark);
}

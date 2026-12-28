import React, { useEffect, useRef, useState } from 'react';
import {
  DimensionValue,
  findNodeHandle,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StatusBar,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { setModalNavigationBar } from '../../platform/system-bars';
import { IconButton } from './icon-button';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { motionEasing, sheetExitEasing } from '../motion';
import { useTheme } from '../theme';

export type MenuAnchor = { x: number; y: number; width: number; height: number };
export function useMenuAnchor() {
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuAnchor>();
  const show = () => {
    const node = ref.current;
    if (!node?.measureInWindow) {
      setAnchor({ x: 0, y: 0, width: 0, height: 0 });
      return;
    }
    node.measureInWindow((x, y, width, height) =>
      setAnchor({
        x,
        y: y + (Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0),
        width,
        height,
      }),
    );
  };
  return { ref, anchor, show, close: () => setAnchor(undefined) };
}

export function menuLayout(
  anchor: MenuAnchor,
  windowWidth: number,
  windowHeight: number,
  top: number,
  bottom: number,
  fontScale: number,
  sideInset = 16,
): { width: number; left: number; up: boolean; maxHeight: number; top?: number; bottom?: number } {
  const width = Math.min(
    windowWidth - 2 * sideInset,
    Math.round(224 * Math.max(1, Math.min(fontScale, 1.5))),
  );
  const left = Math.max(
    sideInset,
    Math.min(windowWidth - width - sideInset, anchor.x + anchor.width - width),
  );
  const below = windowHeight - bottom - anchor.y - anchor.height - 20;
  const above = anchor.y - top - 20;
  const up = below < 224 * fontScale && above > below;
  return {
    width,
    left,
    up,
    maxHeight: Math.max(0, up ? above : below),
    ...(up ? { bottom: windowHeight - anchor.y + 6 } : { top: anchor.y + anchor.height + 6 }),
  };
}

export function PanelHeader({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, minHeight: 48 }}>
      <Text
        numberOfLines={2}
        accessibilityRole="header"
        style={[tokens.typography.sectionTitle, { flex: 1, color: tokens.colors.text }]}
      >
        {title}
      </Text>
      <View
        style={{ width: 48, height: 48, marginRight: -4, alignItems: 'center', justifyContent: 'center' }}
      >
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: tokens.colors.elevated,
          }}
        />
        {trailing}
      </View>
    </View>
  );
}

export function MenuHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { tokens } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 12, marginBottom: 2 }}>
      <Text
        accessibilityRole="header"
        numberOfLines={2}
        style={[tokens.typography.supporting, { flex: 1, color: tokens.colors.mutedText }]}
      >
        {title}
      </Text>
      <IconButton
        name="close"
        label={'关闭' + title}
        onPress={onClose}
        color={tokens.colors.mutedText}
        size={17}
      />
    </View>
  );
}
type Props = {
  anchor?: MenuAnchor;
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  maxHeight?: DimensionValue;
};
// The modal itself never slides. Position the menu in window coordinates, and
// leave scrolling and keyboard avoidance to the centered form variant.
export function FloatingPanel({ visible, onClose, children, style, maxHeight = '92%', anchor }: Props) {
  const { tokens, reducedMotion, isDark } = useTheme();
  const modal = useRef<Modal>(null);
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const lastAnchor = useRef(anchor);
  if (visible) lastAnchor.current = anchor;
  const origin = lastAnchor.current;
  // measureInWindow excludes Android status insets, but translucent modals include them.
  const placement = origin
    ? menuLayout(
        origin,
        width,
        height + (Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0),
        insets.top,
        insets.bottom,
        fontScale,
        Math.max(16, insets.left, insets.right),
      )
    : undefined;
  const compact = !!placement;
  const wide = width > height && height < 520;
  const duration = compact ? tokens.motion.fast : tokens.motion.navigation;
  const [present, setPresent] = useState(visible);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const shown = useRef(false);
  const transition = useRef(0);
  const progress = useSharedValue(0);

  const finishClose = (version: number) => {
    // A completed exit must not dismiss a newly reopened sheet.
    if (version !== transition.current || visibleRef.current) return;
    shown.current = false;
    setPresent(false);
  };
  useEffect(() => {
    const version = ++transition.current;
    cancelAnimation(progress);

    if (visible) {
      setPresent(true);

      if (reducedMotion) progress.value = 1;
      else if (shown.current) progress.value = withTiming(1, { duration, easing: motionEasing });
      // The initial entrance starts at onShow, after the native window is ready.
    } else if (reducedMotion || !shown.current) {
      progress.value = 0;
      finishClose(version);
    } else {
      progress.value = withTiming(
        0,
        { duration: tokens.motion.release, easing: sheetExitEasing },
        (finished) => {
          if (finished) runOnJS(finishClose)(version);
        },
      );
    }
  }, [visible, reducedMotion, progress, duration]);
  useEffect(
    () => () => {
      ++transition.current;
      cancelAnimation(progress);
    },
    [progress],
  );
  const syncBars = () => {
    if (Platform.OS === 'android')
      setModalNavigationBar(findNodeHandle(modal.current), tokens.colors.background, isDark);
  };
  useEffect(() => {
    if (visible && shown.current) syncBars();
  }, [visible, isDark, tokens.colors.background]);
  const shift = placement ? (placement.up ? 8 : -8) : 12;
  const panelStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: shift * (1 - progress.value) },
      { translateX: compact ? 6 * (1 - progress.value) : 0 },
      { scale: 1 - (compact ? 0.045 : 0.025) * (1 - progress.value) },
    ],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value * (compact ? 0.38 : 0.78) }));
  if (!present) return null;
  return (
    <Modal
      ref={modal}
      visible={present}
      transparent
      animationType="none"
      onRequestClose={onClose}
      onShow={() => {
        shown.current = true;
        syncBars();
        if (visibleRef.current)
          progress.value = reducedMotion ? 1 : withTiming(1, { duration, easing: motionEasing });
      }}
      statusBarTranslucent
    >
      <View style={{ flex: 1 }}>
        <Animated.View
          testID="panel-scrim"
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: tokens.colors.scrim }, scrimStyle]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭面板"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <KeyboardAvoidingView
          pointerEvents="box-none"
          enabled={!compact}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{
            flex: 1,
            justifyContent: 'center',
            paddingTop: compact ? 0 : insets.top + 12,
            paddingBottom: compact ? 0 : insets.bottom + 12,
            paddingHorizontal: compact ? 0 : Math.max(16, insets.left, insets.right),
          }}
        >
          <Animated.View
            testID="floating-panel"
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
            style={[
              {
                backgroundColor: tokens.colors.surface,
                borderRadius: compact ? 18 : 26,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: tokens.colors.divider,
                elevation: compact ? 7 : 12,
                shadowColor: '#151122',
                shadowOpacity: 0.16,
                shadowRadius: 22,
                shadowOffset: { width: 0, height: 8 },
              },
              placement
                ? {
                    position: 'absolute',
                    left: placement.left,
                    width: placement.width,
                    maxHeight: placement.maxHeight,
                    top: placement.top,
                    bottom: placement.bottom,
                    padding: 8,
                    paddingTop: 2,
                  }
                : {
                    width: '100%',
                    maxWidth: wide ? 640 : 520,
                    alignSelf: 'center',
                    minHeight: 0,
                    maxHeight: wide ? '100%' : maxHeight,
                    paddingHorizontal: width < 360 ? 16 : 20,
                    paddingTop: 12,
                    paddingBottom: 18,
                  },
              panelStyle,
              style,
            ]}
          >
            {children}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

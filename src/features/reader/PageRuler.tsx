import React from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { spreadLayout } from '../../reader/spread-layout';
import { selectionTick } from '../../ui/haptics';
import { useTheme } from '../../ui/theme';

type Props = {
  layout: ReturnType<typeof spreadLayout>;
  page: number;
  count: number;
  double: boolean;
  color: string;
  dragging: React.MutableRefObject<boolean>;
  preview: (page?: number) => void;
  seek: (page: number) => void;
};

export function PageRuler({ layout, page, count, double, color, dragging, preview, seek }: Props) {
  const { tokens } = useTheme();
  const step = double ? 86 : 52;
  const origin = layout.toGroup(page);
  const [windowCenter, setWindowCenter] = React.useState(origin);
  const dragGroup = useSharedValue(origin);
  const activeDrag = useSharedValue(false);
  const lastX = useSharedValue(0);
  const lastTick = useSharedValue(origin);
  const finishedRef = React.useRef(false);

  React.useEffect(() => {
    if (!dragging.current) {
      dragGroup.value = origin;
      lastTick.value = origin;
      setWindowCenter(origin);
    }
  }, [origin, dragGroup, lastTick, dragging]);

  React.useEffect(() => () => { dragging.current = false; }, [dragging]);

  const setDragging = React.useCallback((value: boolean) => {
    dragging.current = value;
    if (value) finishedRef.current = false;
  }, [dragging]);

  const onTick = React.useCallback((rounded: number) => {
    setWindowCenter(rounded);
    preview(layout.firstPage(rounded));
    selectionTick();
  }, [layout, preview]);

  const finish = React.useCallback((commit: boolean, targetGroup: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    dragging.current = false;
    setWindowCenter(origin);
    preview();
    if (commit && targetGroup !== origin) seek(layout.firstPage(targetGroup));
  }, [dragging, layout, origin, preview, seek]);

  const pan = Gesture.Pan()
    .enabled(layout.groupCount > 1)
    .maxPointers(1)
    .onStart((event) => {
      'worklet';
      activeDrag.value = true;
      dragGroup.value = origin;
      lastX.value = event.translationX;
      lastTick.value = origin;
      runOnJS(setDragging)(true);
    })
    .onUpdate((event) => {
      'worklet';
      if (!activeDrag.value) return;
      const dx = lastX.value - event.translationX;
      const speed = Math.abs(event.velocityX) / 1000;
      const gain = Math.min(10, Math.max(1, speed * 3 - 1));
      const next = Math.min(layout.groupCount - 1, Math.max(0, dragGroup.value + (dx * gain) / step));
      lastX.value = event.translationX;
      dragGroup.value = next;
      const rounded = Math.round(next);
      if (rounded !== lastTick.value) {
        lastTick.value = rounded;
        runOnJS(onTick)(rounded);
      }
    })
    .onEnd((_event, success) => {
      'worklet';
      if (!activeDrag.value) return;
      activeDrag.value = false;
      const target = Math.round(dragGroup.value);
      dragGroup.value = origin;
      lastTick.value = origin;
      runOnJS(finish)(success, target);
    })
    .onFinalize((_event, success) => {
      'worklet';
      if (!activeDrag.value) return;
      activeDrag.value = false;
      dragGroup.value = origin;
      lastTick.value = origin;
      if (!success) runOnJS(finish)(false, origin);
    });

  const stripStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (windowCenter - dragGroup.value) * step }],
  }));

  const currentNow = layout.firstPage(windowCenter) + 1;
  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="阅读进度"
        accessibilityValue={{ min: 1, max: count, now: currentNow }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const sign = layout.firstPage(0) === 0 ? 1 : -1;
          const group = origin + (nativeEvent.actionName === 'increment' ? sign : -sign);
          if (group >= 0 && group < layout.groupCount) seek(layout.firstPage(group));
        }}
        style={{ height: 48, overflow: 'hidden', justifyContent: 'center' }}
      >
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, height: 48, justifyContent: 'center' }, stripStyle]}>
          {Array.from({ length: 15 }, (_, i) => windowCenter + i - 7).map((group) => {
            if (group < 0 || group >= layout.groupCount) return null;
            const first = layout.firstPage(group) + 1;
            return (
              <Text
                key={group}
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.3}
                style={{
                  position: 'absolute',
                  left: '50%',
                  width: step,
                  textAlign: 'center',
                  transform: [{ translateX: (group - windowCenter - 0.5) * step }],
                  fontVariant: ['tabular-nums'],
                  fontWeight: '600',
                  fontSize: 14,
                  color: group === windowCenter ? tokens.colors.accentText : color,
                }}
              >
                {layout.pages(group).length === 1 ? first : first + '–' + (first + 1)}
              </Text>
            );
          })}
        </Animated.View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            alignSelf: 'center',
            bottom: 1,
            height: 7,
            width: 3,
            borderRadius: 2,
            backgroundColor: tokens.colors.accent,
          }}
        />
      </View>
    </GestureDetector>
  );
}

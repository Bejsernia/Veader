import { Image } from 'expo-image';
import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { SmoothGradient } from '../../ui/components/smooth-gradient';
import { useTheme } from '../../ui/theme';
import { OutlinedSpineText, spineWidthFor } from './SpineShelfComponents';

const BOOK_W = 196;
const BOOK_H = 280;

function PaperEdgeTexture({ width, height }: { width: number; height: number }) {
  const { isDark } = useTheme();
  const base = isDark ? '#CFC7B8' : '#EDE6D8';
  const stripe = isDark ? 'rgba(60,50,38,0.22)' : 'rgba(130,115,96,0.22)';
  const count = Math.max(6, Math.floor(width / 3));
  return (
    <View style={{ width, height, backgroundColor: base, flexDirection: 'row', overflow: 'hidden' }}>
      {Array.from({ length: count }, (_, idx) => (
        <View
          key={idx}
          style={{
            flex: 1,
            borderRightWidth: StyleSheet.hairlineWidth,
            borderRightColor: idx % 2 === 0 ? stripe : 'rgba(255,255,255,0.18)',
          }}
        />
      ))}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <SmoothGradient
          orientation="horizontal"
          colors={['rgba(0,0,0,0.22)', 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.20)']}
          style={StyleSheet.absoluteFill}
        />
      </View>
    </View>
  );
}

export function Book3DStage({
  title,
  author,
  chapterNumber,
  frontUri,
  spineUri,
  backUri,
  pageCount,
  binding = 'rtl',
  rotY,
  rotX,
}: {
  title: string;
  author?: string;
  chapterNumber: number;
  frontUri?: string | null;
  spineUri?: string | null;
  backUri?: string | null;
  pageCount?: number;
  binding?: 'rtl' | 'ltr';
  rotY: ReturnType<typeof useSharedValue<number>>;
  rotX: ReturnType<typeof useSharedValue<number>>;
}) {
  const { tokens, isDark } = useTheme();
  const bookD = Math.max(20, Math.min(38, Math.round(spineWidthFor(pageCount, false) * 1.35)));
  const startY = useSharedValue(-22);
  const startX = useSharedValue(6);
  const isRtl = binding === 'rtl';

  const pan = Gesture.Pan()
    .onStart(() => {
      startY.value = rotY.value;
      startX.value = rotX.value;
    })
    .onUpdate((event) => {
      rotY.value = startY.value + event.translationX * 0.65;
      rotX.value = Math.max(-22, Math.min(22, startX.value - event.translationY * 0.22));
    });

  // True RN-native 3D cuboid projection (no translateZ, works on every Android build).
  const projectFace = (faceAngleDeg: number, radius: number) => {
    'worklet';
    const a = ((rotY.value + faceAngleDeg) * Math.PI) / 180;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const visible = cosA > 0.005;
    const p = 950;
    const z = radius * cosA;
    const persp = p / Math.max(200, p - z);
    return {
      opacity: visible ? 1 : 0,
      zIndex: visible ? 10 + Math.round(cosA * 100) : 0,
      transform: [
        { translateX: radius * sinA * persp },
        { scaleX: Math.max(0.001, cosA) * persp },
        { scaleY: persp },
      ],
    };
  };

  const frontStyle = useAnimatedStyle(() => projectFace(0, bookD / 2));
  const backStyle = useAnimatedStyle(() => projectFace(180, bookD / 2));
  const spineAngle = isRtl ? 90 : -90;
  const edgeAngle = isRtl ? -90 : 90;
  const spineStyle = useAnimatedStyle(() => projectFace(spineAngle, BOOK_W / 2));
  const foreEdgeStyle = useAnimatedStyle(() => projectFace(edgeAngle, BOOK_W / 2));

  const stageTiltStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 950 }, { rotateX: `${rotX.value}deg` }],
  }));

  const shadowStyle = useAnimatedStyle(() => {
    const radY = (rotY.value * Math.PI) / 180;
    const projectedWidth = Math.abs(Math.cos(radY)) * BOOK_W + Math.abs(Math.sin(radY)) * bookD;
    return {
      width: Math.max(44, projectedWidth * 0.96),
      opacity: 0.42,
    };
  });

  const numLabel = String(chapterNumber).padStart(2, '0');
  const verticalChars = title.replace(/\s+/g, '').slice(0, 10).split('');

  return (
    <GestureDetector gesture={pan}>
      <View
        testID="book-3d-stage"
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View style={[{ width: BOOK_W, height: BOOK_H, alignItems: 'center', justifyContent: 'center' }, stageTiltStyle]}>
          {/* Front Cover */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: BOOK_W,
                height: BOOK_H,
                borderRadius: 2,
                overflow: 'hidden',
                backgroundColor: tokens.colors.elevated,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: 'rgba(255,255,255,0.16)',
              },
              frontStyle,
            ]}
          >
            {frontUri ? (
              <Image source={frontUri} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
            ) : (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: tokens.colors.text, textAlign: 'center' }}>{title}</Text>
              </View>
            )}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SmoothGradient
                orientation="horizontal"
                colors={['rgba(255,255,255,0.09)', 'rgba(255,255,255,0)', 'rgba(0,0,0,0.16)']}
                style={StyleSheet.absoluteFill}
              />
            </View>
          </Animated.View>

          {/* Back Cover */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: BOOK_W,
                height: BOOK_H,
                borderRadius: 2,
                overflow: 'hidden',
                backgroundColor: isDark ? '#1B1B22' : '#ECE6DC',
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: 'rgba(255,255,255,0.14)',
              },
              backStyle,
            ]}
          >
            {backUri ? (
              <Image source={backUri} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
            ) : (
              <View style={{ flex: 1, padding: 20, justifyContent: 'space-between' }}>
                <View style={{ gap: 6 }}>
                  <Text numberOfLines={3} style={{ fontSize: 15, fontWeight: '700', color: tokens.colors.text }}>
                    {title}
                  </Text>
                  {!!author && (
                    <Text numberOfLines={1} style={{ fontSize: 12, color: tokens.colors.mutedText }}>
                      {author}
                    </Text>
                  )}
                </View>
                <View style={{ alignSelf: 'flex-end', gap: 3, alignItems: 'flex-end' }}>
                  <View style={{ width: 64, height: 22, flexDirection: 'row', gap: 1.5, alignItems: 'stretch', opacity: 0.45 }}>
                    {[2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 1].map((w, i) => (
                      <View key={i} style={{ width: w, backgroundColor: tokens.colors.text }} />
                    ))}
                  </View>
                  <Text style={{ fontSize: 9, color: tokens.colors.mutedText, fontVariant: ['tabular-nums'] }}>
                    {`VOL. ${numLabel}`}
                  </Text>
                </View>
              </View>
            )}
          </Animated.View>

          {/* Spine */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: bookD,
                height: BOOK_H,
                borderRadius: 1,
                overflow: 'hidden',
                backgroundColor: tokens.colors.elevated,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: 'rgba(255,255,255,0.14)',
              },
              spineStyle,
            ]}
          >
            {spineUri ? (
              <Image source={spineUri} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
            ) : (
              <View style={{ flex: 1, position: 'relative' }}>
                {frontUri && (
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
                    <Image
                      source={frontUri}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      style={{ position: 'absolute', top: 0, right: 0, width: BOOK_W, height: BOOK_H }}
                    />
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.16)' }]} />
                  </View>
                )}
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 }}>
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    {verticalChars.map((ch, idx) => (
                      <OutlinedSpineText key={idx} text={ch} fontSize={11} lineHeight={14} strokeWidth={0.9} />
                    ))}
                  </View>
                  <OutlinedSpineText text={numLabel} fontSize={10} lineHeight={12} weight="800" strokeWidth={0.85} />
                </View>
              </View>
            )}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SmoothGradient
                orientation="horizontal"
                colors={['rgba(0,0,0,0.34)', 'rgba(255,255,255,0.18)', 'rgba(0,0,0,0.30)']}
                style={StyleSheet.absoluteFill}
              />
            </View>
          </Animated.View>

          {/* Paper Fore-Edge */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: bookD,
                height: BOOK_H - 4,
                borderRadius: 1,
                overflow: 'hidden',
              },
              foreEdgeStyle,
            ]}
          >
            <PaperEdgeTexture width={bookD} height={BOOK_H - 4} />
          </Animated.View>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[
            {
              height: 16,
              marginTop: 22,
              borderRadius: 99,
              backgroundColor: '#000000',
            },
            shadowStyle,
          ]}
        />
      </View>
    </GestureDetector>
  );
}

export function Book3DModal({
  visible,
  title,
  author,
  chapterNumber,
  frontUri,
  spineUri,
  backUri,
  pageCount,
  binding = 'rtl',
  onClose,
}: {
  visible: boolean;
  title: string;
  author?: string;
  chapterNumber: number;
  frontUri?: string | null;
  spineUri?: string | null;
  backUri?: string | null;
  pageCount?: number;
  binding?: 'rtl' | 'ltr';
  onClose: () => void;
}) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const rotY = useSharedValue(-22);
  const rotX = useSharedValue(6);

  if (!visible) return null;

  const rotateTo = (targetY: number, targetX = 4) => {
    rotY.value = withTiming(targetY, { duration: 360, easing: Easing.out(Easing.cubic) });
    rotX.value = withTiming(targetX, { duration: 360, easing: Easing.out(Easing.cubic) });
  };

  const presets = [
    { label: '封面', y: -18 },
    { label: '书脊', y: binding === 'rtl' ? -90 : 90 },
    { label: '封底', y: 162 },
    { label: '书口', y: binding === 'rtl' ? 90 : -90 },
  ];

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: tokens.colors.background,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 20,
          paddingHorizontal: 16,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton name="close" label="关闭 3D 预览" onPress={onClose} />
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
            <Text numberOfLines={1} style={[tokens.typography.label, { color: tokens.colors.text }]}>
              {title}
            </Text>
            <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
              左右拖动 360° 旋转查看
            </Text>
          </View>
          <View style={{ width: 44 }} />
        </View>

        <Book3DStage
          title={title}
          author={author}
          chapterNumber={chapterNumber}
          frontUri={frontUri}
          spineUri={spineUri}
          backUri={backUri}
          pageCount={pageCount}
          binding={binding}
          rotY={rotY}
          rotX={rotX}
        />

        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
          {presets.map((preset) => (
            <PressableScale
              key={preset.label}
              accessibilityRole="button"
              accessibilityLabel={`切换视角：${preset.label}`}
              onPress={() => rotateTo(preset.y)}
              style={{
                minWidth: 62,
                height: 36,
                paddingHorizontal: 14,
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tokens.colors.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: tokens.colors.divider,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '600', color: tokens.colors.text }}>{preset.label}</Text>
            </PressableScale>
          ))}
        </View>
      </View>
    </Modal>
  );
}

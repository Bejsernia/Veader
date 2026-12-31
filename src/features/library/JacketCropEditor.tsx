import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../ui/components/button';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { useTheme } from '../../ui/theme';

export type JacketEditorResult = {
  sourceUri: string;
  binding: 'rtl' | 'ltr';
  rotation: 0 | 90 | 180 | 270;
  spineLeft: number;
  spineRight: number;
};

export function JacketCropEditor({
  visible,
  sourceUri,
  chapterTitle,
  defaultBinding = 'rtl',
  onCancel,
  onApply,
}: {
  visible: boolean;
  sourceUri?: string;
  chapterTitle: string;
  defaultBinding?: 'rtl' | 'ltr';
  onCancel: () => void;
  onApply: (result: JacketEditorResult) => Promise<void> | void;
}) {
  const { tokens, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [binding, setBinding] = useState<'rtl' | 'ltr'>(defaultBinding);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [spineLeft, setSpineLeft] = useState(0.455);
  const [spineRight, setSpineRight] = useState(0.545);
  const [saving, setSaving] = useState(false);

  const stageWidth = Math.max(260, width - 32);
  const stageHeight = Math.round(stageWidth * 0.62);

  const leftStart = useSharedValue(0.455);
  const rightStart = useSharedValue(0.545);

  const leftPan = useMemo(
    () =>
      Gesture.Pan()
        .onStart(() => {
          leftStart.value = spineLeft;
        })
        .onUpdate((event) => {
          const next = Math.max(0.15, Math.min(spineRight - 0.03, leftStart.value + event.translationX / stageWidth));
          runOnJS(setSpineLeft)(Number(next.toFixed(4)));
        }),
    [leftStart, spineLeft, spineRight, stageWidth],
  );

  const rightPan = useMemo(
    () =>
      Gesture.Pan()
        .onStart(() => {
          rightStart.value = spineRight;
        })
        .onUpdate((event) => {
          const next = Math.max(spineLeft + 0.03, Math.min(0.85, rightStart.value + event.translationX / stageWidth));
          runOnJS(setSpineRight)(Number(next.toFixed(4)));
        }),
    [rightStart, spineLeft, spineRight, stageWidth],
  );

  if (!visible || !sourceUri) return null;

  const setPresetSpineWidth = (ratio: number) => {
    const center = Math.max(0.2 + ratio / 2, Math.min(0.8 - ratio / 2, (spineLeft + spineRight) / 2));
    setSpineLeft(Number((center - ratio / 2).toFixed(4)));
    setSpineRight(Number((center + ratio / 2).toFixed(4)));
  };

  const centerSymmetrically = () => {
    const w = Math.max(0.03, Math.min(0.26, spineRight - spineLeft));
    setSpineLeft(Number((0.5 - w / 2).toFixed(4)));
    setSpineRight(Number((0.5 + w / 2).toFixed(4)));
  };

  const rotate90 = () => setRotation((prev) => (((prev + 90) % 360) as 0 | 90 | 180 | 270));

  const leftLabel = binding === 'rtl' ? '封面' : '封底';
  const rightLabel = binding === 'rtl' ? '封底' : '封面';
  const leftPct = Math.round(spineLeft * 100);
  const spinePct = Math.round((spineRight - spineLeft) * 100);
  const rightPct = Math.max(0, 100 - leftPct - spinePct);

  const handleApply = async () => {
    setSaving(true);
    try {
      await onApply({ sourceUri, binding, rotation, spineLeft, spineRight });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <View
        style={{
          flex: 1,
          backgroundColor: tokens.colors.background,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 16,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton name="close" label="取消书衣裁切" onPress={onCancel} />
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
            <Text style={[tokens.typography.label, { color: tokens.colors.text }]}>展开书衣裁切</Text>
            <Text numberOfLines={1} style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
              {chapterTitle}
            </Text>
          </View>
          <View style={{ width: 44 }} />
        </View>

        <View
          testID="jacket-crop-stage"
          style={{
            width: stageWidth,
            height: stageHeight,
            borderRadius: 10,
            overflow: 'hidden',
            alignSelf: 'center',
            backgroundColor: isDark ? '#141419' : '#E7E2D8',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: tokens.colors.divider,
            position: 'relative',
          }}
        >
          <Image
            source={sourceUri}
            contentFit="contain"
            style={[
              StyleSheet.absoluteFill,
              rotation ? { transform: [{ rotate: `${rotation}deg` }] } : undefined,
            ]}
          />

          {/* Panel labels */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
            <View
              style={{
                width: `${spineLeft * 100}%`,
                backgroundColor: 'rgba(0,0,0,0.22)',
                alignItems: 'center',
                justifyContent: 'flex-start',
                paddingTop: 10,
              }}
            >
              <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: 'rgba(12,12,16,0.72)' }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: '#FFFFFF' }}>{leftLabel}</Text>
              </View>
            </View>
            <View
              style={{
                width: `${(spineRight - spineLeft) * 100}%`,
                backgroundColor: 'rgba(255,172,98,0.16)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 99, backgroundColor: tokens.colors.accent }}>
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#121216' }}>书脊</Text>
              </View>
            </View>
            <View
              style={{
                flex: 1,
                backgroundColor: 'rgba(0,0,0,0.22)',
                alignItems: 'center',
                justifyContent: 'flex-start',
                paddingTop: 10,
              }}
            >
              <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: 'rgba(12,12,16,0.72)' }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: '#FFFFFF' }}>{rightLabel}</Text>
              </View>
            </View>
          </View>

          {/* Draggable left spine crease */}
          <GestureDetector gesture={leftPan}>
            <View
              accessibilityLabel="拖动左书脊折线"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: spineLeft * stageWidth - 16,
                width: 32,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View style={{ width: 2, height: '100%', backgroundColor: tokens.colors.accent }} />
              <View
                style={{
                  position: 'absolute',
                  width: 18,
                  height: 36,
                  borderRadius: 9,
                  backgroundColor: tokens.colors.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="code-outline" size={11} color="#121216" />
              </View>
            </View>
          </GestureDetector>

          {/* Draggable right spine crease */}
          <GestureDetector gesture={rightPan}>
            <View
              accessibilityLabel="拖动右书脊折线"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: spineRight * stageWidth - 16,
                width: 32,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View style={{ width: 2, height: '100%', backgroundColor: tokens.colors.accent }} />
              <View
                style={{
                  position: 'absolute',
                  width: 18,
                  height: 36,
                  borderRadius: 9,
                  backgroundColor: tokens.colors.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="code-outline" size={11} color="#121216" />
              </View>
            </View>
          </GestureDetector>
        </View>

        <Text
          testID="jacket-proportion-summary"
          style={[tokens.typography.caption, { color: tokens.colors.mutedText, textAlign: 'center' }]}
        >
          {`左面板(${leftLabel}) ${leftPct}% · 书脊 ${spinePct}% · 右面板(${rightLabel}) ${rightPct}%`}
        </Text>

        {/* Binding direction toggle */}
        <View style={{ gap: 8 }}>
          <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>装订方向</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(
              [
                { key: 'rtl' as const, label: '右翻日漫 (封 | 脊 | 底)' },
                { key: 'ltr' as const, label: '左翻书 (底 | 脊 | 封)' },
              ]
            ).map((opt) => {
              const active = binding === opt.key;
              return (
                <PressableScale
                  key={opt.key}
                  accessibilityRole="radio"
                  accessibilityLabel={opt.label}
                  accessibilityState={{ checked: active }}
                  onPress={() => setBinding(opt.key)}
                  style={{
                    flex: 1,
                    minHeight: 40,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? tokens.colors.primary : tokens.colors.surface,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: active ? 'transparent' : tokens.colors.divider,
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: active ? '600' : '500', color: active ? tokens.colors.onPrimary : tokens.colors.text }}>
                    {opt.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>

        {/* Spine width presets + tools */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {(
            [
              { label: '窄脊 6%', value: 0.06 },
              { label: '标准 9%', value: 0.09 },
              { label: '厚脊 14%', value: 0.14 },
            ]
          ).map((preset) => (
            <PressableScale
              key={preset.label}
              accessibilityRole="button"
              accessibilityLabel={preset.label}
              onPress={() => setPresetSpineWidth(preset.value)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: tokens.colors.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: tokens.colors.divider,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '500', color: tokens.colors.text }}>{preset.label}</Text>
            </PressableScale>
          ))}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="旋转 90°"
            onPress={rotate90}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: tokens.colors.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: tokens.colors.divider,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Ionicons name="refresh-outline" size={14} color={tokens.colors.text} />
            <Text style={{ fontSize: 12, fontWeight: '500', color: tokens.colors.text }}>旋转 90°</Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="居中对称"
            onPress={centerSymmetrically}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: tokens.colors.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: tokens.colors.divider,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '500', color: tokens.colors.text }}>居中对称</Text>
          </PressableScale>
        </View>

        <View style={{ flex: 1 }} />

        <Button
          label={saving ? '正在裁切保存…' : '裁切并应用到本卷'}
          icon={saving ? undefined : 'cut-outline'}
          disabled={saving}
          onPress={() => void handleApply()}
        />
        {saving && <ActivityIndicator color={tokens.colors.accent} />}
      </View>
    </Modal>
  );
}

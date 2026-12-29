import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';
import { PressableScale } from './pressable-scale';
import { ProgressBar } from './progress-bar';

type Props = {
  rowHeight?: number;
  number: string | number;
  title: string;
  meta?: string;
  progress?: number;
  current?: boolean;
  onPress?: () => void;
};

export function ChapterRow({ rowHeight, number, title, meta, progress, current = false, onPress }: Props) {
  const { tokens } = useTheme();
  const accent = current ? tokens.colors.accentText : tokens.colors.mutedText;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={'打开第 ' + number + ' 章：' + title}
      accessibilityState={{ selected: current }}
      onPress={onPress}
      disabled={!onPress}
      style={{
        backgroundColor: current ? tokens.colors.selectedContainer : undefined,
        borderRadius: tokens.radius.md,
        minHeight: 68,
        height: rowHeight,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.spacing.md,
        paddingVertical: tokens.spacing.sm,
      }}
    >
      <View
        style={{
          minWidth: 40,
          paddingHorizontal: 4,
          minHeight: 40,
          borderRadius: tokens.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: current ? tokens.colors.accentSurface : 'transparent',
        }}
      >
        <Text
          style={{
            color: current ? tokens.colors.accentText : tokens.colors.mutedText,
            ...tokens.typography.caption,
            fontWeight: '600',
          }}
        >
          {String(number).padStart(2, '0')}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={2}
          ellipsizeMode="tail"
          style={{
            color: current ? tokens.colors.accentText : tokens.colors.text,
            ...tokens.typography.label,
            fontWeight: current ? '700' : '600',
          }}
        >
          {title}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={{ color: accent, ...tokens.typography.caption, marginTop: 2 }}>
            {meta}
          </Text>
        ) : null}
      </View>
      {progress !== undefined ? (
        <View style={{ width: 54, gap: 4 }}>
          <Text style={{ color: tokens.colors.mutedText, ...tokens.typography.caption, textAlign: 'right' }}>
            {Math.round(progress * 100)}%
          </Text>
          <ProgressBar
            value={progress}
            color={current ? tokens.colors.accent : tokens.colors.mutedText}
            height={4}
          />
        </View>
      ) : null}
    </PressableScale>
  );
}

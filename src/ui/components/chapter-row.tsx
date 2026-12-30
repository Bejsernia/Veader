import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../theme';
import { PressableScale } from './pressable-scale';
import { withAlpha } from './smooth-gradient';

type Props = {
  rowHeight?: number;
  number: string | number;
  title: string;
  meta?: string;
  progress?: number;
  current?: boolean;
  divider?: boolean;
  inset?: number;
  trailing?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
};

export function ChapterRow({
  rowHeight,
  number,
  title,
  meta,
  progress,
  current = false,
  divider = false,
  inset = 16,
  trailing,
  onPress,
  onLongPress,
}: Props) {
  const { tokens, isDark } = useTheme();
  const completed = progress !== undefined && progress >= 1;
  const reading = progress !== undefined && progress > 0 && !completed;
  const showProgress = completed || reading || current;

  return (
    <View
      style={{
        position: 'relative',
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 54,
        height: rowHeight,
        paddingLeft: inset,
        paddingRight: trailing ? 6 : inset,
        backgroundColor: current
          ? withAlpha(tokens.colors.accent, isDark ? 0.09 : 0.06)
          : 'transparent',
      }}
    >
      {current && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            top: 12,
            bottom: 12,
            width: 2.5,
            borderRadius: 2,
            backgroundColor: tokens.colors.accent,
          }}
        />
      )}
      <PressableScale
        scale={0.988}
        accessibilityRole="button"
        accessibilityLabel={'打开第 ' + number + ' 章：' + title}
        accessibilityState={{ selected: current }}
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={!onPress}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 11,
          minHeight: rowHeight ?? 54,
        }}
      >
        <Text
          style={{
            width: 26,
            textAlign: 'center',
            color: current ? tokens.colors.accentText : tokens.colors.mutedText,
            fontSize: 13,
            lineHeight: 18,
            fontWeight: current ? '600' : '400',
            fontVariant: ['tabular-nums'],
          }}
        >
          {String(number).padStart(2, '0')}
        </Text>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text
            numberOfLines={2}
            ellipsizeMode="tail"
            style={{
              color: current ? tokens.colors.accentText : tokens.colors.text,
              fontSize: 15,
              lineHeight: 21,
              fontWeight: current ? '600' : '400',
            }}
          >
            {title}
          </Text>
          {meta ? (
            <Text
              numberOfLines={1}
              style={{
                color: current ? withAlpha(tokens.colors.accentText, 0.8) : tokens.colors.mutedText,
                fontSize: 12,
                lineHeight: 16,
              }}
            >
              {meta}
            </Text>
          ) : null}
        </View>
        {showProgress && (
          completed ? (
            <Ionicons name="checkmark" size={16} color={tokens.colors.success} />
          ) : (
            <Text
              style={{
                color: current ? tokens.colors.accentText : tokens.colors.mutedText,
                fontSize: 12.5,
                lineHeight: 17,
                fontWeight: current ? '600' : '400',
                fontVariant: ['tabular-nums'],
              }}
            >
              {Math.round((progress ?? 0) * 100)}%
            </Text>
          )
        )}
      </PressableScale>
      {trailing}
      {divider && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: inset + 38,
            right: inset,
            bottom: 0,
            height: StyleSheet.hairlineWidth,
            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(29,28,34,0.06)',
          }}
        />
      )}
    </View>
  );
}

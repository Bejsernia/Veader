import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
  trailing?: React.ReactNode;
  onPress?: () => void;
};

export function ChapterRow({
  rowHeight,
  number,
  title,
  meta,
  progress,
  current = false,
  divider = false,
  trailing,
  onPress,
}: Props) {
  const { tokens, isDark } = useTheme();
  const completed = progress !== undefined && progress >= 1;
  const showBadge = progress !== undefined && (progress > 0 || current);
  const badgeText = completed ? '已读' : Math.round((progress ?? 0) * 100) + '%';
  const badgeColor = completed ? tokens.colors.success : tokens.colors.accentText;
  const badgeBg = withAlpha(
    completed ? tokens.colors.success : tokens.colors.accent,
    isDark ? 0.18 : 0.12,
  );

  return (
    <View
      style={{
        position: 'relative',
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 58,
        height: rowHeight,
        paddingLeft: 16,
        paddingRight: trailing ? 6 : 16,
        backgroundColor: current
          ? withAlpha(tokens.colors.accent, isDark ? 0.12 : 0.09)
          : 'transparent',
      }}
    >
      {current && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            top: 10,
            bottom: 10,
            width: 3,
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
        disabled={!onPress}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 12,
          minHeight: rowHeight ?? 58,
        }}
      >
        <Text
          style={{
            width: 28,
            textAlign: 'center',
            color: current ? tokens.colors.accentText : tokens.colors.mutedText,
            fontSize: 13,
            lineHeight: 18,
            fontWeight: current ? '700' : '500',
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
              fontSize: 14.5,
              lineHeight: 20,
              fontWeight: current ? '700' : '500',
            }}
          >
            {title}
          </Text>
          {meta ? (
            <Text
              numberOfLines={1}
              style={{
                color: current ? withAlpha(tokens.colors.accentText, 0.85) : tokens.colors.mutedText,
                fontSize: 12,
                lineHeight: 16,
              }}
            >
              {meta}
            </Text>
          ) : null}
        </View>
        {showBadge && (
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: tokens.radius.pill,
              backgroundColor: badgeBg,
            }}
          >
            <Text
              style={{
                color: badgeColor,
                fontSize: 11.5,
                lineHeight: 15,
                fontWeight: '600',
                fontVariant: ['tabular-nums'],
              }}
            >
              {badgeText}
            </Text>
          </View>
        )}
      </PressableScale>
      {trailing}
      {divider && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 56,
            right: 16,
            bottom: 0,
            height: StyleSheet.hairlineWidth,
            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(29,28,34,0.06)',
          }}
        />
      )}
    </View>
  );
}

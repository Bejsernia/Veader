import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { LibrarySeries } from '../../domain/models';
import { useCoverTone } from '../../ui/cover-tone';
import { FeaturedCover } from '../../ui/components/featured-cover';
import { PressableScale } from '../../ui/components/pressable-scale';
import { ProgressBar } from '../../ui/components/progress-bar';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { useTheme } from '../../ui/theme';
import { readingPosition } from './library-ui';

export function ContinueReading({ series, onPress }: { series: LibrarySeries; onPress: () => void }) {
  const { width, height, fontScale } = useWindowDimensions();
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const stacked = width < 210 + 102 * fontScale;
  const wide = width > height;
  const size = wide ? 64 : width < 360 || fontScale > 1.3 ? 76 : width >= 600 ? 116 : 94;
  return (
    <PressableScale
      cover
      scale={0.985}
      accessibilityRole="button"
      accessibilityLabel={'继续阅读 ' + series.title + ' ' + readingPosition(series)}
      onPress={onPress}
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(29,28,34,0.06)',
        flexDirection: stacked ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: width < 360 ? 14 : 18,
        padding: wide ? 12 : width < 360 ? 14 : 16,
      }}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: tokens.colors.surface }]} />
        {tone && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tone.color, opacity: isDark ? 0.16 : 0.10 }]} />
        )}
        <SmoothGradient
          orientation="horizontal"
          colors={[
            withAlpha(tokens.colors.background, isDark ? 0.28 : 0.22),
            withAlpha(tokens.colors.background, isDark ? 0.72 : 0.76),
            withAlpha(tokens.colors.background, isDark ? 0.86 : 0.90),
          ]}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <FeaturedCover width={size} uri={series.coverUri} title={series.title} angle="0deg" />
      <View
        style={{
          flex: stacked ? undefined : 1,
          minWidth: 0,
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'center' : stacked ? 'center' : 'flex-start',
          gap: wide ? 16 : 0,
        }}
      >
        <View
          style={{
            flex: wide ? 1 : undefined,
            width: stacked ? '100%' : undefined,
            alignSelf: stacked ? 'stretch' : 'stretch',
            minWidth: 0,
            alignItems: stacked ? 'center' : 'flex-start',
            gap: 3,
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              fontWeight: '600',
              letterSpacing: 0.6,
              color: tokens.colors.mutedText,
            }}
          >
            继续阅读
          </Text>
          <Text
            numberOfLines={1}
            style={[
              tokens.typography.workTitle,
              { color: tokens.colors.text, textAlign: stacked ? 'center' : 'left' },
            ]}
          >
            {series.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              tokens.typography.caption,
              { color: tokens.colors.mutedText, textAlign: stacked ? 'center' : 'left' },
            ]}
          >
            {[series.currentChapterTitle, readingPosition(series)].filter(Boolean).join(' · ')}
          </Text>
          <View style={{ width: stacked ? '80%' : '100%', marginTop: 4 }}>
            <ProgressBar value={series.progress} color={tokens.colors.accent} height={2.5} />
          </View>
        </View>
        <View
          style={{
            backgroundColor: tokens.colors.primary,
            borderRadius: tokens.radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            minHeight: 36,
            paddingHorizontal: 16,
            flexDirection: 'row',
            marginTop: wide ? 0 : 12,
          }}
        >
          <Ionicons name="play" color={tokens.colors.onPrimary} size={12} />
          <Text
            style={{
              fontSize: 13.5,
              lineHeight: 18,
              color: tokens.colors.onPrimary,
              fontWeight: '600',
            }}
          >
            继续阅读
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

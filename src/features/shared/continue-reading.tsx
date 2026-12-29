import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, View, useWindowDimensions } from 'react-native';
import type { LibrarySeries } from '../../domain/models';
import { CoverBackdrop, FeaturedCover } from '../../ui/components/featured-cover';
import { PressableScale } from '../../ui/components/pressable-scale';
import { useTheme } from '../../ui/theme';
import { readingPosition } from './library-ui';

export function ContinueReading({ series, onPress }: { series: LibrarySeries; onPress: () => void }) {
  const { width, height, fontScale } = useWindowDimensions();
  const { tokens } = useTheme();
  const stacked = width < 210 + 102 * fontScale;
  const wide = width > height;
  const size = wide ? 60 : width < 360 || fontScale > 1.3 ? 74 : width >= 600 ? 120 : 94;
  return (
    <PressableScale
      cover
      scale={0.985}
      accessibilityRole="button"
      accessibilityLabel={'继续阅读 ' + series.title + ' ' + readingPosition(series)}
      onPress={onPress}
      style={{
        flexDirection: stacked ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: width < 360 ? 16 : 24,
        padding: wide ? 12 : width < 360 ? 16 : 22,
      }}
    >
      <CoverBackdrop uri={series.coverUri} />
      <FeaturedCover
        width={size}
        uri={series.coverUri}
        title={series.title}
        angle={stacked ? '0deg' : '-4deg'}
      />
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
          style={{ flex: wide ? 1 : undefined, minWidth: 0, alignItems: stacked ? 'center' : 'flex-start' }}
        >
          <Text
            numberOfLines={2}
            style={[
              tokens.typography.workTitle,
              { color: tokens.colors.text, marginTop: 5, textAlign: stacked ? 'center' : 'left' },
            ]}
          >
            {series.title}
          </Text>
          {!!series.author && <Text numberOfLines={1} style={[tokens.typography.caption,{color:tokens.colors.mutedText,marginVertical:4}]}>{series.author}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="bookmark" size={15} color={tokens.colors.accent} />
            <Text
              style={[
                tokens.typography.supporting,
                { color: tokens.colors.text, fontWeight: '500', flexShrink: 1 },
              ]}
              numberOfLines={1}
            >
              {series.currentChapterTitle || '正在阅读'}
            </Text>
          </View>
          <Text
            style={[
              tokens.typography.caption,
              { color: tokens.colors.text, marginTop: 4, textAlign: stacked ? 'center' : 'left' },
            ]}
          >
            {readingPosition(series)}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: tokens.colors.primary,
            borderRadius: 24,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 9,
            flexDirection: 'row',
            marginTop: wide ? 0 : 15,
          }}
        >
          <Ionicons name="play" color={tokens.colors.onPrimary} size={14} />
          <Text
            style={[
              tokens.typography.row,
              { color: tokens.colors.onPrimary, fontWeight: '600', flexShrink: 1 },
            ]}
          >
            继续阅读
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

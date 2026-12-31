import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { LibrarySeries } from '../../domain/models';
import { useCoverTone } from '../../ui/cover-tone';
import { BookCover } from '../../ui/components/book-cover';
import { PressableScale } from '../../ui/components/pressable-scale';
import { ProgressBar } from '../../ui/components/progress-bar';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { useTheme } from '../../ui/theme';
import { readingPosition } from './library-ui';

function ContinueCard({
  series,
  width,
  stackedBehind = false,
  onPress,
}: {
  series: LibrarySeries;
  width: number;
  stackedBehind?: boolean;
  onPress: () => void;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const borderColor = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(29,28,34,0.08)';
  const subtitle = [series.currentChapterTitle, readingPosition(series)].filter(Boolean).join(' · ');

  return (
    <View style={{ width, position: 'relative' }}>
      {stackedBehind && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 4,
            bottom: -3,
            left: 10,
            right: 10,
            borderRadius: 14,
            backgroundColor: isDark ? 'rgba(28,28,35,0.55)' : 'rgba(232,226,216,0.72)',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor,
          }}
        />
      )}
      <PressableScale
        cover
        scale={0.985}
        accessibilityRole="button"
        accessibilityLabel={'继续阅读 ' + series.title + ' ' + readingPosition(series)}
        onPress={onPress}
        style={{
          height: 76,
          width: '100%',
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 14,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 11,
          paddingVertical: 10,
        }}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tokens.colors.surface }]} />
          {tone && (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: tone.color, opacity: isDark ? 0.18 : 0.10 },
              ]}
            />
          )}
          <SmoothGradient
            orientation="horizontal"
            colors={[
              withAlpha(tokens.colors.surface, isDark ? 0.42 : 0.35),
              withAlpha(tokens.colors.surface, isDark ? 0.84 : 0.88),
              withAlpha(tokens.colors.surface, isDark ? 0.94 : 0.96),
            ]}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View
          style={{
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: isDark ? 0.48 : 0.18,
            shadowRadius: 5,
            elevation: 3,
          }}
        >
          <BookCover
            uri={series.coverUri}
            title={series.title}
            coverFit="cover"
            pageEdge={false}
            style={{ width: 39 }}
          />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 14.5,
              lineHeight: 19,
              fontWeight: '600',
              color: tokens.colors.text,
            }}
          >
            {series.title}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              color: tokens.colors.mutedText,
              fontVariant: ['tabular-nums'],
            }}
          >
            {subtitle}
          </Text>
          <View style={{ marginTop: 2 }}>
            <ProgressBar value={series.progress} color={tokens.colors.accent} height={2.5} />
          </View>
        </View>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: tokens.colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Ionicons name="play" color={tokens.colors.onPrimary} size={13} style={{ marginLeft: 1.5 }} />
        </View>
      </PressableScale>
    </View>
  );
}

export function ContinueReading({
  series,
  items,
  onPress,
  onSelect,
  pageInset = 16,
}: {
  series?: LibrarySeries;
  items?: LibrarySeries[];
  onPress?: () => void;
  onSelect?: (series: LibrarySeries) => void;
  pageInset?: number;
}) {
  const { width } = useWindowDimensions();
  const { tokens } = useTheme();
  const list = items?.length ? items : series ? [series] : [];
  if (!list.length) return null;

  const contentWidth = Math.max(220, width - pageInset * 2);
  const multiple = list.length > 1;
  const cardWidth = multiple ? Math.min(Math.round(contentWidth * 0.86), 312) : contentWidth;
  const handleSelect = (item: LibrarySeries) => {
    if (onSelect) onSelect(item);
    else onPress?.();
  };

  return (
    <View style={{ marginBottom: 6 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <Text
          style={{
            fontSize: 12,
            lineHeight: 16,
            fontWeight: '600',
            letterSpacing: 0.4,
            color: tokens.colors.mutedText,
          }}
        >
          继续阅读
        </Text>
        {multiple && (
          <Text
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              color: tokens.colors.mutedText,
              fontVariant: ['tabular-nums'],
            }}
          >
            {list.length} 本在读
          </Text>
        )}
      </View>
      {multiple ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToAlignment="start"
          snapToInterval={cardWidth + 10}
          contentContainerStyle={{
            gap: 10,
            paddingBottom: 5,
            paddingRight: pageInset,
          }}
          style={{ marginRight: -pageInset }}
        >
          {list.map((item, idx) => (
            <ContinueCard
              key={item.id}
              series={item}
              width={cardWidth}
              stackedBehind={idx === 0}
              onPress={() => handleSelect(item)}
            />
          ))}
        </ScrollView>
      ) : (
        <ContinueCard
          series={list[0]!}
          width={cardWidth}
          onPress={() => handleSelect(list[0]!)}
        />
      )}
    </View>
  );
}

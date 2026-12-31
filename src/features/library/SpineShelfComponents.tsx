import { Image } from 'expo-image';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LibrarySeries, StoredChapter, VolumeSpineSummary } from '../../domain/models';
import type { CollectionStyle, ShelfStyle } from '../../preferences';
import { PressableScale } from '../../ui/components/pressable-scale';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { useCoverTone } from '../../ui/cover-tone';
import { useTheme } from '../../ui/theme';
import { ShelfRowLedge } from './ShelfComponents';

export function spineWidthFor(pageCount?: number, compact = false): number {
  const minW = compact ? 22 : 28;
  const maxW = compact ? 34 : 42;
  const fallback = compact ? 26 : 32;
  if (!pageCount || !Number.isFinite(pageCount) || pageCount <= 0) return fallback;
  const clamped = Math.max(60, Math.min(420, pageCount));
  const t = (clamped - 60) / (420 - 60);
  return Math.round(minW + t * (maxW - minW));
}

function spinePaletteColor(seed: string, isDark: boolean) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const darkSet = ['#23262F', '#2B232B', '#1F2A2A', '#2D2620', '#242330', '#1E2730'];
  const lightSet = ['#ECE6DB', '#E8E0DD', '#DDE6E2', '#EAE1D4', '#E2E0EC', '#DAE3EA'];
  const list = isDark ? darkSet : lightSet;
  return list[Math.abs(hash) % list.length]!;
}

export function BookSpine({
  title,
  chapterNumber,
  coverUri,
  spineUri,
  pageCount,
  height,
  width: explicitWidth,
  compact = false,
  active = false,
  onPress,
  onLongPress,
}: {
  title: string;
  chapterNumber: number;
  coverUri?: string | null;
  spineUri?: string | null;
  pageCount?: number;
  height: number;
  width?: number;
  compact?: boolean;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(spineUri ? null : coverUri);
  const w = explicitWidth ?? spineWidthFor(pageCount, compact);
  const baseBg = tone?.color ?? spinePaletteColor(`${title}-${chapterNumber}`, isDark);
  const hasCustomSpine = !!spineUri;
  const inkColor = isDark ? '#F5F4F8' : '#1E1D23';
  const mutedInk = isDark ? 'rgba(245,244,248,0.68)' : 'rgba(30,29,35,0.66)';
  const numLabel = String(chapterNumber).padStart(2, '0');
  const maxChars = compact ? 7 : 10;
  const verticalChars = title.replace(/\s+/g, '').slice(0, maxChars).split('');

  const content = (
    <View
      testID={hasCustomSpine ? 'book-spine-custom' : 'book-spine-auto'}
      style={{
        width: w,
        height,
        borderRadius: 1.5,
        overflow: 'hidden',
        position: 'relative',
        backgroundColor: hasCustomSpine ? tokens.colors.elevated : baseBg,
        borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
        borderColor: active
          ? tokens.colors.accent
          : isDark
            ? 'rgba(255,255,255,0.12)'
            : 'rgba(29,24,18,0.14)',
      }}
    >
      {hasCustomSpine ? (
        <Image
          source={spineUri}
          recyclingKey={spineUri}
          contentFit="cover"
          cachePolicy="memory-disk"
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={{ flex: 1, justifyContent: 'space-between', alignItems: 'center' }}>
          {/* Top cover art slice for per-volume color differentiation */}
          {coverUri ? (
            <View
              style={{
                width: '100%',
                height: Math.max(18, Math.round(height * 0.2)),
                overflow: 'hidden',
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(29,24,18,0.12)',
              }}
            >
              <Image
                source={coverUri}
                recyclingKey={coverUri}
                contentFit="cover"
                cachePolicy="memory-disk"
                style={StyleSheet.absoluteFill}
              />
            </View>
          ) : (
            <View style={{ height: 10 }} />
          )}

          {/* Stacked CJK vertical spine title */}
          <View
            style={{
              flex: 1,
              width: '100%',
              paddingVertical: 5,
              paddingHorizontal: 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: isDark ? 'rgba(12,12,16,0.52)' : 'rgba(250,247,242,0.70)',
            }}
          >
            {verticalChars.map((ch, idx) => (
              <Text
                key={idx}
                numberOfLines={1}
                style={{
                  fontSize: compact ? 8.5 : 10,
                  lineHeight: compact ? 10 : 12.5,
                  fontWeight: '600',
                  color: inkColor,
                  textAlign: 'center',
                }}
              >
                {ch}
              </Text>
            ))}
          </View>

          {/* Bottom volume badge + tiny cover strip */}
          <View
            style={{
              width: '100%',
              alignItems: 'center',
              paddingVertical: compact ? 3 : 4,
              backgroundColor: active
                ? tokens.colors.accent
                : isDark
                  ? 'rgba(12,12,16,0.78)'
                  : 'rgba(244,239,230,0.88)',
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(29,24,18,0.12)',
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: compact ? 8 : 9,
                lineHeight: compact ? 10 : 11,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
                color: active ? '#121216' : mutedInk,
              }}
            >
              {numLabel}
            </Text>
          </View>
        </View>
      )}

      {/* Subtle cylindrical 3D spine sheen */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <SmoothGradient
          orientation="horizontal"
          colors={[
            'rgba(0,0,0,0.30)',
            'rgba(255,255,255,0.12)',
            'rgba(255,255,255,0.03)',
            'rgba(0,0,0,0.28)',
          ]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* Warm amber reading marker at top of active spine */}
      {active && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: '28%',
            right: '28%',
            height: 6,
            borderBottomLeftRadius: 2,
            borderBottomRightRadius: 2,
            backgroundColor: tokens.colors.accent,
          }}
        />
      )}
    </View>
  );

  if (!onPress && !onLongPress) return content;

  return (
    <PressableScale
      cover
      scale={0.96}
      accessibilityRole="button"
      accessibilityLabel={`打开第 ${chapterNumber} 卷：${title}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {content}
    </PressableScale>
  );
}

export function ShelfSpineSeriesGroup({
  series,
  shelfStyle,
  collectionStyle,
  showTitle,
  isFirstInRow,
  isLastInRow,
  isLastItem = false,
  gutter,
  columnIndex,
  columnCount,
  onPress,
  onLongPress,
}: {
  series: LibrarySeries;
  shelfStyle: ShelfStyle;
  collectionStyle: CollectionStyle;
  showTitle: boolean;
  isFirstInRow: boolean;
  isLastInRow: boolean;
  isLastItem?: boolean;
  gutter: number;
  columnIndex: number;
  columnCount: number;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const spines: VolumeSpineSummary[] = React.useMemo(() => {
    if (series.volumeSpines?.length) return series.volumeSpines.slice(0, 5);
    return [
      {
        id: series.id,
        chapterNumber: 1,
        title: series.title,
        coverUri: series.coverUri,
        spineUri: null,
        backUri: null,
      },
    ];
  }, [series.coverUri, series.id, series.title, series.volumeSpines]);

  const padLeft = (gutter * columnIndex) / columnCount;
  const padRight = (gutter * (columnCount - 1 - columnIndex)) / columnCount;
  const spineHeight = 148;
  const showObi = collectionStyle === 'obi';
  const showTitleBelow = showTitle && !showObi;
  const obiBg = isDark ? 'rgba(20,20,26,0.95)' : 'rgba(246,242,235,0.95)';
  const obiBorder = isDark ? 'rgba(255,244,228,0.16)' : 'rgba(29,24,18,0.14)';
  const obiText = isDark ? '#F4F3F7' : '#1D1C22';
  const obiMeta = isDark ? 'rgba(244,243,247,0.58)' : 'rgba(29,28,34,0.56)';

  return (
    <View style={{ flex: 1, minWidth: 0, marginBottom: showTitle ? 18 : 20 }}>
      <View
        style={{
          paddingLeft: padLeft,
          paddingRight: padRight,
          paddingTop: 8,
          position: 'relative',
          zIndex: 3,
        }}
      >
        <PressableScale
          cover
          scale={0.975}
          accessibilityRole="button"
          accessibilityLabel={series.title}
          onPress={onPress}
          onLongPress={onLongPress}
          style={{
            width: '100%',
            height: spineHeight,
            justifyContent: 'flex-end',
            alignItems: 'center',
            position: 'relative',
          }}
        >
          <View
            testID="shelf-spine-group"
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              justifyContent: 'center',
              gap: 1.5,
              maxWidth: '100%',
              overflow: 'hidden',
            }}
          >
            {spines.map((vol, idx) => (
              <BookSpine
                key={vol.id ?? idx}
                title={vol.title || series.title}
                chapterNumber={vol.chapterNumber}
                coverUri={vol.coverUri ?? series.coverUri}
                spineUri={vol.spineUri}
                pageCount={vol.pageCount}
                height={spineHeight - (idx % 3 === 1 ? 0 : 2)}
                compact
                active={vol.id === series.currentChapterId}
              />
            ))}
          </View>
          {showObi && (
            <View
              testID="spine-obi-band"
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 6,
                right: 6,
                bottom: 0,
                height: 36,
                backgroundColor: obiBg,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: obiBorder,
                borderRadius: 1.5,
                paddingHorizontal: 8,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '600', color: obiText }}>
                {series.title}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 9, color: obiMeta, fontVariant: ['tabular-nums'] }}>
                {series.chapterCount > 1 ? `${series.chapterCount} 卷合集` : (series.author?.trim() || '单行本')}
              </Text>
            </View>
          )}
        </PressableScale>
        {shelfStyle !== 'standard' && (
          <View
            pointerEvents="none"
            style={{
              height: 3.5,
              marginHorizontal: 1,
              marginTop: -1.5,
              borderRadius: 4,
              backgroundColor: isDark ? 'rgba(0,0,0,0.72)' : 'rgba(44,32,20,0.28)',
              zIndex: 2,
            }}
          />
        )}
      </View>

      <ShelfRowLedge
        shelfStyle={shelfStyle}
        isFirstInRow={isFirstInRow}
        isLastInRow={isLastInRow}
        isLastItem={isLastItem}
        reflectionColor={tone?.color}
        extendLeft={isFirstInRow ? 0 : 0.5}
        extendRight={isLastInRow || isLastItem ? 0 : 0.5}
      />

      {showTitleBelow && (
        <View style={{ paddingLeft: padLeft, paddingRight: padRight, paddingTop: 7 }}>
          <Text
            testID="shelf-quiet-title"
            numberOfLines={1}
            ellipsizeMode="tail"
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              fontWeight: '500',
              textAlign: 'center',
              color: withAlpha(tokens.colors.text, isDark ? 0.72 : 0.76),
              letterSpacing: 0.1,
            }}
          >
            {series.title}
          </Text>
        </View>
      )}
    </View>
  );
}

export function DetailSpineShowcase({
  chapters,
  fallbackCoverUri,
  currentChapterId,
  shelfStyle,
  pageInset,
  onPressChapter,
  onLongPressChapter,
}: {
  chapters: StoredChapter[];
  fallbackCoverUri?: string | null;
  currentChapterId: number | null;
  shelfStyle: ShelfStyle;
  pageInset: number;
  onPressChapter: (chapter: StoredChapter) => void;
  onLongPressChapter?: (chapter: StoredChapter) => void;
}) {
  const { tokens, isDark } = useTheme();
  const spineHeight = 196;

  return (
    <View testID="detail-spine-showcase" style={{ marginTop: 8, marginBottom: 16 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: pageInset,
          paddingTop: 12,
        }}
      >
        <View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              gap: 3,
              paddingHorizontal: 6,
            }}
          >
            {chapters.map((vol) => {
              const isCurrent = vol.id === currentChapterId;
              return (
                <View
                  key={vol.id}
                  style={{
                    transform: [{ translateY: isCurrent ? -6 : 0 }],
                    alignItems: 'center',
                  }}
                >
                  <BookSpine
                    title={vol.chapterTitle}
                    chapterNumber={vol.chapterNumber}
                    coverUri={vol.coverUri ?? fallbackCoverUri}
                    spineUri={vol.spineUri}
                    pageCount={vol.pageCount}
                    height={spineHeight}
                    active={isCurrent}
                    onPress={() => onPressChapter(vol)}
                    onLongPress={onLongPressChapter ? () => onLongPressChapter(vol) : undefined}
                  />
                </View>
              );
            })}
          </View>
          <ShelfRowLedge
            shelfStyle={shelfStyle === 'standard' ? 'wood' : shelfStyle}
            isFirstInRow
            isLastInRow
            isLastItem
          />
        </View>
      </ScrollView>
      <Text
        style={[
          tokens.typography.caption,
          {
            color: tokens.colors.mutedText,
            paddingHorizontal: pageInset,
            marginTop: 10,
            textAlign: 'center',
          },
        ]}
      >
        点击书脊开始阅读 · 长按可自定义单卷封面、书脊或封底
      </Text>
    </View>
  );
}

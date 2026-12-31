import { Image } from 'expo-image';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LibrarySeries } from '../../domain/models';
import type { CollectionStyle, ShelfStyle, ShelfViewMode, ThemeMode } from '../../preferences';
import { BookCover } from '../../ui/components/book-cover';
import { FloatingPanel, PanelHeader } from '../../ui/components/floating-panel';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { SectionHeader } from '../../ui/components/section-header';
import { SettingsGroup } from '../../ui/components/settings-group';
import { SettingsRow } from '../../ui/components/settings-row';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { Toggle } from '../../ui/components/toggle';
import { useCoverTone } from '../../ui/cover-tone';
import { useTheme } from '../../ui/theme';

export const shelfStyleOptions: ReadonlyArray<{ value: ShelfStyle; label: string }> = [
  { value: 'standard', label: '简约' },
  { value: 'clear', label: '玻璃' },
  { value: 'wood', label: '实木' },
];

export const collectionStyleOptions: ReadonlyArray<{ value: CollectionStyle; label: string }> = [
  { value: 'stack', label: '叠放' },
  { value: 'obi', label: '腰封' },
  { value: 'basket', label: '书篮' },
];

export function ShelfRowLedge({
  shelfStyle,
  isFirstInRow,
  isLastInRow,
  isLastItem = false,
  compact = false,
  reflectionColor,
  extendLeft = 0,
  extendRight = 0,
}: {
  shelfStyle: ShelfStyle;
  isFirstInRow: boolean;
  isLastInRow: boolean;
  isLastItem?: boolean;
  compact?: boolean;
  reflectionColor?: string;
  extendLeft?: number;
  extendRight?: number;
}) {
  const { isDark } = useTheme();
  const radiusLeft = isFirstInRow ? 2 : 0;
  const radiusRight = isLastInRow || isLastItem ? 2 : 0;
  const spanStyle = {
    marginLeft: -extendLeft,
    marginRight: -extendRight,
  };

  if (shelfStyle === 'standard') {
    return <View style={{ height: compact ? 4 : 6 }} />;
  }

  if (shelfStyle === 'clear') {
    const topHeight = compact ? 4 : 5.5;
    const frontHeight = compact ? 4 : 5.5;
    return (
      <View
        testID="shelf-ledge-clear"
        pointerEvents="none"
        style={[
          spanStyle,
          {
            marginTop: -1,
            zIndex: 1,
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: isDark ? 0.55 : 0.14,
            shadowRadius: 9,
            elevation: isDark ? 3 : 2,
          },
        ]}
      >
        <View
          style={{
            height: topHeight,
            borderTopLeftRadius: radiusLeft,
            borderTopRightRadius: radiusRight,
            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.62)',
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.92)',
            borderLeftWidth: isFirstInRow ? StyleSheet.hairlineWidth : 0,
            borderRightWidth: isLastInRow || isLastItem ? StyleSheet.hairlineWidth : 0,
            borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(29,28,34,0.10)',
            overflow: 'hidden',
          }}
        >
          {!!reflectionColor && (
            <View
              style={{
                flex: 1,
                marginHorizontal: 10,
                backgroundColor: reflectionColor,
                opacity: isDark ? 0.24 : 0.16,
              }}
            />
          )}
        </View>
        <View
          style={{
            height: frontHeight,
            borderBottomLeftRadius: radiusLeft,
            borderBottomRightRadius: radiusRight,
            backgroundColor: isDark ? 'rgba(220,226,238,0.10)' : 'rgba(232,228,220,0.68)',
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.88)',
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(29,28,34,0.12)',
            borderLeftWidth: isFirstInRow ? StyleSheet.hairlineWidth : 0,
            borderRightWidth: isLastInRow || isLastItem ? StyleSheet.hairlineWidth : 0,
            borderLeftColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(29,28,34,0.08)',
            borderRightColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(29,28,34,0.08)',
          }}
        />
      </View>
    );
  }

  // Architectural wood plank (smoked walnut in dark mode, pale ash-oak in light mode)
  const topHeight = compact ? 5.5 : 8;
  const frontHeight = compact ? 4.5 : 6;
  return (
    <View
      testID="shelf-ledge-wood"
      pointerEvents="none"
      style={[
        spanStyle,
        {
          marginTop: -1,
          zIndex: 1,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: isDark ? 0.72 : 0.22,
          shadowRadius: 10,
          elevation: isDark ? 4 : 3,
        },
      ]}
    >
      <View
        style={{
          height: topHeight,
          borderTopLeftRadius: radiusLeft,
          borderTopRightRadius: radiusRight,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <SmoothGradient
          orientation="vertical"
          colors={isDark ? ['#18161D', '#29242F', '#322C38'] : ['#D7CEBE', '#ECE4D6', '#F4EEE2']}
          style={StyleSheet.absoluteFill}
        />
        {!!reflectionColor && (
          <View
            style={{
              position: 'absolute',
              left: 12,
              right: 12,
              top: 0,
              bottom: 0,
              backgroundColor: reflectionColor,
              opacity: isDark ? 0.20 : 0.12,
            }}
          />
        )}
      </View>
      <View
        style={{
          height: frontHeight,
          borderBottomLeftRadius: radiusLeft,
          borderBottomRightRadius: radiusRight,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <SmoothGradient
          orientation="vertical"
          colors={isDark ? ['#322D39', '#1B1821', '#110F15'] : ['#E4DAC9', '#CFC3AE', '#C0B29C']}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: StyleSheet.hairlineWidth,
            backgroundColor: isDark ? 'rgba(255,236,210,0.20)' : 'rgba(255,255,255,0.68)',
          }}
        />
      </View>
    </View>
  );
}

function SiblingThumb({ uri, tintOpacity = 0.28 }: { uri: string; tintOpacity?: number }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: tokens.colors.elevated,
        borderRadius: 1.5,
        overflow: 'hidden',
      }}
    >
      <Image source={uri} recyclingKey={uri} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${tintOpacity})` }]} />
    </View>
  );
}

export function ShelfBookItem({
  series,
  collectionStyle,
  shelfStyle,
  showTitle,
  isFirstInRow,
  isLastInRow,
  isLastItem = false,
  columnIndex,
  columnCount,
  gutter,
  onPress,
  onLongPress,
}: {
  series: LibrarySeries;
  collectionStyle: CollectionStyle;
  shelfStyle: ShelfStyle;
  showTitle: boolean;
  isFirstInRow: boolean;
  isLastInRow: boolean;
  isLastItem?: boolean;
  columnIndex?: number;
  columnCount?: number;
  gutter: number;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const covers = React.useMemo(() => {
    const raw = series.volumeCovers?.length
      ? series.volumeCovers
      : series.coverUri
        ? [series.coverUri]
        : [];
    const unique: string[] = [];
    for (const uri of raw) {
      if (uri && !unique.includes(uri)) unique.push(uri);
      if (unique.length >= 3) break;
    }
    return unique;
  }, [series.coverUri, series.volumeCovers]);

  const frontUri = covers[0] ?? series.coverUri;
  const secondUri = covers[1];
  const thirdUri = covers[2];
  const hasMulti = series.chapterCount > 1;
  const showStack = collectionStyle === 'stack' && hasMulti && covers.length > 1;
  const showObi = collectionStyle === 'obi';
  const showBasket = collectionStyle === 'basket' && hasMulti;
  const showTitleBelow = showTitle && !showObi;

  const cols = columnCount ?? (isFirstInRow && isLastInRow ? 1 : 3);
  const col = columnIndex ?? (isFirstInRow ? 0 : isLastInRow ? cols - 1 : 1);
  // Equalize total horizontal padding on every column so all books share the exact same width & height.
  const padLeft = (gutter * col) / cols;
  const padRight = (gutter * (cols - 1 - col)) / cols;
  const obiBg = isDark ? 'rgba(20,20,26,0.94)' : 'rgba(246,242,235,0.95)';
  const obiBorder = isDark ? 'rgba(255,244,228,0.16)' : 'rgba(29,24,18,0.14)';
  const obiText = isDark ? '#F4F3F7' : '#1D1C22';
  const obiMeta = isDark ? 'rgba(244,243,247,0.58)' : 'rgba(29,28,34,0.56)';
  const basketBg = isDark ? '#1A1920' : '#E7E0D3';
  const basketBorder = isDark ? 'rgba(255,244,228,0.14)' : 'rgba(29,24,18,0.12)';

  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        marginBottom: showTitle ? 18 : 20,
      }}
    >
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
          style={{ width: '100%', position: 'relative' }}
        >
          {/* Consistent 0.70 tankobon footprint so every book aligns squarely on the plank */}
          <View style={{ width: '100%', aspectRatio: 0.7, position: 'relative' }}>
            {showBasket ? (
              <View testID="collection-basket" style={{ flex: 1, position: 'relative' }}>
                {secondUri && (
                  <View
                    style={{
                      position: 'absolute',
                      left: '2%',
                      top: 2,
                      width: '68%',
                      bottom: 4,
                      transform: [{ rotate: '-6.5deg' }],
                      borderRadius: 1.5,
                      overflow: 'hidden',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(29,24,18,0.12)',
                      zIndex: 1,
                    }}
                  >
                    <SiblingThumb uri={secondUri} tintOpacity={0.22} />
                  </View>
                )}
                {thirdUri && (
                  <View
                    style={{
                      position: 'absolute',
                      right: '2%',
                      top: 2,
                      width: '68%',
                      bottom: 4,
                      transform: [{ rotate: '6.5deg' }],
                      borderRadius: 1.5,
                      overflow: 'hidden',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(29,24,18,0.12)',
                      zIndex: 1,
                    }}
                  >
                    <SiblingThumb uri={thirdUri} tintOpacity={0.26} />
                  </View>
                )}
                <View
                  style={{
                    position: 'absolute',
                    left: '8%',
                    right: '8%',
                    top: 0,
                    bottom: 2,
                    zIndex: 2,
                  }}
                >
                  <BookCover
                    uri={frontUri}
                    title={series.title}
                    coverFit="cover"
                    style={{ width: '100%', height: '100%' }}
                  />
                </View>
                {/* Collector front cradle / basket lip */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: '20%',
                    borderTopLeftRadius: 3,
                    borderTopRightRadius: 3,
                    borderBottomLeftRadius: 1.5,
                    borderBottomRightRadius: 1.5,
                    backgroundColor: basketBg,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: basketBorder,
                    zIndex: 3,
                    justifyContent: 'center',
                    alignItems: 'center',
                    paddingHorizontal: 5,
                    shadowColor: '#000000',
                    shadowOffset: { width: 0, height: -2 },
                    shadowOpacity: isDark ? 0.35 : 0.08,
                    shadowRadius: 4,
                  }}
                >
                  <View
                    style={{
                      position: 'absolute',
                      top: 3,
                      width: 18,
                      height: 2,
                      borderRadius: 1,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(29,24,18,0.16)',
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 9.5,
                      lineHeight: 12,
                      fontWeight: '600',
                      color: obiMeta,
                      marginTop: 4,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {series.chapterCount} 卷
                  </Text>
                </View>
              </View>
            ) : (
              <View style={{ flex: 1, position: 'relative' }}>
                {(showStack || (showObi && hasMulti)) && thirdUri && (
                  <View
                    testID={showStack ? 'collection-stack-layer' : undefined}
                    style={{
                      position: 'absolute',
                      top: -7,
                      bottom: 7,
                      left: 9,
                      right: -4,
                      borderRadius: 1.5,
                      overflow: 'hidden',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(29,24,18,0.10)',
                      zIndex: 1,
                    }}
                  >
                    <SiblingThumb uri={thirdUri} tintOpacity={0.34} />
                  </View>
                )}
                {(showStack || (showObi && hasMulti)) && secondUri && (
                  <View
                    testID={showStack ? 'collection-stack-layer' : undefined}
                    style={{
                      position: 'absolute',
                      top: -3.5,
                      bottom: 3.5,
                      left: 4.5,
                      right: -1.5,
                      borderRadius: 1.5,
                      overflow: 'hidden',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(29,24,18,0.12)',
                      zIndex: 2,
                    }}
                  >
                    <SiblingThumb uri={secondUri} tintOpacity={0.18} />
                  </View>
                )}
                <View style={{ flex: 1, zIndex: 3 }}>
                  <BookCover
                    uri={frontUri}
                    title={series.title}
                    coverFit="cover"
                    style={{ width: '100%', height: '100%' }}
                  />
                </View>
                {showObi && (
                  <View
                    testID="collection-obi-band"
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 3,
                      bottom: 0,
                      height: '29%',
                      backgroundColor: obiBg,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: obiBorder,
                      borderBottomLeftRadius: 1.5,
                      borderBottomRightRadius: 1,
                      paddingHorizontal: 6,
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: 1.5,
                      zIndex: 4,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 10.5,
                        lineHeight: 13.5,
                        fontWeight: '600',
                        letterSpacing: 0.2,
                        color: obiText,
                        textAlign: 'center',
                      }}
                    >
                      {series.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 9,
                        lineHeight: 11,
                        fontWeight: '500',
                        color: obiMeta,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {hasMulti ? `${series.chapterCount} 卷合集` : (series.author?.trim() || '单行本')}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>
        </PressableScale>
        {/* Grounded contact shadow directly where the tankobon meets the shelf plank */}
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

function ShelfPreview({ style }: { style: ShelfStyle }) {
  const { isDark } = useTheme();
  return (
    <View style={{ width: '100%', height: 34, justifyContent: 'flex-end', alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'flex-end' }}>
        <View style={{ width: 12, height: 18, borderRadius: 1, backgroundColor: isDark ? '#5C5168' : '#C8BEB0' }} />
        <View style={{ width: 13, height: 22, borderRadius: 1, backgroundColor: isDark ? '#D5844A' : '#D26B18' }} />
        <View style={{ width: 12, height: 19, borderRadius: 1, backgroundColor: isDark ? '#3D6270' : '#8BA4AF' }} />
      </View>
      {style === 'standard' ? (
        <View style={{ height: 4 }} />
      ) : style === 'clear' ? (
        <View
          style={{
            width: '82%',
            height: 6,
            borderRadius: 1,
            backgroundColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.85)',
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: isDark ? 'rgba(255,255,255,0.38)' : 'rgba(29,28,34,0.16)',
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(29,28,34,0.12)',
          }}
        />
      ) : (
        <View
          style={{
            width: '82%',
            height: 7,
            borderRadius: 1,
            backgroundColor: isDark ? '#2B2531' : '#CFC2AD',
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: isDark ? 'rgba(255,236,210,0.28)' : 'rgba(255,255,255,0.7)',
          }}
        />
      )}
    </View>
  );
}

function CollectionPreview({ style }: { style: CollectionStyle }) {
  const { isDark } = useTheme();
  const frontColor = isDark ? '#C97B40' : '#D26B18';
  const backColor = isDark ? '#4B5563' : '#9CA3AF';
  const backColor2 = isDark ? '#374151' : '#B6BCC4';
  if (style === 'basket') {
    return (
      <View style={{ width: '100%', height: 34, alignItems: 'center', justifyContent: 'flex-end' }}>
        <View style={{ width: 32, height: 28, position: 'relative', alignItems: 'center' }}>
          <View style={{ position: 'absolute', left: 1, bottom: 2, width: 16, height: 24, borderRadius: 1, backgroundColor: backColor, transform: [{ rotate: '-10deg' }] }} />
          <View style={{ position: 'absolute', right: 1, bottom: 2, width: 16, height: 24, borderRadius: 1, backgroundColor: backColor2, transform: [{ rotate: '10deg' }] }} />
          <View style={{ position: 'absolute', bottom: 2, width: 17, height: 26, borderRadius: 1, backgroundColor: frontColor }} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, borderRadius: 1.5, backgroundColor: isDark ? '#1A1920' : '#E7E0D3', borderWidth: StyleSheet.hairlineWidth, borderColor: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(29,28,34,0.2)' }} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ width: '100%', height: 34, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: 28, height: 28, position: 'relative' }}>
        <View style={{ position: 'absolute', top: 0, left: 6, width: 19, height: 25, borderRadius: 1, backgroundColor: backColor2 }} />
        <View style={{ position: 'absolute', top: 2, left: 3, width: 19, height: 25, borderRadius: 1, backgroundColor: backColor }} />
        <View style={{ position: 'absolute', top: 4, left: 0, width: 19, height: 24, borderRadius: 1, backgroundColor: frontColor, overflow: 'hidden', justifyContent: 'flex-end' }}>
          {style === 'obi' && (
            <View style={{ height: 8, width: '100%', backgroundColor: isDark ? '#18181F' : '#F4EFE6', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(29,28,34,0.2)' }} />
          )}
        </View>
      </View>
    </View>
  );
}

export function ShelfAppearanceControls({
  showThemeModes = false,
  columns,
  onChangeColumns,
}: {
  showThemeModes?: boolean;
  columns?: 2 | 3;
  onChangeColumns?: (value: 2 | 3) => void;
}) {
  const {
    tokens,
    isDark,
    mode,
    setMode,
    shelfStyle = 'wood',
    setShelfStyle,
    shelfViewMode = 'cover',
    setShelfViewMode,
    collectionStyle = 'stack',
    setCollectionStyle,
    shelfShowTitles = true,
    setShelfShowTitles,
  } = useTheme();
  const modeOptions: ReadonlyArray<{ value: ThemeMode; label: string }> = [
    { value: 'system', label: '跟随系统' },
    { value: 'light', label: '浅色' },
    { value: 'dark', label: '深色' },
  ];
  const shelfViewOptions: ReadonlyArray<{ value: ShelfViewMode; label: string }> = [
    { value: 'cover', label: '封面陈列' },
    { value: 'spine', label: '书脊陈列' },
  ];

  return (
    <View style={{ gap: 4 }}>
      {showThemeModes && (
        <>
          <SectionHeader compact title="主题模式" />
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
            {modeOptions.map((option) => {
              const active = mode === option.value;
              return (
                <PressableScale
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={'主题：' + option.label}
                  accessibilityState={{ checked: active }}
                  onPress={() => setMode(option.value)}
                  style={{
                    flex: 1,
                    minHeight: 38,
                    borderRadius: tokens.radius.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? tokens.colors.primary : tokens.colors.elevated,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: active ? '600' : '500',
                      color: active ? tokens.colors.onPrimary : tokens.colors.text,
                    }}
                  >
                    {option.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </>
      )}

      <SectionHeader compact title="书架模式" />
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
        {shelfViewOptions.map((option) => {
          const active = shelfViewMode === option.value;
          return (
            <PressableScale
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={'书架模式：' + option.label}
              accessibilityState={{ checked: active }}
              onPress={() => setShelfViewMode?.(option.value)}
              style={{
                flex: 1,
                minHeight: 38,
                borderRadius: tokens.radius.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? tokens.colors.primary : tokens.colors.elevated,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: active ? '600' : '500',
                  color: active ? tokens.colors.onPrimary : tokens.colors.text,
                }}
              >
                {option.label}
              </Text>
            </PressableScale>
          );
        })}
      </View>

      <SectionHeader compact title="层板材质" />
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 4 }}>
        {shelfStyleOptions.map((option) => {
          const active = shelfStyle === option.value;
          return (
            <PressableScale
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={'层板材质：' + option.label}
              accessibilityState={{ checked: active }}
              onPress={() => setShelfStyle?.(option.value)}
              style={{
                flex: 1,
                borderRadius: 14,
                paddingVertical: 10,
                paddingHorizontal: 6,
                gap: 6,
                alignItems: 'center',
                backgroundColor: active
                  ? withAlpha(tokens.colors.accent, isDark ? 0.14 : 0.10)
                  : tokens.colors.elevated,
                borderWidth: 1.5,
                borderColor: active ? tokens.colors.accent : 'transparent',
              }}
            >
              <ShelfPreview style={option.value} />
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: active ? '600' : '500',
                  color: active ? tokens.colors.accentText : tokens.colors.text,
                }}
              >
                {option.label}
              </Text>
            </PressableScale>
          );
        })}
      </View>

      <SectionHeader compact title="合集形态" />
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 4 }}>
        {collectionStyleOptions.map((option) => {
          const active = collectionStyle === option.value;
          return (
            <PressableScale
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={'合集形态：' + option.label}
              accessibilityState={{ checked: active }}
              onPress={() => setCollectionStyle?.(option.value)}
              style={{
                flex: 1,
                borderRadius: 14,
                paddingVertical: 10,
                paddingHorizontal: 6,
                gap: 6,
                alignItems: 'center',
                backgroundColor: active
                  ? withAlpha(tokens.colors.accent, isDark ? 0.14 : 0.10)
                  : tokens.colors.elevated,
                borderWidth: 1.5,
                borderColor: active ? tokens.colors.accent : 'transparent',
              }}
            >
              <CollectionPreview style={option.value} />
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: active ? '600' : '500',
                  color: active ? tokens.colors.accentText : tokens.colors.text,
                }}
              >
                {option.label}
              </Text>
            </PressableScale>
          );
        })}
      </View>

      <View style={{ marginTop: 12 }}>
        <SettingsGroup>
          <SettingsRow
            title="层板下显示书名"
            description="关闭后为纯净无字画廊模式"
            control={
              <Toggle
                accent
                accessibilityLabel="层板下显示书名"
                value={shelfShowTitles}
                onValueChange={(value) => setShelfShowTitles?.(value)}
              />
            }
          />
          {columns !== undefined && onChangeColumns && (
            <SettingsRow
              title="封面列数"
              control={
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {([3, 2] as const).map((value) => {
                    const active = columns === value;
                    return (
                      <PressableScale
                        key={value}
                        accessibilityRole="radio"
                        accessibilityLabel={value + ' 列'}
                        accessibilityState={{ checked: active }}
                        onPress={() => onChangeColumns(value)}
                        style={{
                          minWidth: 44,
                          minHeight: 32,
                          paddingHorizontal: 10,
                          borderRadius: tokens.radius.pill,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: active ? tokens.colors.primary : tokens.colors.elevated,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: active ? '600' : '500',
                            color: active ? tokens.colors.onPrimary : tokens.colors.text,
                          }}
                        >
                          {value} 列
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              }
            />
          )}
        </SettingsGroup>
      </View>
    </View>
  );
}

export function ShelfAppearanceSheet({
  visible,
  onClose,
  columns,
  onChangeColumns,
}: {
  visible: boolean;
  onClose: () => void;
  columns?: 2 | 3;
  onChangeColumns?: (value: 2 | 3) => void;
}) {
  return (
    <FloatingPanel visible={visible} onClose={onClose} maxHeight="88%">
      <PanelHeader
        title="书架外观"
        trailing={<IconButton name="checkmark" label="完成外观设置" onPress={onClose} />}
      />
      <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false}>
        <ShelfAppearanceControls
          showThemeModes
          columns={columns}
          onChangeColumns={onChangeColumns}
        />
      </ScrollView>
    </FloatingPanel>
  );
}

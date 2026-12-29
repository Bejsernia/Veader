import React from 'react';
import {
  Platform,
  Pressable,
  processColor,
  requireNativeComponent,
  Text,
  View,
  ViewProps,
} from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../../ui/theme';
import { useCoverTone } from '../../ui/cover-tone';
import { SPINE_ROW_HEIGHT, Spine, SpineRow, spineHeight, titleLines } from './spines';

const Art =
  Platform.OS === 'android'
    ? requireNativeComponent<ViewProps & { binding: Record<string, unknown> }>('VeaderSpineArt')
    : null;

type Actions = { open: (book: Spine) => void; manage: (book: Spine) => void };

function Binding({ book, open, manage }: Actions & { book: Spine }) {
  const { series, volume, width, gap, number, label } = book;
  const { isDark, tokens } = useTheme();
  const source = volume.coverUri || series.coverUri;
  const tone = useCoverTone(series.coverUri);
  const own = useCoverTone(volume.coverUri);
  const height = spineHeight(tone?.ratio);
  const color = own?.color ?? tone?.color ?? 'hsl(' + ((series.id * 137) % 360) + ',32%,53%)';
  const ink = isDark ? '#fffaf1' : '#221f26';
  const text = titleLines(number ? series.title : label, Math.floor((height - 62) / 14));
  const progress = Math.round(100 * volume.progress);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        series.title + '，' + (number ? '第' + number + '卷，' : '') + label + '，已读' + progress + '%'
      }
      onPress={() => open(book)}
      onLongPress={() => manage(book)}
      style={({ pressed }) => ({
        width,
        height,
        marginLeft: gap,
        borderRadius: 3,
        overflow: 'hidden',
        alignItems: 'center',
        opacity: pressed ? 0.65 : 1,
        backgroundColor: isDark ? '#282632' : '#fbf7ef',
        borderBottomWidth: 2,
        borderBottomColor: '#00000044',
      })}
    >
      {Art ? (
        <Art
          pointerEvents="none"
          style={{ width, height: height - 2 }}
          binding={{
            hue: processColor(color),
            ink: processColor(ink),
            footer: processColor(volume.progress > 0 ? tokens.colors.accent : color),
            source: source ?? '',
            title: text.text,
            number: number ?? Array.from(label).slice(-2).join(''),
          }}
        />
      ) : (
        <>
          <View
            style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              backgroundColor: color,
              opacity: 0.32,
            }}
          />
          <View style={{ width: '100%', height: 5, backgroundColor: color }} />
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text
              allowFontScaling={false}
              numberOfLines={text.vertical ? 8 : 1}
              style={{
                fontSize: 12,
                lineHeight: 14,
                fontWeight: '600',
                textAlign: 'center',
                color: ink,
                width: text.vertical ? width - 3 : height - 62,
                transform: [{ rotate: text.vertical ? '0deg' : '90deg' }],
              }}
            >
              {text.text}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.35}
            style={{
              color: ink,
              fontSize: 13,
              fontWeight: '800',
              height: 23,
              width: width - 3,
              textAlign: 'center',
              fontVariant: ['tabular-nums'],
            }}
          >
            {number ?? Array.from(label).slice(-2).join('')}
          </Text>
          <View style={{ height: 26, width: '100%', backgroundColor: color }}>
            {source?.startsWith('file://') && (
              <Image
                source={source}
                recyclingKey={source}
                contentFit="cover"
                cachePolicy="memory-disk"
                style={{ height: 26, width: '100%' }}
              />
            )}
          </View>
          <View
            style={{
              width: '100%',
              height: 4,
              backgroundColor: volume.progress > 0 ? tokens.colors.accent : color,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 1,
              top: 0,
              bottom: 0,
              width: 3,
              backgroundColor: '#ffffff27',
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              bottom: 0,
              width: 3,
              backgroundColor: '#00000025',
            }}
          />
        </>
      )}
    </Pressable>
  );
}

export const SpineStrip = React.memo(function SpineStrip({ row, open, manage }: Actions & { row: SpineRow }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        height: SPINE_ROW_HEIGHT - 10,
        marginBottom: 10,
        borderBottomWidth: 3,
        borderBottomColor: tokens.colors.elevated,
      }}
    >
      {row.books.map((book) => (
        <Binding key={book.volume.id} book={book} open={open} manage={manage} />
      ))}
    </View>
  );
});

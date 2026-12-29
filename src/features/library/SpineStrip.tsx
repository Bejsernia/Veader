import React from 'react';
import {
  Platform,
  Pressable,
  NativeSyntheticEvent,
  requireNativeComponent,
  Text,
  View,
  ViewProps,
} from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../../ui/theme';
import { cachedTone, sampleCover, useCoverTone } from '../../ui/cover-tone';
import { SPINE_ROW_HEIGHT, Spine, SpineRow, spineHeight, titleLines } from './spines';

type Selection = { id: number; manage: boolean };
const Art =
  Platform.OS === 'android'
    ? requireNativeComponent<
        ViewProps & {
          bindings: ReturnType<typeof rowBindings>;
          onSpineAction: (event: NativeSyntheticEvent<Selection>) => void;
        }
      >('VeaderSpineArt')
    : null;

export function rowBindings(row: SpineRow, dark: boolean) {
  return row.books.map(({ series, volume, number, label, width, gap }) => {
    const source = volume.coverUri || series.coverUri || '';
    const height = Math.round(spineHeight(cachedTone(series.coverUri)?.ratio));
    const single = series.chapterCount === 1;
    const short = label.replace(/^(?:【[^】]*】|\[[^\]]*\])+/, '').trim() || label;
    const generic = /^(?:sample|book|file)$/i.test(short);
    const title = titleLines(number || single || generic ? series.title : short, Math.floor((height - 65) / 13));
    return {
      id: volume.id,
      width,
      gap,
      height,
      dark,
      series: series.id,
      source: cachedTone(source) ? source : '',
      title: title.text,
      vertical: title.vertical,
      number: number ?? (single ? '◆' : '◇'),
      illustration: Number(number ?? volume.id) % 7,
      read: volume.progress > 0,
      description:
        series.title +
        '，' +
        (number ? '第' + number + '卷，' : '') +
        label +
        '，已读' +
        Math.round(100 * volume.progress) +
        '%',
    };
  });
}

function NativeStrip({ row, open, manage }: Actions & { row: SpineRow }) {
  const { isDark } = useTheme();
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    let active = true;
    const uris = new Set<string>();
    for (const { series, volume } of row.books) {
      for (const uri of [series.coverUri, volume.coverUri])
        if (uri?.startsWith('file://') && !cachedTone(uri)) uris.add(uri);
    }
    if (uris.size)
      Promise.all(Array.from(uris, sampleCover)).then(() => {
        if (active) refresh();
      });
    return () => {
      active = false;
    };
  }, [row]);
  const bindings = React.useMemo(() => rowBindings(row, isDark), [row, isDark, revision]);
  if (!Art) return null;
  return (
    <Art
      style={{ width: '100%', height: 166 }}
      bindings={bindings}
      onSpineAction={({ nativeEvent }) => {
        const book = row.books.find((item) => item.volume.id === nativeEvent.id);
        if (book) (nativeEvent.manage ? manage : open)(book);
      }}
    />
  );
}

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
      {Art ? (
        <NativeStrip row={row} open={open} manage={manage} />
      ) : (
        row.books.map((book) => <Binding key={book.volume.id} book={book} open={open} manage={manage} />)
      )}
    </View>
  );
});

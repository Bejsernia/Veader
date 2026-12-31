import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';

const BOOK_RADIUS = 1.5;

export function BookCover({
  uri,
  title,
  style,
  natural = false,
  coverFit = 'contain',
  pageEdge,
  showBookmarkRibbon = false,
}: {
  uri?: string | null;
  title?: string;
  style?: StyleProp<ViewStyle>;
  natural?: boolean;
  coverFit?: 'contain' | 'cover';
  pageEdge?: boolean;
  showBookmarkRibbon?: boolean;
}) {
  const { tokens, isDark } = useTheme();
  const coverWidth = StyleSheet.flatten(style)?.width;
  const small = typeof coverWidth === 'number' && coverWidth < 64;
  const showPageEdge = pageEdge ?? !small;
  const [failedUri, setFailedUri] = useState<string>();
  const [dimensions, setDimensions] = useState<{ uri: string; ratio: number }>();
  const hasImage = !!uri && failedUri !== uri;
  const ratio = natural && hasImage && dimensions?.uri === uri ? dimensions.ratio : 0.7;
  const rimBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(29,24,18,0.10)';
  const edgeColors = isDark
    ? ['#6A645B', '#9E978B', '#59534B']
    : ['#CFC6B7', '#F3EEE4', '#BDB3A2'];
  const ribbonMain = isDark ? '#EE9A4B' : '#D26B18';
  const ribbonEdge = isDark ? '#CE792E' : '#B5570F';
  const ribbonSheen = isDark ? '#FFC07E' : '#EB9042';

  return (
    <View
      accessible={false}
      style={[
        {
          aspectRatio: ratio,
          borderRadius: BOOK_RADIUS,
          backgroundColor: 'transparent',
          position: 'relative',
        },
        !small && {
          shadowColor: '#000000',
          shadowOffset: { width: -1, height: 5 },
          shadowOpacity: isDark ? 0.56 : 0.22,
          shadowRadius: 8,
          elevation: isDark ? 4 : 5,
        },
        style,
      ]}
    >
      {showPageEdge && (
        <View
          testID="book-page-edge"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 1.5,
            bottom: 1.5,
            right: 0,
            width: 3.5,
            flexDirection: 'row',
            borderTopRightRadius: 1,
            borderBottomRightRadius: 1,
            overflow: 'hidden',
          }}
        >
          <View style={{ width: 1.2, backgroundColor: edgeColors[0] }} />
          <View style={{ width: 1.15, backgroundColor: edgeColors[1] }} />
          <View style={{ flex: 1, backgroundColor: edgeColors[2] }} />
        </View>
      )}
      <View
        style={{
          flex: 1,
          marginRight: showPageEdge ? 3 : 0,
          borderRadius: BOOK_RADIUS,
          backgroundColor: tokens.colors.elevated,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: !small && hasImage ? StyleSheet.hairlineWidth : 0,
          borderColor: rimBorder,
        }}
      >
        {hasImage ? (
          <Image
            source={uri}
            recyclingKey={uri}
            contentFit={coverFit}
            cachePolicy="memory-disk"
            onLoad={(event) => {
              const { width, height } = event.source;
              if (natural && width > 0 && height > 0 && Number.isFinite(width / height)) {
                setDimensions({ uri, ratio: width / height });
              }
            }}
            onError={() => setFailedUri(uri)}
            style={{ width: '100%', height: '100%' }}
          />
        ) : (
          <View style={{ padding: 8, alignItems: 'center', gap: 8 }}>
            {(!small || !title) && (
              <Ionicons name="book-outline" size={24} color={tokens.colors.mutedText} />
            )}
            {title ? (
              <Text
                numberOfLines={small ? 2 : 3}
                style={[tokens.typography.caption, { color: tokens.colors.mutedText, textAlign: 'center' }]}
              >
                {title}
              </Text>
            ) : null}
          </View>
        )}
        {!small && hasImage && (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {/* Left binding hinge crease (装订折槽) */}
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                flexDirection: 'row',
              }}
            >
              <View style={{ width: 1.5, backgroundColor: isDark ? 'rgba(0,0,0,0.36)' : 'rgba(0,0,0,0.18)' }} />
              <View style={{ width: 1, backgroundColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.42)' }} />
              <View style={{ width: 1.5, backgroundColor: isDark ? 'rgba(0,0,0,0.20)' : 'rgba(0,0,0,0.10)' }} />
            </View>
            {/* Right dust-jacket crisp edge */}
            <View
              style={{
                position: 'absolute',
                right: 0,
                top: 0,
                bottom: 0,
                width: 1,
                backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.35)',
              }}
            />
            {/* Top overhead shelf LED micro-highlight */}
            <View
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 0,
                height: 1.5,
                backgroundColor: isDark ? 'rgba(255,244,224,0.18)' : 'rgba(255,255,255,0.42)',
              }}
            />
          </View>
        )}
      </View>
      {showBookmarkRibbon && (
        <View
          testID="book-bookmark-ribbon"
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: showPageEdge ? 13 : 10,
            bottom: -11,
            width: 12,
            zIndex: 10,
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.45,
            shadowRadius: 2.5,
            elevation: 6,
          }}
        >
          <View
            style={{
              width: 12,
              height: 10,
              backgroundColor: ribbonMain,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <View style={{ position: 'absolute', left: 3.5, width: 3.5, top: 0, bottom: 0, backgroundColor: ribbonSheen, opacity: 0.65 }} />
            <View style={{ position: 'absolute', right: 0, width: 2.5, top: 0, bottom: 0, backgroundColor: ribbonEdge, opacity: 0.55 }} />
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2.5, backgroundColor: 'rgba(0,0,0,0.30)' }} />
          </View>
          <View style={{ flexDirection: 'row', width: 12, height: 5 }}>
            <View
              style={{
                width: 0,
                height: 0,
                borderTopWidth: 5,
                borderTopColor: ribbonMain,
                borderRightWidth: 6,
                borderRightColor: 'transparent',
              }}
            />
            <View
              style={{
                width: 0,
                height: 0,
                borderTopWidth: 5,
                borderTopColor: ribbonEdge,
                borderLeftWidth: 6,
                borderLeftColor: 'transparent',
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../theme';
import { useCoverTone } from '../cover-tone';
import { BookCover } from './book-cover';
import { SmoothGradient, withAlpha } from './smooth-gradient';

// Reuse the local thumbnail, never decode a full comic page for decoration.
export function CoverBackdrop({ uri, radius }: { uri?: string | null; radius?: number }) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(uri);
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: tokens.colors.surface,
          overflow: 'hidden',
          borderRadius: radius ?? tokens.radius.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(29,28,34,0.06)',
        },
      ]}
    >
      {tone && <View style={[StyleSheet.absoluteFill, { backgroundColor: tone.color, opacity: isDark ? 0.16 : 0.10 }]} />}
      {uri?.startsWith('file://') && (
        <Image
          blurRadius={16}
          source={uri}
          recyclingKey={uri}
          contentFit="cover"
          cachePolicy="memory-disk"
          style={[StyleSheet.absoluteFill, { opacity: isDark ? 0.16 : 0.10 }]}
        />
      )}
      <SmoothGradient
        orientation="horizontal"
        colors={[
          withAlpha(tokens.colors.surface, isDark ? 0.18 : 0.12),
          withAlpha(tokens.colors.surface, isDark ? 0.84 : 0.82),
          tokens.colors.surface,
        ]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function FeaturedCover({
  uri,
  title,
  width,
  angle = '0deg',
}: {
  uri?: string | null;
  title: string;
  width: number;
  angle?: string;
}) {
  const { isDark } = useTheme();
  return (
    <View
      style={{
        width,
        aspectRatio: 0.7,
        transform: [{ rotate: angle }],
        shadowColor: '#000000',
        shadowOffset: { width: -2, height: 10 },
        shadowOpacity: isDark ? 0.62 : 0.24,
        shadowRadius: 16,
        elevation: isDark ? 6 : 8,
        backgroundColor: 'transparent',
        borderRadius: 2,
      }}
    >
      <BookCover uri={uri} title={title} coverFit="cover" pageEdge style={{ width }} />
    </View>
  );
}

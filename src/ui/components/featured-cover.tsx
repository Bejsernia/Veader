import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../theme';
import { BookCover } from './book-cover';

// Reuse the local thumbnail, never decode a full comic page for decoration.
export function CoverBackdrop({ uri, radius }: { uri?: string | null; radius?: number }) {
  const { tokens, isDark } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: tokens.colors.selectedContainer,
          overflow: 'hidden',
          borderRadius: radius ?? tokens.radius.xl,
        },
      ]}
    >
      {uri && (
        <Image
          source={uri}
          recyclingKey={uri}
          contentFit="cover"
          cachePolicy="memory-disk"
          style={[StyleSheet.absoluteFill, { opacity: isDark ? 0.11 : 0.08 }]}
        />
      )}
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
  const { tokens } = useTheme();
  return (
    <View
      style={{
        width,
        aspectRatio: 2 / 3,
        transform: [{ rotate: angle }],
        shadowColor: '#18102C',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.22,
        shadowRadius: 8,
        elevation: 7,
        backgroundColor: tokens.colors.surface,
        borderRadius: 6,
      }}
    >
      <BookCover uri={uri} title={title} coverFit="cover" style={{ width }} />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 3,
          width: 2,
          backgroundColor: 'rgba(0,0,0,0.14)',
          borderRightColor: 'rgba(255,255,255,0.4)',
          borderRightWidth: 1,
        }}
      />
    </View>
  );
}

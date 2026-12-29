import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../theme';
import { useCoverTone } from '../cover-tone';
import { BookCover } from './book-cover';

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
        },
      ]}
    >
      {tone && <View style={[StyleSheet.absoluteFill, {backgroundColor:tone.color,opacity:0.14}]} />}
      {uri?.startsWith('file://') && (
        <Image
          blurRadius={6}
          source={uri}
          recyclingKey={uri}
          contentFit="cover"
          cachePolicy="memory-disk"
          style={[StyleSheet.absoluteFill, { opacity: isDark ? 0.11 : 0.08 }]}
        />
      )}
      <View style={[StyleSheet.absoluteFill,{flexDirection:'row'}]}>
        {Array.from({length:12},(_,i)=><View key={i} style={{flex:1,backgroundColor:tokens.colors.surface,opacity:0.85*i/11}} />)}
      </View>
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
  const { tokens, isDark } = useTheme();
  return (
    <View
      style={{
        width,
        aspectRatio: 2 / 3,
        transform: [{ rotate: angle }],
        shadowColor: '#18102C',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: isDark ? 0.1 : 0.2,
        shadowRadius: 8,
        elevation: isDark ? 2 : 5,
        backgroundColor: tokens.colors.surface,
        borderRadius: 6,
      }}
    >
      <BookCover uri={uri} title={title} coverFit="cover" style={{ width }} />
    </View>
  );
}

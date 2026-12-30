import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React,{ useState } from 'react';
import { StyleProp,StyleSheet,Text,View,ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export function BookCover({ uri, title, style, natural = false, coverFit = 'contain' }: { uri?: string | null; title?: string; style?: StyleProp<ViewStyle>; natural?: boolean; coverFit?: 'contain' | 'cover' }) {
  const { tokens, isDark } = useTheme();
  const coverWidth = StyleSheet.flatten(style)?.width;
  const small = typeof coverWidth === 'number' && coverWidth < 64;
  const [failedUri, setFailedUri] = useState<string>();
  const [dimensions, setDimensions] = useState<{ uri: string; ratio: number }>();
  const ratio = natural && uri && failedUri !== uri && dimensions?.uri === uri ? dimensions.ratio : 0.7;
  const rimBorder = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(29,28,34,0.08)';
  return (
    <View
      accessible={false}
      style={[
        {
          aspectRatio: ratio,
          borderRadius: tokens.radius.sm,
          backgroundColor: tokens.colors.elevated,
        },
        !small && {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: isDark ? 0.34 : 0.14,
          shadowRadius: 9,
          elevation: isDark ? 3 : 4,
        },
        style,
      ]}
    >
      <View
        style={{
          width: '100%',
          height: '100%',
          borderRadius: tokens.radius.sm,
          backgroundColor: tokens.colors.elevated,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: !small && uri && failedUri !== uri ? StyleSheet.hairlineWidth : 0,
          borderColor: rimBorder,
        }}
      >
        {uri && failedUri !== uri ? <Image source={uri} recyclingKey={uri} contentFit={coverFit} cachePolicy="memory-disk" onLoad={event => { const { width, height } = event.source; if (natural && width > 0 && height > 0 && Number.isFinite(width / height)) setDimensions({ uri, ratio: width / height }); }} onError={() => setFailedUri(uri)} style={{ width: '100%', height: '100%' }} /> : <View style={{ padding: 8, alignItems: 'center', gap: 8 }}>{(!small || !title) && <Ionicons name="book-outline" size={24} color={tokens.colors.mutedText} />}{title ? <Text numberOfLines={small ? 2 : 3} style={[tokens.typography.caption, { color: tokens.colors.mutedText, textAlign: 'center' }]}>{title}</Text> : null}</View>}
        {!small && !!uri && failedUri !== uri && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={{ marginLeft: 3, width: 2, flex: 1, backgroundColor: isDark ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.12)',
            borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.38)' }} />
        </View>}
      </View>
    </View>
  );
}

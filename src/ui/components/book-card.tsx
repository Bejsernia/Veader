import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';
import { BookCover } from './book-cover';
import { PressableScale } from './pressable-scale';
import { ProgressBar } from './progress-bar';

type Props = {
  onLongPress?: () => void;
  naturalCover?: boolean;
  coverFit?: 'contain' | 'cover';
  title: string;
  author?: string;
  coverUri?: string | null;
  progress?: number;
  footer?: React.ReactNode;
  index?: number;
  onPress?: () => void;
};

export function BookCard({
  title,
  author,
  coverUri,
  progress,
  footer,
  onPress,
  onLongPress,
  naturalCover = false,
  coverFit = 'contain',
}: Props) {
  const { tokens } = useTheme();
  return (
    <View style={{ minWidth: 0, marginBottom: tokens.spacing.lg }}>
      <PressableScale
        cover
        scale={0.985}
        accessibilityRole="button"
        accessibilityLabel={title}
        onLongPress={onLongPress} onPress={onPress}
        disabled={!onPress}
        style={{ minWidth: 0 }}
      >
        <BookCover
          natural={naturalCover}
          coverFit={coverFit}
          uri={coverUri}
          title={title}
          style={{ width: '100%' }}
        />
        <Text
          numberOfLines={2}
          ellipsizeMode="tail"
          style={{ color: tokens.colors.text, ...tokens.typography.bookTitle, marginTop: tokens.spacing.sm }}
        >
          {title}
        </Text>
        {author ? (
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={{ color: tokens.colors.mutedText, ...tokens.typography.caption, marginTop: 2 }}
          >
            {author}
          </Text>
        ) : null}
        {progress !== undefined && (
          <View style={{ marginTop: 5 }}>
            <ProgressBar value={progress} color={tokens.colors.accent} height={2.5} />
          </View>
        )}
        {footer ? <View style={{ marginTop: tokens.spacing.xs }}>{footer}</View> : null}
      </PressableScale>
    </View>
  );
}

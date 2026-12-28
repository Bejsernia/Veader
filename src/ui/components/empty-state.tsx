import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from './button';

export function EmptyState({
  icon = 'library-outline',
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        width: '100%',
        alignItems: 'center',
        paddingHorizontal: tokens.spacing.xl,
        paddingVertical: tokens.spacing.xxl,
        gap: tokens.spacing.md,
      }}
    >
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: tokens.radius.xl,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.colors.selectedContainer,
        }}
      >
        <Ionicons name={icon} size={36} color={tokens.colors.primary} />
      </View>
      <Text style={{ color: tokens.colors.text, ...tokens.typography.sectionTitle, textAlign: 'center' }}>
        {title}
      </Text>
      {description ? (
        <Text
          selectable
          style={{ color: tokens.colors.mutedText, ...tokens.typography.body, textAlign: 'center' }}
        >
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          style={{ alignSelf: 'stretch', marginTop: tokens.spacing.sm }}
        />
      ) : null}
    </View>
  );
}

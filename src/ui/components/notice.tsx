import React from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../theme';

export function Notice({ message, error = false }: { message: string; error?: boolean }) {
  const { tokens } = useTheme();
  if (!message) return null;
  const color = error ? tokens.colors.danger : tokens.colors.success;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginVertical: 12,
        padding: 12,
        borderRadius: tokens.radius.md,
        backgroundColor: error ? tokens.colors.dangerContainer : tokens.colors.surface,
      }}
    >
      <Ionicons name={error ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={21} color={color} />
      <Text accessibilityLiveRegion="polite" style={[tokens.typography.supporting, { flex: 1, color }]}>
        {message}
      </Text>
    </View>
  );
}

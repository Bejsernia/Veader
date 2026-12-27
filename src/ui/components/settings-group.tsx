import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';

export function SettingsGroup({ children }: { children: React.ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        backgroundColor: tokens.colors.surface,
        borderRadius: tokens.radius.group,
        paddingHorizontal: 16,
        paddingVertical: 2,
        marginBottom: 12,
      }}
    >
      {children}
    </View>
  );
}

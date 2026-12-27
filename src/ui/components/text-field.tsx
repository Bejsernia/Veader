import React from 'react';
import { Text, TextInput, TextInputProps, View } from 'react-native';
import { useTheme } from '../theme';

export function TextField({
  label,
  hideLabel = false,
  error,
  style,
  ...props
}: TextInputProps & { label: string; hideLabel?: boolean; error?: string }) {
  const { tokens } = useTheme();
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={{ gap: 8, marginBottom: hideLabel ? 0 : tokens.spacing.lg }}>
      {!hideLabel && <Text style={[tokens.typography.label, { color: tokens.colors.text }]}>{label}</Text>}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={tokens.colors.mutedText}
        selectionColor={tokens.colors.primary}
        {...props}
        onFocus={(event) => {
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          props.onBlur?.(event);
        }}
        style={[
          tokens.typography.body,
          {
            minHeight: 48,
            paddingHorizontal: 12,
            paddingVertical: 12,
            borderRadius: tokens.radius.md,
            backgroundColor: tokens.colors.elevated,
            color: tokens.colors.text,
            borderWidth: 1,
            borderColor: error
              ? tokens.colors.danger
              : focused
                ? tokens.colors.primary
                : tokens.colors.divider,
          },
          style,
        ]}
      />
      {error && (
        <Text
          accessibilityLiveRegion="polite"
          style={[tokens.typography.caption, { color: tokens.colors.danger }]}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

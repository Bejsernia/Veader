import React from 'react';
import { StyleProp, Text, View, ViewStyle, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { IconButton } from './icon-button';

export function ScreenHeader({
  title,
  subtitle,
  primary = false,
  back,
  trailing,
  style,
}: {
  title: string;
  primary?: boolean;
  subtitle?: string;
  back?: () => void;
  trailing?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { tokens } = useTheme();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  return (
    <View style={[{ marginBottom: wide ? 8 : tokens.spacing.lg }, style]}>
      {back ? (
        <>
          <View
            style={{
              minHeight: 48,
              marginHorizontal: -12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <IconButton name="chevron-back" label="返回" onPress={back} />
            {wide && !!title && (
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={[tokens.typography.workTitle, { flex: 1, color: tokens.colors.text }]}
              >
                {title}
              </Text>
            )}
            {trailing}
          </View>
          {!wide && !!title && (
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={1.65}
              numberOfLines={2}
              style={[
                tokens.typography.pageTitle,
                { color: tokens.colors.text, marginTop: tokens.spacing.sm },
              ]}
            >
              {title}
            </Text>
          )}
        </>
      ) : (
        <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm }}>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={[
              primary ? tokens.typography.display : tokens.typography.workTitle,
              { flex: 1, color: tokens.colors.text },
            ]}
          >
            {title}
          </Text>
          {trailing && <View style={{ marginRight: primary ? -12 : -6 }}>{trailing}</View>}
        </View>
      )}
      {subtitle && (
        <Text
          style={[
            tokens.typography.supporting,
            { color: tokens.colors.mutedText, marginTop: tokens.spacing.sm },
          ]}
        >
          {subtitle}
        </Text>
      )}
    </View>
  );
}

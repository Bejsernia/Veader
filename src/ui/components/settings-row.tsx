import { PressableScale } from './pressable-scale';
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleProp, Text, TextStyle, useWindowDimensions, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';

type Props = {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  value?: string;
  control?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
};

export function SettingsRow({ icon, title, description, value, control, onPress, style, titleStyle }: Props) {
  const { tokens } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stackValue = !!value && Math.min(width, 520) / fontScale < 260;
  const content = (
    <View
      style={[
        {
          minHeight: description ? 76 : 56,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.spacing.md,
          paddingVertical: description || stackValue ? 12 : 4,
        },
        style,
      ]}
    >
      {icon ? (
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: tokens.radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'transparent',
          }}
        >
          {icon}
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={[{ color: tokens.colors.text, ...tokens.typography.row }, titleStyle]}>
          {title}
        </Text>
        {description ? (
          <Text
            numberOfLines={3}
            style={{ color: tokens.colors.mutedText, ...tokens.typography.supporting, marginTop: 2 }}
          >
            {description}
          </Text>
        ) : null}
        {stackValue && (
          <Text style={{ color: tokens.colors.mutedText, ...tokens.typography.supporting, marginTop: 2 }}>
            {value}
          </Text>
        )}
      </View>
      {value && !stackValue ? (
        <Text
          numberOfLines={2}
          ellipsizeMode="tail"
          style={{
            maxWidth: '35%',
            color: tokens.colors.mutedText,
            ...tokens.typography.supporting,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'right',
          }}
        >
          {value}
        </Text>
      ) : null}
      {control ??
        (onPress ? (
          <Ionicons
            name="chevron-forward"
            size={16}
            style={{ opacity: 0.72, marginLeft: -6 }}
            color={tokens.colors.mutedText}
          />
        ) : null)}
    </View>
  );
  return onPress ? (
    <PressableScale
      scale={0.99}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={value ? { text: value } : undefined}
      onPress={onPress}
    >
      {content}
    </PressableScale>
  ) : (
    content
  );
}

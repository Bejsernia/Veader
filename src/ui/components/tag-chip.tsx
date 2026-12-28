import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';
import { IconButton } from './icon-button';
import { PressableScale } from './pressable-scale';

export function TagChip({
  label,
  author = false,
  selected = false,
  onPress,
  onRemove,
  locked = false,
  link = false,
}: {
  label: string;
  author?: boolean;
  selected?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
  locked?: boolean;
  link?: boolean;
}) {
  const { tokens } = useTheme();
  const foreground = link ? tokens.colors.accentText : selected ? tokens.colors.onSelectedContainer : tokens.colors.mutedText;
  const content = (
    <>
      <Ionicons name={author ? 'person-outline' : 'pricetag-outline'} size={16} color={foreground} />
      <Text numberOfLines={2} style={[tokens.typography.caption, { color: foreground, flexShrink: 1 }]}>
        {label}
      </Text>
      {locked && <Ionicons name="lock-closed-outline" size={12} color={foreground} />}
    </>
  );
  const style = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: 10,
    minHeight: onPress || onRemove ? 48 : 32,
    maxWidth: '100%' as const,
    borderRadius: tokens.radius.pill,
    backgroundColor: link ? tokens.colors.accentSurface : selected ? tokens.colors.selectedContainer : tokens.colors.elevated,
  };
  if (onPress)
    return (
      <PressableScale
        accessibilityRole={link ? 'button' : 'checkbox'}
        accessibilityLabel={label}
        accessibilityState={link ? undefined : { checked: selected }}
        onPress={onPress}
        style={[style, { borderWidth: 1, borderColor: selected ? tokens.colors.primary : 'transparent' }]}
      >
        {content}
      </PressableScale>
    );
  return (
    <View style={style}>
      {content}
      {onRemove && <IconButton name="close" label={'删除标签' + label} onPress={onRemove} />}
    </View>
  );
}

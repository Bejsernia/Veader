import { PressableScale } from './pressable-scale';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../theme';
import { FloatingPanel, useMenuAnchor, MenuHeader } from './floating-panel';
import { SettingsRow } from './settings-row';

/** Native-sized choice row; callers retain preference ownership. */
export function ChoiceField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const { ref, anchor, show, close } = useMenuAnchor();
  const { tokens } = useTheme();
  return (
    <View ref={ref} collapsable={false}>
      <SettingsRow
        title={label}
        value={options.find((option) => option.value === value)?.label}
        onPress={show}
      />
      <FloatingPanel visible={!!anchor} anchor={anchor} onClose={close}>
        <MenuHeader title={label} onClose={close} />
        <ScrollView style={{ flexShrink: 1 }}>
          {options.map((option) => (
            <PressableScale
              scale={0.99}
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={label + '：' + option.label}
              accessibilityState={{ checked: option.value === value }}
              onPress={() => {
                onChange(option.value);
                close();
              }}
            >
              <View
                style={{
                  minHeight: 48,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  backgroundColor: value === option.value ? tokens.colors.selectedContainer : undefined,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 16,
                  paddingVertical: 12,
                }}
              >
                <Text
                  style={[
                    tokens.typography.row,
                    {
                      flex: 1,
                      color: option.value === value ? tokens.colors.onSelectedContainer : tokens.colors.text,
                    },
                  ]}
                >
                  {option.label}
                </Text>
                {option.value === value && (
                  <Ionicons name="checkmark" size={19} color={tokens.colors.primary} />
                )}
              </View>
            </PressableScale>
          ))}
        </ScrollView>
      </FloatingPanel>
    </View>
  );
}

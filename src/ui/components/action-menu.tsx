import React from 'react';
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FloatingPanel, useMenuAnchor, MenuHeader } from './floating-panel';
import { IconButton } from './icon-button';

import { SettingsRow } from './settings-row';
import { useTheme } from '../theme';

type Action = { title: string; icon: keyof typeof Ionicons.glyphMap; run?: () => void; danger?: boolean };
export function ActionMenu({ label, title, actions }: { label?: string; title: string; actions: Action[] }) {
  const { tokens } = useTheme();
  const { ref, anchor, show, close } = useMenuAnchor();
  return (
    <View ref={ref} collapsable={false}>
      <IconButton name="ellipsis-horizontal" label={label ?? title} onPress={show} />
      <FloatingPanel visible={!!anchor} anchor={anchor} onClose={close}>
        <MenuHeader title={title} onClose={close} />
        <ScrollView style={{ flexShrink: 1 }}>
          {actions.map(({ title, icon, run, danger }) => {
            const color = danger ? tokens.colors.danger : run ? tokens.colors.text : tokens.colors.mutedText;
            return (
              <SettingsRow
                key={title}
                title={title}
                titleStyle={{ color }}
                style={{ minHeight: 48, paddingHorizontal: 8 }}
                icon={<Ionicons name={icon} size={21} color={color} />}
                onPress={
                  run
                    ? () => {
                        close();
                        run();
                      }
                    : undefined
                }
                control={false}
              />
            );
          })}
        </ScrollView>
      </FloatingPanel>
    </View>
  );
}

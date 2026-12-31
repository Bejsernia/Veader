import Ionicons from '@expo/vector-icons/Ionicons';
import { SmoothGradient, withAlpha } from './smooth-gradient';
import React from 'react';
import { useTabLayout } from '../tab-layout';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { PressableScale } from './pressable-scale';

export type BottomTab = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon?: keyof typeof Ionicons.glyphMap;
};
type Props = { tabs: BottomTab[]; value: string; onChange: (key: string) => void };

export function BottomTabBar({ tabs, value, onChange }: Props) {
  const { tokens, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { rail, railWidth, bottomSpace, fontScale } = useTabLayout();
  // Android adjustResize can shrink the root without changing the window dimensions.
  const [railHeight, setRailHeight] = React.useState(Infinity);
  const requiredHeight = tabs.length * (36 + 18 * fontScale) + 16 + insets.bottom;
  const hideTabs = rail && railHeight < requiredHeight;
  const borderColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(29,28,34,0.07)';
  return (
    <>
      {!rail && !hideTabs && (
        <SmoothGradient
          orientation="vertical"
          colors={[withAlpha(tokens.colors.background, 0), withAlpha(tokens.colors.background, 0.94)]}
          style={{ position: 'absolute', left: 0, right: 0, bottom: bottomSpace, height: 14 }}
        />
      )}
      <View
        onLayout={rail ? (event) => setRailHeight(event.nativeEvent.layout.height) : undefined}
        style={{
          position: 'absolute',
          left: 0,
          top: rail ? 0 : undefined,
          bottom: 0,
          width: rail ? railWidth : '100%',
          height: rail ? undefined : bottomSpace,
          alignSelf: 'stretch',
          overflow: 'hidden',
          borderTopWidth: rail ? 0 : 0.5,
          borderRightWidth: rail ? 0.5 : 0,
          borderRightColor: borderColor,
          borderTopColor: borderColor,
          backgroundColor: hideTabs
            ? 'transparent'
            : withAlpha(tokens.colors.background, isDark ? 0.94 : 0.96),
        }}
      >
        {!hideTabs && (
          <View
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              flexDirection: rail ? 'column' : 'row',
              paddingTop: rail ? tokens.spacing.sm : 6,
              paddingBottom: Math.max(insets.bottom, 6),
            }}
          >
            {tabs.map((tab) => {
              const active = tab.key === value;
              const tint = active ? tokens.colors.accent : tokens.colors.mutedText;
              return (
                <View key={tab.key} style={{ flex: 1, minWidth: 0, alignSelf: 'stretch' }}>
                  <PressableScale
                    scale={0.94}
                    accessibilityRole="tab"
                    accessibilityLabel={tab.label}
                    accessibilityState={{ selected: active }}
                    onPress={() => onChange(tab.key)}
                    style={{
                      flex: 1,
                      width: '100%',
                      minWidth: 0,
                      minHeight: 44,
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 2,
                    }}
                  >
                    <View
                      style={{
                        width: 14,
                        height: 2.5,
                        borderRadius: 2,
                        marginBottom: 1,
                        backgroundColor: active ? tokens.colors.accent : 'transparent',
                      }}
                    />
                    <Ionicons
                      name={active ? (tab.activeIcon ?? tab.icon) : tab.icon}
                      size={21}
                      color={tint}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        alignSelf: 'stretch',
                        textAlign: 'center',
                        color: tint,
                        fontSize: 10.5,
                        lineHeight: 14,
                        fontWeight: active ? '600' : '400',
                      }}
                    >
                      {tab.label}
                    </Text>
                  </PressableScale>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </>
  );
}

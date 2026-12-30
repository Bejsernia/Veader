import { Toggle } from '../../ui/components/toggle';
import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import type { ReaderPreferences } from '../../preferences';
import { ChoiceField } from '../../ui/components/choice-field';
import { SectionHeader } from '../../ui/components/section-header';
import { SettingsGroup } from '../../ui/components/settings-group';
import { SettingsRow } from '../../ui/components/settings-row';

export function ReaderSettingsFields({
  value,
  onChange,
}: {
  value: ReaderPreferences;
  onChange: (patch: ReaderPreferences) => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height && width >= 700 && fontScale <= 1.3;
  const direction = value.readingDirection ?? 'ltr';
  const toggles: {
    key: 'crop' | 'tapZones' | 'doubleTapZoom' | 'dark' | 'notch' | 'volume';
    label: string;
    fallback: boolean;
  }[] = [
    { key: 'crop', label: '自动裁切白边', fallback: false },
    { key: 'tapZones', label: '点击区域翻页', fallback: true },
    { key: 'doubleTapZoom', label: '双击缩放', fallback: true },
    { key: 'dark', label: '黑色阅读背景', fallback: true },
    { key: 'notch', label: '刘海区域显示内容', fallback: false },
    { key: 'volume', label: '音量键翻页', fallback: true },
  ];
  const help: Partial<Record<keyof ReaderPreferences, string>> = {
    crop: '自动去除漫画页四周的空白',
    doubleTapZoom: '关闭后单击翻页零延迟，仍可双指捏合缩放',
    notch: '将画面延伸到前置摄像头区域',
    volume: '音量上键返回上一页，下键前往下一页',
    tapZones:
      direction === 'vertical'
        ? '轻点上方返回，下方前进，中间打开菜单'
        : direction === 'rtl'
          ? '轻点左侧前进，右侧返回，中间打开菜单'
          : '轻点右侧前进，左侧返回，中间打开菜单',
  };
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 16 : 0 }}>
      <View style={{ flex: wide ? 1 : undefined }}>
        <SectionHeader compact title="阅读方式" />
        <SettingsGroup>
          <ChoiceField
            label="阅读方向"
            value={direction}
            options={[
              { value: 'ltr', label: '从左到右' },
              { value: 'rtl', label: '从右到左' },
              { value: 'vertical', label: '从上到下' },
            ]}
            onChange={(readingDirection) => onChange({ readingDirection })}
          />

          <ChoiceField
            label="翻页效果"
            value={value.smooth !== false ? 'smooth' : 'direct'}
            options={[
              { value: 'direct', label: '直接翻页' },
              { value: 'smooth', label: '平滑翻页' },
            ]}
            onChange={(v) => onChange({ smooth: v === 'smooth' })}
          />
          <ChoiceField
            label="页面布局"
            value={value.pageMode ?? 'single'}
            options={[
              { value: 'single', label: '单页' },
              { value: 'double', label: '双页' },
            ]}
            onChange={(pageMode) => onChange({ pageMode })}
          />
          {value.pageMode === 'double' && (
            <SettingsRow
              title="封面单独成页"
              description="开启为 1 | 2-3 | 4-5，关闭为 1-2 | 3-4"
              control={
                <Toggle
                  accessibilityLabel="封面单独成页"
                  value={value.doubleCoverSolo ?? true}
                  onValueChange={doubleCoverSolo => onChange({ doubleCoverSolo })}
                />
              }
            />
          )}
          {value.pageMode === 'double' && (
            <ChoiceField
              label="双页顺序"
              value={value.doubleOrder ?? 'natural'}
              options={[
                { value: 'natural', label: '阅读顺序' },
                { value: 'reverse', label: '反转顺序' },
              ]}
              onChange={(doubleOrder) => onChange({ doubleOrder })}
            />
          )}
        </SettingsGroup>
      </View>
      <View style={{ flex: wide ? 1 : undefined }}>
        {(['页面显示', '操作方式'] as const).map((group) => (
          <View key={group}>
            <SectionHeader compact title={group} />
            <SettingsGroup>
              {toggles
                .filter(({ key }) =>
                  group === '页面显示'
                    ? ['crop', 'dark', 'notch'].includes(key)
                    : ['tapZones', 'doubleTapZoom', 'volume'].includes(key),
                )
                .map(({ key, label, fallback }) => (
                  <SettingsRow
                    key={key}
                    title={label}
                    description={help[key]}
                    control={
                      <Toggle
                        accessibilityLabel={label}
                        value={value[key] ?? fallback}
                        onValueChange={(v) => onChange({ [key]: v })}
                      />
                    }
                  />
                ))}
            </SettingsGroup>
          </View>
        ))}
      </View>
    </View>
  );
}

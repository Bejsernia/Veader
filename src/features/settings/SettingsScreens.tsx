import { Toggle } from '../../ui/components/toggle';
import { OfflineStorage } from '../library/offline-controls';
import { Notice } from '../../ui/components/notice';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { palettes, Palette } from '../../palettes';
import type { AppScreen } from '../../app/navigation';
import { formatCacheSize } from '../../cache';
import { CacheBreakdown, CacheKind, cacheManager } from '../../data/cache-manager';
import { readerSettingsRepository } from '../../data/reader-settings-repository';
import type { ReaderPreferences } from '../../preferences';
import type { ThemeMode } from '../../preferences';
import { loadAutoBangumi, saveAutoBangumi, loadBangumiLanguage, saveBangumiLanguage, type BangumiLanguage } from '../../preferences';
import { ChoiceField } from '../../ui/components/choice-field';
import { Button } from '../../ui/components/button';
import { IconButton } from '../../ui/components/icon-button';
import { Screen } from '../../ui/components/screen';
import { ScreenHeader } from '../../ui/components/screen-header';
import { SectionHeader } from '../../ui/components/section-header';
import { SettingsGroup } from '../../ui/components/settings-group';
import { SettingsRow } from '../../ui/components/settings-row';
import { TextField } from '../../ui/components/text-field';

import { PressableScale } from '../../ui/components/pressable-scale';
import { themeFor, useTheme } from '../../ui/theme';
import { ShelfAppearanceControls } from '../library/ShelfComponents';
import { ReaderSettingsFields } from '../reader/ReaderSettingsFields';

const modeNames = { system: '跟随系统', light: '浅色', dark: '深色' };
const destinations = [
  {
    screen: 'appearance',
    title: '外观与配色',
    icon: 'color-palette',
    color: '#7957E5',
    terms: '颜色 强调色 橙色 绿色 显示 深色 浅色 主题 跟随系统',
  },
  {
    screen: 'readerSettings',
    title: '阅读设置',
    icon: 'book',
    color: '#377CF4',
    terms: '阅读方向 翻页 页面布局 裁切 操作 音量键 双页 背景',
  },
  {
    screen: 'sources',
    title: '漫画源',
    icon: 'folder',
    color: '#EB9228',
    terms: '添加 本地 远程 目录 文件夹 FTP SMB WebDAV',
  },
  { screen: 'workMatching', title: '作品匹配', icon: 'search', color: '#6578D8', terms: 'bangumi 自动匹配 元数据 作品信息 刮削 搜索语言 中文 日文' },
  { screen: 'cache', title: '缓存', icon: 'layers', color: '#20A78F', terms: '存储 清理 空间 额度' },
  { screen: 'about', title: 'Veader', icon: 'information', color: '#8492A7', terms: '关于 版本 GitHub 作者' },
] as const;

export function Me({ navigate }: { navigate: (screen: AppScreen) => void }) {
  const { mode, setMode, tokens } = useTheme();
  const [query, setQuery] = useState('');
  const { width, height } = useWindowDimensions();
  const [availableHeight, setAvailableHeight] = useState(height);
  const short = width > height && availableHeight < 300;
  const nextMode: ThemeMode = mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system';
  const modeIcons = {
    system: 'phone-portrait-outline',
    light: 'sunny-outline',
    dark: 'moon-outline',
  } as const;
  const term = query.trim().toLowerCase();
  const matches = destinations.filter((item) => (item.title + ' ' + item.terms).toLowerCase().includes(term));
  const groups = term
    ? [matches]
    : [destinations.slice(0, 2), destinations.slice(2, 5), destinations.slice(5)];
  return (
    <Screen
      safeArea={false}
      scroll
      scrollProps={{ onLayout: (event) => setAvailableHeight(event.nativeEvent.layout.height) }}
      contentStyle={{ paddingHorizontal: 14 }}
    >
      {!short && (
        <ScreenHeader
          primary
          style={{ marginHorizontal: 14, marginTop: 10, marginBottom: 10 }}
          title="设置"
          trailing={
            <IconButton
              name={modeIcons[mode]}
              label={`当前${modeNames[mode]}外观，切换为${modeNames[nextMode]}`}
              onPress={() => setMode(nextMode)}
            />
          }
        />
      )}
      <View
        style={{
          backgroundColor: tokens.colors.surface,
          borderRadius: 27,
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 48,
          paddingLeft: 16,
          marginBottom: 14,
          gap: 9,
        }}
      >
        <Ionicons name="search-outline" size={20} color={tokens.colors.mutedText} />
        <TextInput
          accessibilityLabel="搜索设置"
          placeholder="搜索设置项"
          value={query}
          onChangeText={setQuery}
          placeholderTextColor={tokens.colors.mutedText}
          selectionColor={tokens.colors.primary}
          returnKeyType="search"
          style={[
            tokens.typography.body,
            { color: tokens.colors.text, flex: 1, minHeight: 48, paddingVertical: 8 },
          ]}
        />
        {!!query && <IconButton name="close-circle" label="清除搜索" onPress={() => setQuery('')} />}
      </View>
      {groups.map((group) =>
        group.length ? (
          <SettingsGroup key={group[0]!.screen}>
            {group.map((item) => (
              <SettingsRow
                key={item.screen}
                title={item.title}
                value={
                  item.screen === 'appearance'
                    ? modeNames[mode]
                    : item.screen === 'about'
                      ? Constants.expoConfig?.version
                      : undefined
                }
                icon={
                  <View
                    style={{
                      width: 29,
                      height: 29,
                      borderRadius: 9,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: item.color,
                    }}
                  >
                    <Ionicons name={item.icon} color="#FFFFFF" size={19} />
                  </View>
                }
                onPress={() => navigate(item.screen)}
              />
            ))}
          </SettingsGroup>
        ) : null,
      )}
      {!matches.length && (
        <Text
          style={[
            tokens.typography.body,
            { color: tokens.colors.mutedText, textAlign: 'center', marginTop: 36 },
          ]}
        >
          没有匹配的设置项
        </Text>
      )}
    </Screen>
  );
}

function WorkMatchingPage({ back }: { back: () => void }) {
  const { tokens } = useTheme();
  const [values, setValues] = useState<{ auto: boolean; language: BangumiLanguage }>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([loadAutoBangumi(), loadBangumiLanguage()]).then(([auto, language]) => {
      if (active) setValues({ auto, language });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const changeAutoMatch = async (auto: boolean) => {
    setSaving(true);
    try {
      await saveAutoBangumi(auto);
      setValues(previous => previous && { ...previous, auto });
    } catch {
      Alert.alert('设置保存失败', '请稍后重试');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 14, maxWidth: 640 }}>
      <ScreenHeader title="作品匹配" back={back} style={{ marginHorizontal: 14, marginBottom: 20 }} />
      <SectionHeader title="Bangumi" />
      {values ? (
        <SettingsGroup>
          <SettingsRow title="自动匹配" description="联网查询作品名，应用作者、封面、简介、标签和卷册，保留手动封面。"
            control={<Toggle accent accessibilityLabel="Bangumi 自动匹配" value={values.auto}
              disabled={saving} onValueChange={changeAutoMatch} />}
          />
          <ChoiceField label="搜索语言" value={values.language}
            options={[{ value: 'system', label: '跟随系统' }, { value: 'zh', label: '中文优先' }, { value: 'ja', label: '日文优先' }]}
            onChange={language => {
              void saveBangumiLanguage(language).then(() => setValues(previous => previous && { ...previous, language }))
                .catch(() => Alert.alert('设置保存失败', '请稍后重试'));
            }}
          />
        </SettingsGroup>
      ) : failed ? <Notice error message="设置读取失败，请返回后重试" /> :
        <ActivityIndicator accessibilityLabel="正在加载匹配设置" color={tokens.colors.primary} style={{ padding: 32 }} />}
    </Screen>
  );
}

export function AppearancePage({ back }: { back: () => void }) {
  const { tokens, mode, isDark, setMode, palette, setPalette } = useTheme();
  const { width, height } = useWindowDimensions();
  const wide = width > height && width >= 640;
  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 14, maxWidth: wide ? 760 : 640 }}>
      <ScreenHeader
        title="外观与配色"
        back={back}
        style={{ marginHorizontal: 14, marginBottom: wide ? 12 : 24 }}
      />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 24 : 12 }}>
        <View
          style={{
            flex: wide ? 1 : undefined,
            flexDirection: 'row',
            gap: 12,
            paddingHorizontal: 4,
            marginBottom: 12,
          }}
        >
          {(['light', 'dark'] as const).map((option) => {
            const active = (isDark ? 'dark' : 'light') === option;
            const light = option === 'light';
            return (
              <PressableScale
                key={option}
                accessibilityRole="radio"
                accessibilityLabel={modeNames[option] + '模式'}
                accessibilityState={{ checked: active }}
                onPress={() => setMode(option)}
                style={{ flex: 1, gap: 9, alignItems: 'center' }}
              >
                <View
                  style={{
                    padding: 3,
                    width: '100%',
                    maxWidth: wide ? 132 : 225,
                    borderRadius: 24,
                    borderWidth: 2.5,
                    borderColor: active ? tokens.colors.primary : 'transparent',
                  }}
                >
                  <View
                    style={{
                      aspectRatio: 1.16,
                      borderRadius: 18,
                      overflow: 'hidden',
                      backgroundColor: tokens.colors.primary,
                      justifyContent: 'center',
                      paddingHorizontal: '8%',
                      gap: 8,
                    }}
                  >
                    <View
                      pointerEvents="none"
                      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
                    >
                      {Array.from({ length: 32 }, (_, i) => (
                        <View
                          key={i}
                          style={{
                            flex: 1,
                            backgroundColor: tokens.colors.selectedContainer,
                            opacity: i / 52,
                          }}
                        />
                      ))}
                    </View>
                    {[0, 1].map((i) => (
                      <View
                        key={i}
                        style={{
                          backgroundColor: light ? 'rgba(255,255,255,0.43)' : 'rgba(26,21,58,0.58)',
                          height: '28%',
                          paddingHorizontal: '10%',
                          justifyContent: 'center',
                          gap: 5,
                          borderRadius: 10,
                        }}
                      >
                        {[i ? '58%' : '86%', i ? '84%' : '54%'].map((w) => (
                          <View
                            key={w}
                            style={{
                              height: 5,
                              borderRadius: 3,
                              width: w as `${number}%`,
                              backgroundColor: light ? tokens.colors.onSelectedContainer : '#ECEBF3',
                            }}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                </View>
                <Text
                  style={[
                    tokens.typography.row,
                    { color: active ? tokens.colors.primary : tokens.colors.text },
                  ]}
                >
                  {modeNames[option]}模式
                </Text>
              </PressableScale>
            );
          })}
        </View>
        <View style={{ flex: wide ? 1 : undefined }}>
          <SettingsGroup>
            <SettingsRow
              title="跟随系统"
              control={
                <Toggle
                  accessibilityLabel="跟随系统"
                  value={mode === 'system'}
                  onValueChange={(enabled) => setMode(enabled ? 'system' : isDark ? 'dark' : 'light')}
                />
              }
            />
          </SettingsGroup>
          <SettingsGroup>
            <View style={{ paddingVertical: 14, gap: 12 }}>
              <Text style={[tokens.typography.label, { color: tokens.colors.text }]}>主题配色</Text>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  rowGap: 10,
                }}
              >
                {(Object.keys(palettes) as Palette[]).map((id) => {
                  const selected = palette === id;
                  const { primary, accent } = themeFor(isDark, id).colors;
                  return (
                    <PressableScale
                      key={id}
                      accessibilityRole="radio"
                      accessibilityLabel={palettes[id].label}
                      accessibilityState={{ checked: selected }}
                      onPress={() => setPalette(id)}
                      style={{
                        width: 48,
                        height: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 24,
                        borderWidth: 2,
                        borderColor: selected ? primary : 'transparent',
                      }}
                    >
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          overflow: 'hidden',
                          flexDirection: 'row',
                        }}
                      >
                        <View style={{ flex: 1, backgroundColor: primary }} />
                        <View style={{ flex: 1, backgroundColor: accent }} />
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          </SettingsGroup>
          <SectionHeader title="书架陈列" />
          <ShelfAppearanceControls />
        </View>
      </View>
    </Screen>
  );
}

export function ReaderSettingsPage({ back }: { back: () => void }) {
  const { tokens } = useTheme();
  const { width, height } = useWindowDimensions();
  const [settings, setSettings] = useState<ReaderPreferences>();
  const [error, setError] = useState('');
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    readerSettingsRepository
      .loadGlobal()
      .then((value) => {
        if (active) setSettings(value);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, []);
  const update = (patch: ReaderPreferences) => {
    setSettings((current) => ({ ...current, ...patch }));
    writes.current = writes.current
      .then(() => readerSettingsRepository.saveGlobal(patch))
      .then(() => setError(''))
      .catch((reason) => setError(String(reason)));
  };
  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 14, maxWidth: width > height ? 820 : 640 }}>
      <ScreenHeader
        style={{ marginHorizontal: 12, marginBottom: 2 }}
        title="全局阅读设置"
        back={back}
        subtitle="这些设置作为每本书的默认值，书内的单独设置优先。"
      />
      <Notice message={error} error />
      {settings ? (
        <ReaderSettingsFields value={settings} onChange={update} />
      ) : (
        <ActivityIndicator color={tokens.colors.primary} />
      )}
    </Screen>
  );
}

export function CacheSettings({ back }: { back: () => void }) {
  const { tokens } = useTheme();
  const [usage, setUsage] = useState<CacheBreakdown>();
  const [pageLimit, setPageLimit] = useState('');
  const [thumbnailLimit, setThumbnailLimit] = useState('');
  const [sourceLimit, setSourceLimit] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const refresh = async () => {
    const next = await cacheManager.getBreakdown();
    if (mounted.current) setUsage(next);
  };
  useEffect(() => {
    mounted.current = true;
    Promise.all([refresh(), cacheManager.getPageLimitMb(), cacheManager.getThumbnailLimitMb(), cacheManager.getSourceLimitMb()])
      .then(([, page, thumb, source]) => {
        if (mounted.current) {
          setPageLimit(String(page));
          setThumbnailLimit(String(thumb));
          setSourceLimit(String(source));
          setReady(true);
        }
      })
      .catch((reason) => {
        if (mounted.current) setError(String(reason));
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh().catch((reason) => setError(String(reason)));
    });
    return () => {
      mounted.current = false;
      sub.remove();
    };
  }, []);
  const valid = (s: string, min: number, max: number) =>
    /^\d+$/.test(s) && Number(s) >= min && Number(s) <= max;
  const pageError = ready && !valid(pageLimit, 16, 4096) ? '请输入 16–4096 MB 的整数' : undefined;
  const thumbError = ready && !valid(thumbnailLimit, 32, 2048) ? '请输入 32–2048 MB 的整数' : undefined;
  const sourceError = ready && !valid(sourceLimit, 128, 8192) ? '请输入 128–8192 MB 的整数' : undefined;
  const run = async (work: () => Promise<unknown>, success: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      await refresh();
      setMessage(success);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      await cacheManager.setPageLimitMb(Number(pageLimit));
      await cacheManager.setThumbnailLimitMb(Number(thumbnailLimit));
      await cacheManager.setSourceLimitMb(Number(sourceLimit));
    }, '缓存上限已保存');
  const clear = (kind: CacheKind) => run(() => cacheManager.clear(kind), '清理完成；正在使用的文件会保留。');
  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 14 }}>
      <ScreenHeader style={{ marginHorizontal: 16 }} title="缓存" back={back} />
        <SettingsGroup><OfflineStorage /></SettingsGroup>
      <SettingsGroup>
        <View style={{ paddingTop: 16, paddingBottom: 12, gap: 6 }}>
          <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText }]}>总占用</Text>
          <Text
            style={[tokens.typography.display, { color: tokens.colors.text, fontVariant: ['tabular-nums'] }]}
          >
            {usage ? formatCacheSize(usage.total) : '计算中…'}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              height: 8,
              marginTop: 8,
              backgroundColor: usage?.total ? tokens.colors.mutedText : tokens.colors.divider,
              borderRadius: 4,
              overflow: 'hidden',
            }}
          >
            {usage && usage.total > 0 && (
              <>
                <View
                  style={{
                    width: `${(usage.page / usage.total) * 100}%`,
                    backgroundColor: tokens.colors.primary,
                  }}
                />
                <View
                  style={{
                    width: `${((usage.thumbnail ?? 0) / usage.total) * 100}%`,
                    backgroundColor: '#3BA1EE',
                  }}
                />
                <View
                  style={{
                    width: `${(usage.source / usage.total) * 100}%`,
                    backgroundColor: tokens.colors.accent,
                  }}
                />
              </>
            )}
          </View>
        </View>
        <View style={{ gap: 12, paddingTop: 8, paddingBottom: 16 }}>
          {(
            [
              ['页面缓存', usage?.page, tokens.colors.primary],
              ['缩略图缓存', usage?.thumbnail, '#3BA1EE'],
              ['远程源文件', usage?.source, tokens.colors.accent],
              [
                '其他临时文件',
                usage ? usage.cover + usage.other + usage.session : undefined,
                tokens.colors.mutedText,
              ],
            ] as const
          ).map(([label, bytes, color]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: color }} />
              <Text style={[tokens.typography.supporting, { flex: 1, color: tokens.colors.text }]}>
                {label}
              </Text>
              <Text
                style={[
                  tokens.typography.supporting,
                  {
                    minWidth: 92,
                    textAlign: 'right',
                    color: tokens.colors.mutedText,
                    fontVariant: ['tabular-nums'],
                  },
                ]}
              >
                {bytes === undefined ? '—' : formatCacheSize(bytes)}
              </Text>
            </View>
          ))}
        </View>
      </SettingsGroup>
      <SectionHeader compact title="缓存额度" />
      <SettingsGroup>
        <View style={{ paddingTop: 16 }}>
          <TextField
            label="页面缓存上限（MB）"
            value={pageLimit}
            onChangeText={(v) => {
              setMessage('');
              setPageLimit(v);
            }}
            keyboardType="number-pad"
            editable={ready && !busy}
            error={pageError}
          />
          <TextField
            label="缩略图缓存上限（MB）"
            value={thumbnailLimit}
            onChangeText={(v) => {
              setMessage('');
              setThumbnailLimit(v);
            }}
            keyboardType="number-pad"
            editable={ready && !busy}
            error={thumbError}
          />
          <TextField
            label="远程源文件上限（MB）"
            value={sourceLimit}
            onChangeText={(v) => {
              setMessage('');
              setSourceLimit(v);
            }}
            keyboardType="number-pad"
            editable={ready && !busy}
            error={sourceError}
          />
          <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText, marginBottom: 16 }]}>
            清理缓存会保留书架、自定义封面、阅读历史与离线副本。正在使用的文件会暂时保留。
          </Text>
          <Button
            label="保存缓存上限"
            onPress={save}
            disabled={!ready || !!pageError || !!thumbError || !!sourceError || busy}
          />
        </View>
      </SettingsGroup>
      <SectionHeader compact title="清理" />
      <View style={{ gap: 12 }}>
        <Button
          label="清理页面缓存"
          icon="trash-outline"
          variant="danger"
          onPress={() => clear('page')}
          disabled={busy}
        />
        <Button
          label="清理缩略图缓存"
          icon="images-outline"
          variant="danger"
          onPress={() => clear('thumbnail')}
          disabled={busy}
        />
        <Button
          label="清理远程源文件"
          icon="cloud-download-outline"
          variant="danger"
          onPress={() => clear('source')}
          disabled={busy}
        />
      </View>
      {busy && <ActivityIndicator color={tokens.colors.primary} style={{ marginTop: 16 }} />}
      <Notice message={error || message} error={!!error} />
    </Screen>
  );
}

export function SettingsPage({ screen, back }: { screen: AppScreen; back: () => void }) {
  const { tokens } = useTheme();
  if (screen === 'appearance') return <AppearancePage back={back} />;
  if (screen === 'workMatching') return <WorkMatchingPage back={back} />;
  const githubUrl = 'https://github.com/Bejsernia';
  return (
    <Screen scroll contentStyle={{ paddingHorizontal: 14, maxWidth: 640 }}>
      <ScreenHeader title="" back={back} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.spacing.md,
          marginBottom: tokens.spacing.sm,
        }}
      >
        <Ionicons
          name="book-outline"
          size={34}
          style={{
            padding: 14,
            borderRadius: tokens.radius.lg,
            backgroundColor: tokens.colors.selectedContainer,
          }}
          color={tokens.colors.primary}
        />
        <Text accessibilityRole="header" style={[tokens.typography.pageTitle, { color: tokens.colors.text }]}>
          Veader
        </Text>
      </View>
      <Text
        style={[
          tokens.typography.caption,
          { color: tokens.colors.mutedText, marginBottom: tokens.spacing.xl },
        ]}
      >
        版本 {Constants.expoConfig?.version ?? '—'} · {Platform.OS === 'ios' ? 'iOS' : 'Android'}
      </Text>
      <SettingsGroup>
        <SettingsRow title="作者" value="Bejsernia" />
        <SettingsRow
          title="GitHub"
          description={githubUrl}
          onPress={() => {
            void Linking.openURL(githubUrl).catch(() => Alert.alert('无法打开 GitHub 链接', githubUrl));
          }}
        />
      </SettingsGroup>
    </Screen>
  );
}

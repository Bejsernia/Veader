import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import type { LibrarySeries } from '../../domain/models';
import { getBangumiCatalog, getBangumiSubject, searchBangumi, searchTitle, subjectId, type BangumiSubject } from '../../data/bangumi';
import { applyBangumi, defaultFields, storeBangumiCatalog, type MatchFields } from '../../data/bangumi-repository';
import type { CatalogEntry } from '../../data/bangumi-catalog';
import { BookCover } from '../../ui/components/book-cover';
import { Button } from '../../ui/components/button';
import { FloatingPanel, PanelHeader } from '../../ui/components/floating-panel';
import { IconButton } from '../../ui/components/icon-button';
import { Notice } from '../../ui/components/notice';
import { PressableScale } from '../../ui/components/pressable-scale';
import { SettingsRow } from '../../ui/components/settings-row';
import { TextField } from '../../ui/components/text-field';
import { useTheme } from '../../ui/theme';

const CATALOG_PAGE = 12;
const matchOptions = [
  ['title', '书名'], ['author', '作者'], ['cover', '封面'], ['summary', '简介'], ['tags', '标签'], ['catalog', '卷册'],
] as const;

function Candidate({ subject, onPress }: { subject: BangumiSubject; onPress?: () => void }) {
  const { tokens } = useTheme();
  const secondary = [tokens.typography.supporting, { color: tokens.colors.mutedText }];
  const content = (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10 }}>
      <BookCover uri={subject.coverUri} title={subject.title} style={{ width: 64 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[tokens.typography.row, { color: onPress ? tokens.colors.accentText : tokens.colors.text }]}>{subject.title}</Text>
        {subject.originalTitle !== subject.title && <Text style={secondary}>{subject.originalTitle}</Text>}
        {!!subject.chineseTitle && subject.chineseTitle !== subject.title && <Text style={secondary}>{subject.chineseTitle}</Text>}
        <Text style={secondary}>{subject.author || '作者待核对'}</Text>
        <Text style={secondary}>{subject.version} · #{subject.id}</Text>
        {!!subject.details && <Text style={secondary}>{subject.details}</Text>}
      </View>
    </View>
  );
  return onPress ? (
    <PressableScale accessibilityRole="button" accessibilityLabel={'选择 ' + subject.title + ' ' + subject.id} onPress={onPress}>
      {content}
    </PressableScale>
  ) : content;
}

type Props = {
  series: LibrarySeries;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
};

export function BangumiPanel({ series, onClose, onChanged }: Props) {
  const { tokens } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [query, setQuery] = useState(() => searchTitle(series.title));
  const [author, setAuthor] = useState(series.author ?? '');
  const [results, setResults] = useState<BangumiSubject[]>();
  const [selected, setSelected] = useState<BangumiSubject>();
  const [fields, setFields] = useState<MatchFields>();
  const [showCatalog, setShowCatalog] = useState(false);
  const [visibleCount, setVisibleCount] = useState(CATALOG_PAGE);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController>();
  const catalogRequest = useRef<AbortController>();
  const pendingCatalog = useRef<Promise<CatalogEntry[]>>();
  const pendingVolumes = useRef<Promise<CatalogEntry[]>>();
  const pendingDetail = useRef<Promise<BangumiSubject>>();
  const cache = useRef(new Map<number, BangumiSubject>());
  const applying = useRef(false);
  const mounted = useRef(true);
  const catalogRef = useRef<CatalogEntry[]>([]);
  useEffect(() => () => {
    mounted.current = false;
    request.current?.abort();
    if (!applying.current) catalogRequest.current?.abort();
  }, []);

  const close = () => {
    if (saving) return;
    request.current?.abort();
    catalogRequest.current?.abort();
    onClose();
  };
  const loadCatalog = (subject: BangumiSubject) => {
    catalogRequest.current?.abort();
    const controller = new AbortController();
    catalogRequest.current = controller;
    const { signal } = controller;
    setCatalogError('');
    setCatalogLoading(true);
    let publishVolumes!: (entries: CatalogEntry[]) => void;
    pendingVolumes.current = new Promise(resolve => { publishVolumes = resolve; });
    pendingCatalog.current = getBangumiCatalog(subject.id, signal, entries => {
      publishVolumes(signal.aborted ? [] : entries);
      if (!signal.aborted && entries.length) {
        catalogRef.current = entries;
        if (mounted.current) setCatalog(entries);
      }
    }).then(result => {
      if (signal.aborted) return [];
      const { entries, volumeError, episodeError } = result;
      catalogRef.current = entries;
      if (mounted.current) {
        setCatalog(entries);
        setCatalogLoading(false);
        if (!entries.length && result.incomplete) setCatalogError('目录暂时无法获取');
        else if (volumeError && subject.volumeCount) setCatalogError('卷册列表暂时无法获取');
        else if (episodeError && !entries.some(item => item.kind === 'volume')) setCatalogError('逐话列表暂时无法获取');
      }
      if (!result.incomplete) {
        const saved = cache.current.get(subject.id);
        if (saved) cache.current.set(subject.id, { ...saved, catalog: entries });
      }
      return entries;
    }).catch(() => {
      if (!signal.aborted && mounted.current) {
        setCatalogError('目录暂时无法获取');
        setCatalogLoading(false);
      }
      return [];
    }).finally(() => publishVolumes([]));
  };

  const preview = (subject: BangumiSubject, complete = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const cached = cache.current.get(subject.id);
    const initial = cached ?? subject;
    setBusy(false);
    setSelected(initial);
    setFields(defaultFields(series));
    setError('');
    setDetailError('');
    setVisibleCount(CATALOG_PAGE);
    setShowCatalog(false);
    catalogRef.current = initial.catalog ?? [];
    setCatalog(initial.catalog ?? []);
    setCatalogError('');
    setCatalogLoading(false);
    if (complete || cached) {
      cache.current.set(initial.id, initial);
      pendingDetail.current = Promise.resolve(initial);
    } else {
      pendingDetail.current = getBangumiSubject(subject.id, controller.signal).then(detail => {
        if (!controller.signal.aborted) {
          setSelected(detail);
          cache.current.set(detail.id, detail);
        }
        return detail;
      }).catch(reason => {
        if (!controller.signal.aborted) setDetailError(reason instanceof Error ? reason.message : '详情加载失败');
        return initial;
      });
    }
    if (initial.catalog) pendingCatalog.current = Promise.resolve(initial.catalog);
    else loadCatalog(initial);
  };

  const lookup = async (id?: number) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      if (id) {
        const item = await getBangumiSubject(id, controller.signal);
        if (!controller.signal.aborted) preview(item, true);
      } else {
        const items = await searchBangumi(query, controller.signal, author, initial => {
          if (!controller.signal.aborted) setResults(initial);
        });
        if (controller.signal.aborted) return;
        setResults(items);
        if (subjectId(query) && items[0]) preview(items[0], true);
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '查询失败，请重试');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const save = async (subject?: BangumiSubject) => {
    if (applying.current) return;
    applying.current = true;
    setSaving(true);
    setError('');
    const lateCatalog = subject && fields?.catalog && catalogLoading ? pendingCatalog.current : undefined;
    const lateVolumes = lateCatalog && !catalogRef.current.length ? pendingVolumes.current : undefined;
    try {
      const detail = subject ? await pendingDetail.current ?? subject : undefined;
      await applyBangumi(series, detail && { ...detail, catalog: catalogRef.current }, fields);
    } catch (reason) {
      applying.current = false;
      setError(reason instanceof Error ? reason.message : '保存失败，请重试');
      setSaving(false);
      return;
    }
    onClose();
    try {
      await onChanged();
    } catch {
      Alert.alert('资料已保存', '请重新打开书架查看更新');
    }
    if (lateCatalog && subject) {
      const saveEntries = async (entries: CatalogEntry[]) => {
        if (entries.length && await storeBangumiCatalog(series.id, subject.id, entries)) await onChanged();
      };
      // Long series can take many episode requests. Show volumes as soon as they arrive.
      void lateVolumes?.then(saveEntries).catch(console.warn);
      void lateCatalog.then(saveEntries).catch(console.warn);
    }
  };

  const unlink = () => Alert.alert('解除 Bangumi 关联？', '将恢复本地资料并暂停这部作品的自动匹配，手动添加的信息会保留。', [
    { text: '取消', style: 'cancel' },
    { text: '解除关联', style: 'destructive', onPress: () => void save() },
  ]);
  const labelStyle = [tokens.typography.supporting, { color: tokens.colors.mutedText }];

  return (
    <FloatingPanel visible onClose={close}>
      <PanelHeader title={selected ? '确认作品信息' : '匹配作品信息'} trailing={
        <IconButton name="close" label="关闭匹配" disabled={saving} onPress={close} />
      } />
      <ScrollView key={selected?.id ?? 'results'} style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        {selected && fields ? (
          <>
            <Candidate subject={selected} />
            {!!detailError && <Button label={detailError + ' · 重试详情'} variant="accent" disabled={saving} onPress={() => preview(selected)} />}
            {!!selected.summary && <Text style={labelStyle}>{selected.summary}</Text>}
            {!!selected.tags.length && <Text style={[labelStyle, { marginTop: 8 }]}>{selected.tags.join(' · ')}</Text>}
            {catalog.length ? (
              <SettingsRow title="卷册与章节" titleStyle={{ color: tokens.colors.accentText }} value={catalog.length + ' 项'}
                onPress={() => setShowCatalog(!showCatalog)} />
            ) : !catalogError && (
              <Text style={[labelStyle, { marginTop: 12 }]}>
                {catalogLoading ? '正在加载卷册与章节…' : 'Bangumi 暂无卷册或章节列表'}
              </Text>
            )}
            {!!catalogError && <Button label={catalogError + ' · 重试'} variant="accent" disabled={saving} onPress={() => loadCatalog(selected)} />}
            {showCatalog && catalog.slice(0, visibleCount).map((entry, index) => (
              <View key={index} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8 }}>
                <Text style={labelStyle}>{entry.kind === 'volume' ? '卷' : '话'} {entry.number ?? ''}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[tokens.typography.supporting, { color: tokens.colors.text }]}>{entry.title}</Text>
                  {!!entry.originalTitle && <Text style={labelStyle}>{entry.originalTitle}</Text>}
                </View>
              </View>
            ))}
            {showCatalog && visibleCount < catalog.length && (
              <Button label={'显示更多 · 剩余 ' + (catalog.length - visibleCount) + ' 项'} variant="accent"
                onPress={() => setVisibleCount(count => count + CATALOG_PAGE)} />
            )}
            {series.coverSource === 'manual' && <Text style={labelStyle}>保留手动封面</Text>}
          </>
        ) : (
          <>
            <TextField label="书名、Bangumi 链接或 ID" value={query} editable={!busy}
              onChangeText={value => { setQuery(value); setResults(undefined); setError(''); }}
              returnKeyType="search" onSubmitEditing={() => void lookup()} />
            <TextField label="作者（可选）" value={author} editable={!busy}
              onChangeText={value => { setAuthor(value); setResults(undefined); setError(''); }}
              returnKeyType="search" onSubmitEditing={() => void lookup()} />
            {series.bangumi && (
              <SettingsRow title="查看当前匹配" titleStyle={{ color: tokens.colors.accentText }}
                value={'#' + series.bangumi.id} onPress={() => void lookup(series.bangumi!.id)} />
            )}
            <View style={{ gap: 8 }}>
              <Button label="搜索 Bangumi" variant="accent" loading={busy} disabled={!query.trim() || saving} onPress={() => void lookup()} />
              {series.bangumi && <Button label="解除关联" variant="danger" disabled={busy || saving} onPress={unlink} />}
            </View>
            {series.bangumiPaused && !results && <Notice message="已暂停本书的自动匹配，可手动选择新条目" />}
            {results?.length === 0 && <Notice message="没有找到作品，试试原名、别名或条目 ID" />}
            {results?.map(item => <Candidate key={item.id} subject={item} onPress={() => preview(item)} />)}
          </>
        )}
        {!!error && <Notice error message={error} />}
      </ScrollView>
      {selected && fields && (
        <View style={{ gap: 6, paddingTop: 10 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
            contentContainerStyle={{ flexGrow: 1, gap: 5 }}>
            {matchOptions.map(([key, title]) => (
              <PressableScale key={key} accessibilityRole="checkbox" accessibilityLabel={'应用' + title}
                accessibilityState={{ checked: fields[key] }} disabled={saving}
                onPress={() => setFields({ ...fields, [key]: !fields[key] })}
                style={{ flexGrow: 1, minWidth: Math.max(48, 36 * fontScale), minHeight: 44, alignItems: 'center',
                  justifyContent: 'center', borderRadius: tokens.radius.md,
                  backgroundColor: fields[key] ? tokens.colors.accentSurface : tokens.colors.elevated }}>
                <Text style={[tokens.typography.caption, { color: fields[key] ? tokens.colors.accentText : tokens.colors.mutedText }]}>
                  {title}
                </Text>
              </PressableScale>
            ))}
          </ScrollView>
          <Button label="一键应用" variant="accent" loading={saving} onPress={() => void save(selected)} />
          <Button label="返回搜索" disabled={saving} variant="ghost" labelStyle={{ color: tokens.colors.accentText }}
            onPress={() => { request.current?.abort(); catalogRequest.current?.abort(); setSelected(undefined); setError(''); }} />
        </View>
      )}
    </FloatingPanel>
  );
}

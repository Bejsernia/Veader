import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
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
import { SettingsGroup } from '../../ui/components/settings-group';
import { SettingsRow } from '../../ui/components/settings-row';
import { TextField } from '../../ui/components/text-field';
import { Toggle } from '../../ui/components/toggle';
import { useTheme } from '../../ui/theme';

const CATALOG_PAGE = 12;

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
  const [query, setQuery] = useState(() => searchTitle(series.title));
  const [author, setAuthor] = useState(series.author ?? '');
  const [results, setResults] = useState<BangumiSubject[]>();
  const [selected, setSelected] = useState<BangumiSubject>();
  const [fields, setFields] = useState<MatchFields>();
  const [expanded, setExpanded] = useState(false);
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
  const pendingDetail = useRef<Promise<BangumiSubject>>();
  const editedFields = useRef<Partial<MatchFields>>({});
  const cache = useRef(new Map<number, BangumiSubject>());
  const applying = useRef(false);
  useEffect(() => () => {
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
    pendingCatalog.current = getBangumiCatalog(subject.id, signal, entries => {
      if (!signal.aborted && entries.length) setCatalog(entries);
    }).then(result => {
      if (signal.aborted) return [];
      const { entries, volumeError, episodeError } = result;
      if (!applying.current) {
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
      if (!signal.aborted && !applying.current) {
        setCatalogError('目录暂时无法获取');
        setCatalogLoading(false);
      }
      return [];
    });
  };

  const preview = (subject: BangumiSubject, complete = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const cached = cache.current.get(subject.id);
    const initial = cached ?? subject;
    setBusy(false);
    editedFields.current = {};
    setSelected(initial);
    setFields(defaultFields(series, initial));
    setError('');
    setDetailError('');
    setExpanded(false);
    setVisibleCount(CATALOG_PAGE);
    setShowCatalog(false);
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
          setFields({ ...defaultFields(series, detail), ...editedFields.current });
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
    try {
      const detail = subject ? await pendingDetail.current ?? subject : undefined;
      const chosen = detail && detail !== subject ? { ...defaultFields(series, detail), ...editedFields.current } : fields;
      await applyBangumi(series, detail && { ...detail, catalog }, chosen);
      if (detail && catalogLoading) {
        void pendingCatalog.current?.then(async entries => {
          if (!entries.length) return;
          await storeBangumiCatalog(series.id, detail.id, entries);
          await onChanged();
        }).catch(console.warn);
      }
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
  };

  const unlink = () => Alert.alert('解除 Bangumi 关联？', '将恢复本地资料并暂停这部作品的自动匹配，手动添加的信息会保留。', [
    { text: '取消', style: 'cancel' },
    { text: '解除关联', style: 'destructive', onPress: () => void save() },
  ]);
  const labelStyle = [tokens.typography.supporting, { color: tokens.colors.mutedText }];
  const tagNames = series.tags.filter(tag => tag.kind === 'general').map(tag => tag.name).join('、');
  const rows = selected ? [
    ['title', '书名', series.title, selected.title],
    ['author', '作者', series.author, selected.author],
    ['cover', '封面', series.coverSource === 'manual' ? '手动封面 · 保留' : series.coverUri ? '已有封面' : '', selected.coverUri ? '候选封面' : ''],
    ['summary', '简介', series.bangumi?.summary, selected.summary],
    ['tags', '标签', tagNames, selected.tags.join('、')],
  ] as const : [];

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
            <Button label={expanded ? '收起字段' : '选择应用字段'} variant="accent" disabled={saving} onPress={() => setExpanded(!expanded)} />
            {expanded && rows.map(([key, title, local, remote]) => (
              <SettingsRow key={key} title={title} titleStyle={fields[key] ? { color: tokens.colors.accentText } : undefined}
                description={'当前  ' + (local || '空缺') + '\nBangumi  ' + (remote || '暂无')}
                control={<Toggle accent accessibilityLabel={'应用' + title} value={fields[key]} disabled={!remote || saving}
                  onValueChange={value => {
                    editedFields.current[key] = value;
                    setFields({ ...fields, [key]: value });
                  }} />}
              />
            ))}
            <Text style={[labelStyle, { marginVertical: 12 }]}>
              {rows.filter(([key]) => fields[key]).map(([, name]) => name).join('、') || '仅保存作品关联'}
              {series.coverSource === 'manual' && '\n保留手动封面。'}
              {series.bangumi && '\n重新匹配将替换上次的 Bangumi 资料，未选字段恢复本地值。'}
            </Text>
          </>
        ) : (
          <>
            <TextField label="书名、作者、Bangumi 链接或 ID" value={query} editable={!busy}
              onChangeText={value => { setQuery(value); setResults(undefined); setError(''); }}
              returnKeyType="search" onSubmitEditing={() => void lookup()} />
            <TextField label="作者（可选）" value={author} editable={!busy}
              onChangeText={value => { setAuthor(value); setResults(undefined); setError(''); }}
              returnKeyType="search" onSubmitEditing={() => void lookup()} />
            <Button label="搜索 Bangumi" variant="accent" loading={busy} disabled={!query.trim() || saving} onPress={() => void lookup()} />
            {series.bangumiPaused && !results && <Notice message="已暂停本书的自动匹配，可手动选择新条目" />}
            {series.bangumi && !results && !busy && (
              <SettingsGroup>
                <SettingsRow title="查看当前匹配" titleStyle={{ color: tokens.colors.accentText }}
                  value={'#' + series.bangumi.id} onPress={() => void lookup(series.bangumi!.id)} />
                <Button label="解除关联" variant="danger" disabled={busy || saving} onPress={unlink} />
              </SettingsGroup>
            )}
            {results?.length === 0 && <Notice message="没有找到作品，试试原名、别名或条目 ID" />}
            {results?.map(item => <Candidate key={item.id} subject={item} onPress={() => preview(item)} />)}
          </>
        )}
        {!!error && <Notice error message={error} />}
      </ScrollView>
      {selected && (
        <View style={{ gap: 6, paddingTop: 10 }}>
          <Button label="一键应用" variant="accent" loading={saving} onPress={() => void save(selected)} />
          <Button label="返回搜索" disabled={saving} variant="ghost" labelStyle={{ color: tokens.colors.accentText }}
            onPress={() => { request.current?.abort(); catalogRequest.current?.abort(); setSelected(undefined); setError(''); }} />
        </View>
      )}
    </FloatingPanel>
  );
}

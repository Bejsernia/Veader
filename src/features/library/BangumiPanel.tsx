import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import type { LibrarySeries } from '../../domain/models';
import { getBangumiCatalog, getBangumiSubject, searchBangumi, searchTitle, subjectId, type BangumiSubject } from '../../data/bangumi';
import { applyBangumi, defaultFields, type MatchFields } from '../../data/bangumi-repository';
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

function Candidate({ subject, onPress }: { subject: BangumiSubject; onPress?: () => void }) {
  const { tokens } = useTheme();
  const secondary = [tokens.typography.supporting, { color: tokens.colors.mutedText }];
  const content = (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10 }}>
      <BookCover uri={subject.coverUri} title={subject.title} style={{ width: 64 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[tokens.typography.row, { color: tokens.colors.text }]}>{subject.title}</Text>
        {subject.originalTitle !== subject.title && <Text style={secondary}>{subject.originalTitle}</Text>}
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
  const [catalogError, setCatalogError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);

  const close = () => {
    if (saving) return;
    request.current?.abort();
    onClose();
  };
  const preview = (subject: BangumiSubject) => {
    setSelected(subject);
    setFields(defaultFields(series, subject));
    setExpanded(false);
    setShowCatalog(false);
    setCatalogError(false);
    const signal = request.current!.signal;
    void getBangumiCatalog(subject.id, signal).then(({ entries, incomplete }) => {
      if (signal.aborted) return;
      setSelected({ ...subject, catalog: entries });
      setCatalogError(incomplete);
    }).catch(() => {
      if (!signal.aborted) setCatalogError(true);
    });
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
        if (!controller.signal.aborted) preview(item);
      } else {
        const items = await searchBangumi(query, controller.signal, author);
        if (controller.signal.aborted) return;
        setResults(items);
        if (subjectId(query) && items[0]) preview(items[0]);
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '查询失败，请重试');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const save = async (subject?: BangumiSubject) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await applyBangumi(series, subject, fields);
    } catch (reason) {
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
            {!!selected.summary && <Text style={labelStyle}>{selected.summary}</Text>}
            {!!selected.tags.length && <Text style={[labelStyle, { marginTop: 8 }]}>{selected.tags.join(' · ')}</Text>}
            {selected.catalog?.length ? (
              <SettingsRow title="卷册与章节" value={selected.catalog.length + ' 项'}
                onPress={() => setShowCatalog(!showCatalog)} />
            ) : (
              <Text style={[labelStyle, { marginTop: 12 }]}>
                {catalogError ? '目录获取失败，可返回重试' : selected.catalog ? 'Bangumi 暂无卷册或章节列表' : '正在加载卷册与章节…'}
              </Text>
            )}
            {catalogError && !!selected.catalog?.length && <Text style={labelStyle}>部分目录未能加载</Text>}
            {showCatalog && selected.catalog?.map((entry, index) => (
              <View key={index} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8 }}>
                <Text style={labelStyle}>{entry.kind === 'volume' ? '卷' : '话'} {entry.number ?? ''}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[tokens.typography.supporting, { color: tokens.colors.text }]}>{entry.title}</Text>
                  {!!entry.originalTitle && <Text style={labelStyle}>{entry.originalTitle}</Text>}
                </View>
              </View>
            ))}
            <Button label={expanded ? '收起字段' : '选择应用字段'} variant="ghost" disabled={saving} onPress={() => setExpanded(!expanded)} />
            {expanded && rows.map(([key, title, local, remote]) => (
              <SettingsRow key={key} title={title}
                description={'当前  ' + (local || '空缺') + '\nBangumi  ' + (remote || '暂无')}
                control={<Toggle accessibilityLabel={'应用' + title} value={fields[key]} disabled={!remote || saving}
                  onValueChange={value => setFields({ ...fields, [key]: value })} />}
              />
            ))}
            <Text style={[labelStyle, { marginVertical: 12 }]}>
              {rows.filter(([key]) => fields[key]).map(([, name]) => name).join('、') || '仅保存作品关联'}
              {series.coverSource === 'manual' && '\n保留手动封面，清除后显示 Bangumi 封面。'}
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
            <Button label="搜索 Bangumi" loading={busy} disabled={!query.trim() || saving} onPress={() => void lookup()} />
            {series.bangumiPaused && !results && <Notice message="已暂停本书的自动匹配，可手动选择新条目" />}
            {series.bangumi && !results && !busy && (
              <SettingsGroup>
                <SettingsRow title="查看当前匹配" value={'#' + series.bangumi.id} onPress={() => void lookup(series.bangumi!.id)} />
                <Button label="解除关联" variant="danger" disabled={busy || saving} onPress={unlink} />
              </SettingsGroup>
            )}
            {results?.length === 0 && <Notice message="没有找到作品，试试原名、别名或条目 ID" />}
            {!busy && results?.map(item => <Candidate key={item.id} subject={item} onPress={() => void lookup(item.id)} />)}
          </>
        )}
        {!!error && <Notice error message={error} />}
      </ScrollView>
      {selected && (
        <View style={{ gap: 6, paddingTop: 10 }}>
          <Button label="一键应用" disabled={!selected.catalog && !catalogError} loading={saving} onPress={() => void save(selected)} />
          <Button label="返回搜索" disabled={saving} variant="ghost" onPress={() => { request.current?.abort(); setSelected(undefined); setError(''); }} />
        </View>
      )}
    </FloatingPanel>
  );
}

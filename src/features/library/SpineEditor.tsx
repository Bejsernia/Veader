import React from 'react';
import { Image, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Button } from '../../ui/components/button';
import { IconButton } from '../../ui/components/icon-button';
import { PanelHeader } from '../../ui/components/floating-panel';
import { TextField } from '../../ui/components/text-field';
import { useTheme } from '../../ui/theme';
import { getDocumentReader } from '../../platform/nativeContracts';
import { adjustStrip, Spine, Strip } from './spines';
import type { Candidate } from './jacket-pages';

export function SpineEditor({
  book,
  close,
  saved,
}: {
  book: Spine;
  close: () => void;
  saved: (uri?: string) => void;
}) {
  const { tokens } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const [available, measure] = React.useState(Math.min(320, width - 72));
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [choices, setChoices] = React.useState<Candidate[]>([]);
  const [index, setIndex] = React.useState(0);
  const [page, setPage] = React.useState('');
  const [strip, setStrip] = React.useState<Strip>({ left: 0, right: 1 });
  const live = React.useRef(true);
  const cleanup = React.useRef<() => Promise<void>>();
  React.useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      void cleanup.current?.().catch(() => undefined);
    };
  }, []);
  const { volume } = book;
  const image = choices[index];
  const key = volume.seriesId + '-' + volume.id;
  const info = [tokens.typography.caption, { color: tokens.colors.mutedText }];
  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (error) {
      if (live.current) setMessage(error instanceof Error ? error.message : '无法读取图片');
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const show = (items: Candidate[]) => {
    setChoices(items);
    setIndex(0);
    if (items[0]) setStrip(items[0].strip);
  };
  const search = () =>
    run(async () => {
      show([]);
      await cleanup.current?.().catch(() => undefined);
      cleanup.current = undefined;
      const { jacketPages } = require('./jacket-pages') as typeof import('./jacket-pages');
      const result = await jacketPages(volume, page.trim() ? Number(page) : undefined, () => !live.current);
      if (!live.current) {
        await result.close();
        return;
      }
      cleanup.current = result.close;
      show(result.matches);
      setMessage(
        '全卷 ' +
          result.count +
          ' 页，检查 ' +
          result.checked +
          ' 页' +
          (result.failed ? '，其中 ' + result.failed + ' 页读取失败' : '') +
          (result.matches.length
            ? '。请确认是书衣或独立书脊。'
            : '。未找到符合比例的图片，可指定其他页码或导入图片。'),
      );
    });
  const pick = () =>
    run(async () => {
      const picker = require('expo-document-picker') as typeof import('expo-document-picker');
      const picked = await picker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
      if (picked.canceled || !live.current) return;
      const { inspectJacket } = require('./jacket-pages') as typeof import('./jacket-pages');
      const found = await inspectJacket(picked.assets[0]!.uri);
      if (!found) throw new Error('请选择横向完整书衣或竖向窄条书脊，普通封面无法还原书脊。');
      show([found]);
    });
  const apply = (remove = false) =>
    run(async () => {
      const save = getDocumentReader()?.saveSpine;
      if (!save) throw new Error('当前版本不支持书脊裁切');
      const uri = remove ? undefined : await save(image!.uri, key, strip.left, strip.right);
      const fs = require('expo-file-system') as typeof import('expo-file-system');
      if (volume.spineUri?.startsWith(fs.documentDirectory + 'covers/spines/' + key + '-'))
        await fs.deleteAsync(volume.spineUri, { idempotent: true }).catch((error) => {
          if (remove) throw error;
        });
      if (live.current) saved(uri);
    });
  const ratio = image ? image.width / image.height : 1;
  const display = Math.min(available, 230 * ratio);
  const selected = (strip.right - strip.left) * ratio;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
      <PanelHeader
        title="原版书脊"
        trailing={<IconButton name="close" label="关闭书脊设置" onPress={close} />}
      />
      <View style={{ gap: 12, paddingBottom: 16 }} onLayout={(e) => measure(e.nativeEvent.layout.width)}>
        <Text style={info} numberOfLines={2}>
          {book.label}
        </Text>
        {!!volume.spineUri && !image && (
          <Image
            accessibilityLabel="当前原版书脊"
            source={{ uri: volume.spineUri }}
            resizeMode="contain"
            style={{ height: 170, width: '100%' }}
          />
        )}
        <Text style={info}>
          未设置原图时使用默认样式。可导入展开的书衣或独立书脊图。留空页码会检查本卷首尾各 4 页，远程卷可能需要下载。
        </Text>
        <Button label="导入书衣或书脊图" onPress={pick} disabled={busy} />
        <TextField
          label="指定页码（可选）"
          value={page}
          onChangeText={setPage}
          placeholder="留空查找首尾页"
        />
        <Button
          label={page.trim() ? '查看指定页' : '从本卷查找书衣'}
          variant="secondary"
          onPress={search}
          disabled={busy}
        />
        {(!!message || busy) && (
          <Text accessibilityLiveRegion="polite" style={info}>
            {busy ? '正在处理图片…' : message}
          </Text>
        )}
        {image && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <IconButton
                name="chevron-back"
                label="上一张候选"
                disabled={busy || index === 0}
                onPress={() => {
                  setIndex(index - 1);
                  setStrip(choices[index - 1]!.strip);
                }}
              />
              <Text style={[...info, { flexShrink: 1 }]}>
                {image.page ? '第 ' + image.page + ' 页' : '导入图片'} · {index + 1}/{choices.length}
              </Text>
              <IconButton
                name="chevron-forward"
                label="下一张候选"
                disabled={busy || index + 1 >= choices.length}
                onPress={() => {
                  setIndex(index + 1);
                  setStrip(choices[index + 1]!.strip);
                }}
              />
            </View>
            <View style={{ width: display, height: display / ratio, alignSelf: 'center' }}>
              <Image
                source={{ uri: image.uri }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="stretch"
              />
              {ratio > 1 && (
                <>
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: 0,
                      width: display * strip.left,
                      backgroundColor: '#0008',
                      borderRightWidth: 1,
                      borderColor: '#fff',
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      right: 0,
                      width: display * (1 - strip.right),
                      backgroundColor: '#0008',
                      borderLeftWidth: 1,
                      borderColor: '#fff',
                    }}
                  />
                </>
              )}
            </View>
            {ratio > 1 && (
              <>
                <View
                  style={{
                    alignSelf: 'center',
                    overflow: 'hidden',
                    width: Math.min(available, selected * 300),
                    height: 300,
                  }}
                >
                  <Image
                    source={{ uri: image.uri }}
                    resizeMode="stretch"
                    style={{ width: 300 * ratio, height: 300, marginLeft: -strip.left * 300 * ratio }}
                  />
                </View>
                {(['left', 'right'] as const).map((edge) => {
                  const name = edge === 'left' ? '左边界' : '右边界';
                  return (
                    <View
                      key={edge}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={[...info, { width: fontScale > 1.3 ? '100%' : undefined }]}>{name}</Text>
                      {[-0.02, -0.002, 0.002, 0.02].map((delta) => (
                        <IconButton
                          key={delta}
                          name={
                            delta < 0
                              ? delta === -0.02
                                ? 'play-back'
                                : 'chevron-back'
                              : delta === 0.02
                                ? 'play-forward'
                                : 'chevron-forward'
                          }
                          label={name + (delta < 0 ? '左移' : '右移') + Math.abs(delta) * 100 + '%'}
                          disabled={busy}
                          onPress={() => setStrip((old) => adjustStrip(old, edge, delta))}
                        />
                      ))}
                    </View>
                  );
                })}
              </>
            )}
            <Button
              label="确认使用这条书脊"
              disabled={busy || selected < 0.015 || selected > 0.3}
              onPress={() => void apply()}
            />
          </>
        )}
        {!!volume.spineUri && (
          <Button label="恢复默认样式" variant="ghost" disabled={busy} onPress={() => void apply(true)} />
        )}
      </View>
    </ScrollView>
  );
}

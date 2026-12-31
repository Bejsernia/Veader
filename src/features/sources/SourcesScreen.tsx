import { Notice } from '../../ui/components/notice';
import { Toggle } from '../../ui/components/toggle';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  useWindowDimensions,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { libraryRepository } from '../../data/library-repository';
import { sourceRepository } from '../../data/source-repository';
import type { StoredSource } from '../../domain/models';
import { deleteRemoteCredentials, migrateRemoteCredentials, saveRemoteCredentials } from '../../protocols';
import { PressableScale } from '../../ui/components/pressable-scale';
import { withAlpha } from '../../ui/components/smooth-gradient';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme } from '../../ui/theme';
import { IconButton } from '../../ui/components/icon-button';

import { FloatingPanel, PanelHeader } from '../../ui/components/floating-panel';
import { Button } from '../../ui/components/button';
import { EmptyState } from '../../ui/components/empty-state';
import { Screen } from '../../ui/components/screen';
import { ScreenHeader } from '../../ui/components/screen-header';
import { ChoiceField } from '../../ui/components/choice-field';
import { SectionHeader } from '../../ui/components/section-header';
import { SettingsRow } from '../../ui/components/settings-row';
import { TextField } from '../../ui/components/text-field';
import { motionSpring } from '../../ui/motion';

type SourceKind = '本地文件夹' | 'SMB' | 'WebDAV' | 'FTP';
type RemoteKind = 'SMB' | 'WebDAV' | 'FTP';
const SOURCE_DELETE_WIDTH = 84;

function kindFromType(type: StoredSource['type']): RemoteKind {
  if (type === 'webdav') return 'WebDAV';
  if (type === 'ftp') return 'FTP';
  return 'SMB';
}

function placeholderFor(kind: RemoteKind) {
  return kind === 'SMB'
    ? 'smb://服务器/共享名/目录'
    : kind === 'WebDAV'
      ? 'https://服务器/dav/目录'
      : 'ftp://服务器/目录';
}

export function sourceLocation({ type, endpoint }: Pick<StoredSource, 'type' | 'endpoint'>) {
  if (type !== 'local') return endpoint.replace(/^(?:ftp|smb|webdavs?|https?):\/\//i, '').replace(/^[^/]*@/, '');
  const tree = endpoint.match(/\/tree\/([^/?#]+)/)?.[1];
  if (!tree) return endpoint.startsWith('content:') ? '已授权文件夹' : endpoint.replace(/^file:\/\//, '');
  try {
    const path = decodeURIComponent(tree)
      .replace(/^primary:/, '')
      .replace(/^([^:]+):/, '$1 / ');
    return path || '内部存储';
  } catch {
    return '已授权文件夹';
  }
}

export function SwipeableSourceRow({
  source,
  onRemove,
  onToggle,
  onRename,
}: {
  source: StoredSource;
  onRemove: () => void;
  onToggle: (enabled: boolean) => void;
  onRename: () => void;
}) {
  const { styles, layoutStyles } = useScreenStyles();
  const { tokens, isDark, reducedMotion } = useTheme();
  const translateX = useSharedValue(0);
  const origin = useSharedValue(0);
  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-12, 12])
    .onStart(() => {
      origin.value = translateX.value;
    })
    .onUpdate((event) => {
      translateX.value = Math.max(-SOURCE_DELETE_WIDTH, Math.min(0, origin.value + event.translationX));
    })
    .onEnd(() => {
      const target = translateX.value < -SOURCE_DELETE_WIDTH * 0.45 ? -SOURCE_DELETE_WIDTH : 0;
      translateX.value = reducedMotion ? target : withSpring(target, motionSpring);
    });
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));
  const deletePillStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, -translateX.value / SOURCE_DELETE_WIDTH));
    return {
      opacity: interpolate(progress, [0, 0.25, 1], [0.2, 0.75, 1]),
      transform: [{ scale: interpolate(progress, [0, 1], [0.86, 1]) }],
    };
  });

  return (
    <View style={[styles.sourceSwipe, { borderRadius: tokens.radius.group }]}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            right: 6,
            top: 6,
            bottom: 6,
            width: 72,
            borderRadius: 14,
            overflow: 'hidden',
          },
          deletePillStyle,
        ]}
      >
        <PressableScale
          scale={0.94}
          accessibilityRole="button"
          accessibilityLabel={`删除漫画源 ${source.name}`}
          onPress={() => {
            translateX.value = reducedMotion ? 0 : withSpring(0, motionSpring);
            onRemove();
          }}
          style={{
            flex: 1,
            borderRadius: 14,
            backgroundColor: tokens.colors.dangerContainer,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: withAlpha(tokens.colors.danger, isDark ? 0.42 : 0.30),
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
          }}
        >
          <Ionicons name="trash-outline" size={19} color={tokens.colors.danger} />
          <Text
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              fontWeight: '600',
              color: tokens.colors.danger,
            }}
          >
            删除
          </Text>
        </PressableScale>
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sourceCard, layoutStyles.sourceCardInset, animatedStyle]}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`${source.name}，长按重命名，向左滑显示删除`}
            onPress={onRename}
            onLongPress={onRename}
            style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 }}
          >
            <View style={[styles.sourceIcon, { backgroundColor: tokens.colors.selectedContainer }]}>
              <Ionicons
                name={
                  source.type === 'local'
                    ? 'folder-open-outline'
                    : source.type === 'webdav'
                      ? 'cloud-outline'
                      : source.type === 'ftp'
                        ? 'globe-outline'
                        : 'server-outline'
                }
                size={23}
                color={tokens.colors.onSelectedContainer}
              />
            </View>
            <View style={[styles.flex, { minWidth: 0 }]}>
              <Text numberOfLines={2} ellipsizeMode="tail" style={styles.rowTitle}>
                {source.name}
              </Text>
              <Text numberOfLines={1} ellipsizeMode="middle" style={styles.meta}>
                {source.type === 'local' ? '本地' : source.type === 'webdav' ? 'WebDAV' : source.type.toUpperCase()} · {sourceLocation(source)}
              </Text>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[styles.sourceStatus, !source.enabled && { color: tokens.colors.mutedText }]}
              >
                {source.bookCount} 部作品 · {source.enabled ? '已启用' : '已停用'}
              </Text>
            </View>
          </PressableScale>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <IconButton
              name="create-outline"
              label={`编辑漫画源 ${source.name}`}
              size={19}
              color={tokens.colors.mutedText}
              onPress={onRename}
            />
            <Toggle
              accessibilityLabel={`启用 ${source.name}`}
              value={source.enabled}
              onValueChange={onToggle}
            />
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

function Sources({ back, onBooksChanged }: { back: () => void; onBooksChanged: () => void }) {
  const { width } = useWindowDimensions();
  const [showAdd, setShowAdd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<SourceKind>('本地文件夹');
  const [sources, setSources] = useState<StoredSource[]>([]);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [editing, setEditing] = useState<StoredSource | null>(null);
  const [editKind, setEditKind] = useState<RemoteKind>('SMB');
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [clearCredentials, setClearCredentials] = useState(false);
  const { tokens } = useTheme();

  const refresh = () =>
    sourceRepository
      .list()
      .then((value) => {
        setSources(value);
        setError('');
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)));
  useEffect(() => {
    refresh();
  }, []);
  const chooseLocalFolder = async () => {
    setShowAdd(false);
    setLoading(true);
    setError('');
    try {
      await libraryRepository.configureRoot();
      await refresh();
      onBooksChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };
  const add = async () => {
    if (kind === '本地文件夹') return chooseLocalFolder();
    if (!name.trim() || !address.trim()) return;
    setLoading(true);
    setError('');
    try {
      await saveRemoteCredentials(address.trim(), username.trim(), password);
      await sourceRepository.save(kind.toLowerCase() as 'smb' | 'ftp' | 'webdav', name.trim(), address.trim());
      await refresh();
      setName('');
      setAddress('');
      setUsername('');
      setPassword('');
      setShowAdd(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };
  const toggle = async (source: StoredSource, enabled: boolean) => {
    try {
      await sourceRepository.setEnabled(source.id, enabled);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const remove = async (source: StoredSource) => {
    try {
      if (source.type !== 'local') await deleteRemoteCredentials(source.endpoint);
      await sourceRepository.remove(source.id);
      await refresh();
      onBooksChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const confirmRemove = (source: StoredSource, closeEditor = false) =>
    Alert.alert('移除漫画源', `从书架移除“${source.name}”及其索引？原始文件会保留。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '移除',
        style: 'destructive',
        onPress: () => {
          if (closeEditor) setEditing(null);
          void remove(source);
        },
      },
    ]);
  const startEdit = (source: StoredSource) => {
    setError('');
    setEditName(source.name);
    setEditAddress(source.endpoint);
    setEditKind(kindFromType(source.type));
    setEditUsername('');
    setEditPassword('');
    setClearCredentials(false);
    setEditing(source);
  };
  const commitEdit = async () => {
    if (!editing || !editName.trim()) return;
    if (editing.type !== 'local' && !editAddress.trim()) return;
    setLoading(true);
    setError('');
    try {
      const nextName = editName.trim();
      const nextType = editing.type === 'local' ? 'local' : (editKind.toLowerCase() as 'smb' | 'ftp' | 'webdav');
      const nextEndpoint = editing.type === 'local' ? editing.endpoint : editAddress.trim();
      const endpointChanged = editing.type !== 'local' && nextEndpoint !== editing.endpoint;
      const typeChanged = nextType !== editing.type;

      if (editing.type !== 'local') {
        if (clearCredentials) {
          await saveRemoteCredentials(nextEndpoint, '', '');
          if (endpointChanged) await deleteRemoteCredentials(editing.endpoint);
        } else if (editUsername.trim() || editPassword) {
          await saveRemoteCredentials(nextEndpoint, editUsername.trim(), editPassword);
          if (endpointChanged) await deleteRemoteCredentials(editing.endpoint);
        } else if (endpointChanged) {
          await migrateRemoteCredentials(editing.endpoint, nextEndpoint);
        }
      }

      if (sourceRepository.update) {
        await sourceRepository.update(editing.id, {
          name: nextName,
          type: nextType,
          endpoint: nextEndpoint,
        });
      } else {
        await sourceRepository.rename(editing.id, nextName);
      }
      setEditing(null);
      await refresh();
      if (endpointChanged || typeChanged) onBooksChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };
  const renderSource = ({ item: source }: { item: StoredSource }) => (
    <SwipeableSourceRow
      source={source}
      onRemove={() => confirmRemove(source)}
      onToggle={(enabled) => toggle(source, enabled)}
      onRename={() => startEdit(source)}
    />
  );
  const header = (
    <View>
      <ScreenHeader
        title="漫画源"
        back={back}
        subtitle={
          sources.length +
          ' 个漫画源 · ' +
          sources.reduce((sum, source) => sum + source.bookCount, 0) +
          ' 部已扫描作品'
        }
      />
      {loading && <ActivityIndicator color={tokens.colors.primary} />}
      {!!error && !showAdd && !editing && <Notice message={error} error />}
    </View>
  );
  return (
    <Screen>
      <FlatList
        data={sources}
        keyExtractor={(source) => String(source.id)}
        contentContainerStyle={{
          padding: 16,
          paddingHorizontal: width < 360 ? 16 : width < 600 ? 20 : 24,
          width: '100%',
          maxWidth: 640,
          alignSelf: 'center',
        }}
        ListHeaderComponent={header}
        renderItem={renderSource}
        ListFooterComponent={
          <Button
            label="添加漫画源"
            variant="secondary"
            icon="add-circle-outline"
            onPress={() => {
              setError('');
              setShowAdd(true);
            }}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="folder-open-outline"
            title="尚未添加漫画源"
            description="选择本地文件夹，或添加 SMB、WebDAV、FTP 远程目录。"
          />
        }
      />
      <FloatingPanel visible={showAdd} onClose={() => setShowAdd(false)}>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
          <PanelHeader
            title="添加漫画源"
            trailing={<IconButton name="close" label="关闭添加漫画源" onPress={() => setShowAdd(false)} />}
          />
          <ChoiceField
            label="来源类型"
            value={kind}
            onChange={setKind}
            options={(['本地文件夹', 'SMB', 'WebDAV', 'FTP'] as SourceKind[]).map((value) => ({ value, label: value }))}
          />
          {kind === '本地文件夹' ? (
            <>
              <Text style={[tokens.typography.body, { color: tokens.colors.mutedText, marginBottom: 16 }]}>
                将打开系统目录选择器。授权后会扫描其中的 EPUB、MOBI 和 PDF。
              </Text>
              <Button
                label="选择系统文件夹"
                icon="folder-open-outline"
                onPress={chooseLocalFolder}
                loading={loading}
              />
            </>
          ) : (
            <>
              <SectionHeader compact title="连接信息" />
              <TextField label="显示名称" value={name} onChangeText={setName} />
              <TextField
                label="用户名（可留空使用匿名）"
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TextField
                label="密码"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
              />
              <SectionHeader compact title="目录" />
              <TextField
                label="服务器目录"
                value={address}
                onChangeText={setAddress}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder={placeholderFor(kind)}
              />
              <Button
                label="保存漫画源"
                onPress={add}
                disabled={!name.trim() || !address.trim()}
                loading={loading}
              />
            </>
          )}
          {!!error && <Notice message={error} error />}
        </ScrollView>
      </FloatingPanel>
      <FloatingPanel visible={editing !== null} onClose={() => setEditing(null)} maxHeight="90%">
        {editing && (
          <View style={{ flexShrink: 1 }}>
            <PanelHeader
              title="编辑漫画源"
              trailing={<IconButton name="close" label="关闭编辑漫画源" onPress={() => setEditing(null)} />}
            />
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
              {editing.type === 'local' ? (
                <>
                  <TextField label="漫画源名称" value={editName} onChangeText={setEditName} autoFocus />
                  <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText, marginBottom: 8 }]}>
                    目录：{sourceLocation(editing)}
                  </Text>
                </>
              ) : (
                <>
                  <ChoiceField
                    label="来源类型"
                    value={editKind}
                    onChange={setEditKind}
                    options={(['SMB', 'WebDAV', 'FTP'] as RemoteKind[]).map((value) => ({ value, label: value }))}
                  />
                  <SectionHeader compact title="连接信息" />
                  <TextField label="漫画源名称" value={editName} onChangeText={setEditName} />
                  <TextField
                    label="服务器目录"
                    value={editAddress}
                    onChangeText={setEditAddress}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={placeholderFor(editKind)}
                  />
                  <SectionHeader compact title="登录凭据" />
                  <SettingsRow
                    title="清除凭据（改为匿名）"
                    control={
                      <Toggle
                        accessibilityLabel="清除登录凭据"
                        value={clearCredentials}
                        onValueChange={setClearCredentials}
                      />
                    }
                  />
                  {!clearCredentials && (
                    <>
                      <TextField
                        label="用户名（留空保留原凭据）"
                        value={editUsername}
                        onChangeText={setEditUsername}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <TextField
                        label="密码（留空保留原凭据）"
                        value={editPassword}
                        onChangeText={setEditPassword}
                        secureTextEntry
                        autoCapitalize="none"
                      />
                    </>
                  )}
                </>
              )}
              {!!error && <Notice message={error} error />}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, paddingTop: 12 }}>
              <Button
                label="移除漫画源"
                variant="danger"
                icon="trash-outline"
                onPress={() => confirmRemove(editing, true)}
                style={{ flex: 0.9, paddingHorizontal: 12 }}
              />
              <Button
                label="保存修改"
                onPress={commitEdit}
                disabled={!editName.trim() || (editing.type !== 'local' && !editAddress.trim())}
                loading={loading}
                style={{ flex: 1.1, paddingHorizontal: 12 }}
              />
            </View>
          </View>
        )}
      </FloatingPanel>
    </Screen>
  );
}
export { Sources };

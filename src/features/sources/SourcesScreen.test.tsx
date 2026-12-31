import { sourceLocation, Sources } from './SourcesScreen';
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SwipeableSourceRow } from './SourcesScreen';
import type { StoredSource } from '../../domain/models';
const mockSaveSource = jest.fn((..._args: unknown[]) => Promise.resolve(1));
const mockUpdateSource = jest.fn((..._args: unknown[]) => Promise.resolve(undefined));
const mockListSources = jest.fn((..._args: unknown[]) => Promise.resolve([] as StoredSource[]));
const mockSaveCredentials = jest.fn((..._args: unknown[]) => Promise.resolve(undefined));
const mockMigrateCredentials = jest.fn((..._args: unknown[]) => Promise.resolve(undefined));
const mockDeleteCredentials = jest.fn((..._args: unknown[]) => Promise.resolve(undefined));
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    isDark: false,
    reducedMotion: true,
    tokens: jest.requireActual('../../ui/theme').lightTokens,
  }),
}));
jest.mock('../../data/library-repository', () => ({}));
jest.mock('../../data/source-repository', () => ({
  sourceRepository: {
    list: (...args: unknown[]) => mockListSources(...args),
    save: (...args: unknown[]) => mockSaveSource(...args),
    update: (...args: unknown[]) => mockUpdateSource(...args),
    setEnabled: jest.fn(),
    remove: jest.fn(),
    rename: jest.fn(),
  },
}));
jest.mock('../../protocols', () => ({
  saveRemoteCredentials: (...args: unknown[]) => mockSaveCredentials(...args),
  migrateRemoteCredentials: (...args: unknown[]) => mockMigrateCredentials(...args),
  deleteRemoteCredentials: (...args: unknown[]) => mockDeleteCredentials(...args),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('../../ui/components/floating-panel', () => ({
  ...jest.requireActual('../../ui/components/floating-panel'),
  useMenuAnchor: () => {
    const state = jest.requireActual('../../ui/components/floating-panel').useMenuAnchor();
    return {
      ...state,
      ref: (node: unknown) => {
        state.ref.current = node ? { measureInWindow: (done: Function) => done(12, 40, 280, 56) } : null;
      },
    };
  },
  FloatingPanel: ({ visible, children }: any) => (visible ? children : null),
}));

it('keeps the source switch outside touch-blocking content and preserves row actions', () => {
  const toggle = jest.fn();
  const rename = jest.fn();
  const remove = jest.fn();
  const source = {
    id: 1,
    name: '漫画',
    type: 'local',
    endpoint: 'content://books',
    enabled: true,
    bookCount: 2,
  } as StoredSource;
  const screen = render(
    <SwipeableSourceRow source={source} onToggle={toggle} onRename={rename} onRemove={remove} />,
  );
  const control = screen.getByLabelText('启用 漫画');
  for (let parent = control.parent; parent; parent = parent.parent)
    expect(parent.props.pointerEvents).not.toBe('none');
  fireEvent(control, 'valueChange', false);
  expect(toggle).toHaveBeenCalledWith(false);
  fireEvent(screen.getByLabelText('漫画，长按重命名，向左滑显示删除'), 'longPress');
  expect(rename).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('删除漫画源 漫画'));
  expect(remove).toHaveBeenCalledTimes(1);
});

it('presents a readable folder without exposing credentials or malformed escape sequences', () => {
  expect(
    sourceLocation({
      type: 'local',
      endpoint: 'content://com.android.externalstorage.documents/tree/primary%3ABooks%2F%E6%BC%AB%E7%94%BB',
    }),
  ).toBe('Books/漫画');
  expect(sourceLocation({ type: 'local', endpoint: 'content://files/tree/%E1' })).toBe('已授权文件夹');
  expect(sourceLocation({ type: 'ftp', endpoint: 'ftp://user:pass@host/books' })).toBe('host/books');
  expect(sourceLocation({ type: 'webdav', endpoint: 'https://user:pass@nas.local:5006/dav/books' })).toBe('nas.local:5006/dav/books');
  expect(sourceLocation({ type: 'webdav', endpoint: 'webdav://192.168.1.2:5005/dav' })).toBe('192.168.1.2:5005/dav');
});

it('displays WebDAV label and saves credentials with webdav source type', async () => {
  const row = render(
    <SwipeableSourceRow
      source={{ id: 2, name: '坚果云', type: 'webdav', endpoint: 'https://dav.example.com/books', enabled: true, bookCount: 5 } as StoredSource}
      onToggle={jest.fn()}
      onRename={jest.fn()}
      onRemove={jest.fn()}
    />,
  );
  expect(row.getByText('WebDAV · dav.example.com/books')).toBeTruthy();
  row.unmount();

  const screen = render(<Sources back={jest.fn()} onBooksChanged={jest.fn()} />);
  fireEvent.press(await screen.findByLabelText('添加漫画源'));
  fireEvent.press(screen.getByLabelText('来源类型'));
  fireEvent.press(screen.getByLabelText('来源类型：WebDAV'));
  expect(screen.getByPlaceholderText('https://服务器/dav/目录')).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('显示名称'), '我的 WebDAV');
  fireEvent.changeText(screen.getByLabelText('用户名（可留空使用匿名）'), 'alice');
  fireEvent.changeText(screen.getByLabelText('密码'), 'secret');
  fireEvent.changeText(screen.getByLabelText('服务器目录'), 'https://dav.example.com/manga');
  fireEvent.press(screen.getByLabelText('保存漫画源'));
  await waitFor(() => expect(mockSaveCredentials).toHaveBeenCalledWith('https://dav.example.com/manga', 'alice', 'secret'));
  expect(mockSaveSource).toHaveBeenCalledWith('webdav', '我的 WebDAV', 'https://dav.example.com/manga');
});

it('supports full editing of remote source type, address, name, and credential migration', async () => {
  mockUpdateSource.mockClear();
  mockMigrateCredentials.mockClear();
  mockSaveCredentials.mockClear();
  mockDeleteCredentials.mockClear();
  const existing: StoredSource = {
    id: 7,
    name: 'NAS 漫画',
    type: 'smb',
    endpoint: 'smb://nas.local/manga',
    enabled: true,
    bookCount: 21,
    createdAt: 1,
  };
  mockListSources.mockResolvedValue([existing]);
  const onBooksChanged = jest.fn();
  const screen = render(<Sources back={jest.fn()} onBooksChanged={onBooksChanged} />);
  fireEvent.press(await screen.findByLabelText('编辑漫画源 NAS 漫画'));
  expect(screen.getByText('编辑漫画源')).toBeTruthy();
  expect(screen.getByLabelText('移除漫画源')).toBeTruthy();

  fireEvent.changeText(screen.getByLabelText('漫画源名称'), '家中 NAS');
  fireEvent.changeText(screen.getByLabelText('服务器目录'), 'smb://nas.local/comics');
  fireEvent.press(screen.getByLabelText('保存修改'));
  await waitFor(() =>
    expect(mockMigrateCredentials).toHaveBeenCalledWith('smb://nas.local/manga', 'smb://nas.local/comics'),
  );
  expect(mockUpdateSource).toHaveBeenCalledWith(7, {
    name: '家中 NAS',
    type: 'smb',
    endpoint: 'smb://nas.local/comics',
  });
  expect(onBooksChanged).toHaveBeenCalledTimes(1);
});

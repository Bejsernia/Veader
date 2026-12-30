import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AppShell, type FeatureComponents } from './AppShell';
import { Alert, BackHandler, Text } from 'react-native';
import { libraryRepository } from '../data/library-repository';
import { progressRepository } from '../data/progress-repository';
import { statsRepository } from '../data/stats-repository';
import type { LibrarySeries, StoredChapter } from '../domain/models';

jest.mock('../ui/theme', () => ({ ...jest.requireActual('../ui/theme'), useTheme: () => ({ isDark: false, tokens: jest.requireActual('../ui/theme').lightTokens }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../ui/components/bottom-tab-bar', () => ({ BottomTabBar: () => null }));
jest.mock('../platform/system-bars', () => ({ setNavigationBarAppearance: jest.fn() }));
jest.mock('../cache', () => ({ cleanupStaleSessionCache: async () => undefined }));
jest.mock('../reader/chapter-prefetcher', () => ({ chapterPrefetcher: { clear: async () => undefined } }));
jest.mock('../data/library-repository', () => ({ libraryRepository: { initialize: async () => undefined, listSeries: jest.fn(async () => []), listChapters: jest.fn(), getChapter: jest.fn(), acquireChapterLocal: jest.fn() } }));
jest.mock('../data/progress-repository', () => ({ progressRepository: { flush: jest.fn(), saveProgress: jest.fn() } }));
jest.mock('../data/stats-repository', () => ({ statsRepository: { recoverOpenSessions: jest.fn(async () => undefined), getSummary: jest.fn(async () => ({})) } }));

it('waits for pending progress and reloads the persisted chapter instead of a stale screen row', async () => {
  let libraryProps: any;
  let detailProps: any;
  let readerProps: any;
  const empty = () => null;
  const features = {
    Library: (props: any) => { libraryProps = props; return null; },
    SeriesDetail: (props: any) => { detailProps = props; return null; },
    DocumentReader: (props: any) => { readerProps = props; return null; },
    Categories: empty, Recent: empty, Me: empty, Sources: empty, CacheSettings: empty,
    SettingsPage: empty, ReadingStats: empty, ReaderSettings: empty,
  } as FeatureComponents;
  const stale = { id: 2, seriesId: 1, progress: 0, currentLocation: null } as StoredChapter;
  const latest = { ...stale, progress: 0.8, currentLocation: 'epub:80' };
  jest.mocked(libraryRepository.listChapters).mockResolvedValue([stale]);
  jest.mocked(libraryRepository.acquireChapterLocal).mockImplementation(async chapter => ({ chapter, release: jest.fn() }));
  let recover!: () => void;
  jest.mocked(statsRepository.recoverOpenSessions).mockImplementationOnce(() => new Promise<void>(resolve => { recover = resolve; }));
  const screen = render(<AppShell features={features} />);
  const backListeners = jest.spyOn(BackHandler, 'addEventListener');
  await waitFor(() => expect(libraryProps).toBeDefined());
  expect(libraryRepository.listSeries).not.toHaveBeenCalledWith({ refreshMetadata: true });
  expect(statsRepository.getSummary).not.toHaveBeenCalled();
  await act(async () => libraryProps.openSeries({ id: 1 }));
  let finish!: () => void;
  jest.mocked(progressRepository.flush).mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  jest.mocked(libraryRepository.getChapter).mockResolvedValue(latest);
  let opening!: Promise<void>;
  await act(async () => { opening = detailProps.openChapter(stale); });
  expect(libraryRepository.acquireChapterLocal).not.toHaveBeenCalled();
  expect(screen.getByText('正在打开章节…')).toBeTruthy();
  await act(async () => { finish(); });
  expect(libraryRepository.acquireChapterLocal).not.toHaveBeenCalled();
  await act(async () => { recover(); await opening; });
  expect(libraryRepository.getChapter).toHaveBeenCalledWith(1, 2);
  expect(libraryRepository.listChapters).toHaveBeenCalledTimes(1);
  expect(readerProps.book.currentLocation).toBe('epub:80');
  expect(readerProps.book.progress).toBe(0.8);
  expect(screen.queryByText('正在打开章节…')).toBeNull();
  expect(backListeners.mock.calls[backListeners.mock.calls.length - 1]![1]()).toBe(false);
  screen.unmount(); backListeners.mockRestore();
});

it('cancels a slow continuation, releases late results and preserves a newer opening', async () => {
  const chapter = { id: 2, seriesId: 1, remotePath: '/book.epub' } as StoredChapter;
  const series = { id: 1, currentChapterId: 2 } as LibrarySeries;
  const release = jest.fn();
  const nextRelease = jest.fn();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const empty = () => null;
  const features: FeatureComponents = {
    Library: ({ continueSeries, importing }) => (
      <Text onPress={() => continueSeries(series)}>{importing ? '刷新中' : '继续阅读'}</Text>
    ),
    DocumentReader: () => <Text>阅读器</Text>,
    SeriesDetail: empty, Categories: empty, Recent: empty, Me: empty, Sources: empty,
    CacheSettings: empty, SettingsPage: empty, ReadingStats: empty, ReaderSettings: empty,
  };
  jest.mocked(libraryRepository.listChapters).mockResolvedValue([chapter]);
  jest.mocked(libraryRepository.getChapter).mockResolvedValue(chapter);
  const finish: (() => void)[] = [];
  jest.mocked(libraryRepository.acquireChapterLocal).mockImplementation(() =>
    new Promise(resolve => {
      const cleanup = finish.length ? nextRelease : release;
      finish.push(() => resolve({ chapter, release: cleanup }));
    }),
  );
  const screen = render(<AppShell features={features} />);
  fireEvent.press(await screen.findByText('继续阅读'));
  await waitFor(() => expect(finish).toHaveLength(1));
  expect(screen.getByText('正在打开章节…')).toBeTruthy();
  expect(screen.queryByText('刷新中')).toBeNull();
  fireEvent.press(screen.getByLabelText('取消'));
  expect(screen.queryByText('正在打开章节…')).toBeNull();
  fireEvent.press(screen.getByText('继续阅读'));
  await waitFor(() => expect(finish).toHaveLength(2));
  await act(async () => finish[0]!());
  expect(release).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('阅读器')).toBeNull();
  expect(screen.getByText('正在打开章节…')).toBeTruthy();
  await act(async () => finish[1]!());
  expect(screen.getByText('阅读器')).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();
  screen.unmount();
  expect(nextRelease).toHaveBeenCalledTimes(1);
  alert.mockRestore();
});

it('retries a failed acquisition and returns to the shelf after a reader render error', async () => {
  const chapter = { id: 2, seriesId: 1, remotePath: '/book.epub' } as StoredChapter;
  const series = { id: 1, currentChapterId: 2 } as LibrarySeries;
  const release = jest.fn();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const empty = () => null;
  const features: FeatureComponents = {
    Library: ({ continueSeries }) => <Text onPress={() => continueSeries(series)}>继续阅读</Text>,
    DocumentReader: () => { throw new Error('reader render failed'); },
    SeriesDetail: empty, Categories: empty, Recent: empty, Me: empty, Sources: empty,
    CacheSettings: empty, SettingsPage: empty, ReadingStats: empty, ReaderSettings: empty,
  };
  jest.mocked(libraryRepository.listChapters).mockResolvedValue([chapter]);
  jest.mocked(libraryRepository.getChapter).mockResolvedValue(chapter);
  jest.mocked(libraryRepository.acquireChapterLocal)
    .mockRejectedValueOnce(new Error('远程源不可用'))
    .mockResolvedValueOnce({ chapter, release });
  try {
    const screen = render(<AppShell features={features} />);
    fireEvent.press(await screen.findByText('继续阅读'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('无法打开章节', '远程源不可用', expect.any(Array)));
    expect(screen.queryByText('正在打开章节…')).toBeNull();
    const retry = alert.mock.calls[0]![2]!.find(button => button.text === '重试');
    await act(async () => retry!.onPress!());
    fireEvent.press(await screen.findByLabelText('返回书架'));
    expect(screen.getByText('继续阅读')).toBeTruthy();
    expect(release).toHaveBeenCalledTimes(1);
    screen.unmount();
  } finally {
    log.mockRestore();
    alert.mockRestore();
  }
});

it('keeps the main library mounted when opening and dismissing series detail', async () => {
  const mount = jest.fn();
  const unmount = jest.fn();
  let libraryProps: any;
  let detailProps: any;
  const Library = (props: any) => {
    libraryProps = props;
    React.useEffect(() => {
      mount();
      return () => unmount();
    }, []);
    return <Text>书架内容</Text>;
  };
  const empty = () => null;
  const features: FeatureComponents = {
    Library,
    SeriesDetail: (props: any) => {
      detailProps = props;
      return <Text>作品详情</Text>;
    },
    DocumentReader: empty, Categories: empty, Recent: empty, Me: empty, Sources: empty,
    CacheSettings: empty, SettingsPage: empty, ReadingStats: empty, ReaderSettings: empty,
  };
  jest.mocked(libraryRepository.listChapters).mockResolvedValue([]);
  const screen = render(<AppShell features={features} />);
  await waitFor(() => expect(libraryProps).toBeDefined());
  await act(async () => libraryProps.openSeries({ id: 1 }));
  expect(screen.getByText('作品详情')).toBeTruthy();
  expect(mount).toHaveBeenCalledTimes(1);
  expect(unmount).not.toHaveBeenCalled();
  await act(async () => detailProps.back());
  expect(mount).toHaveBeenCalledTimes(1);
  expect(unmount).not.toHaveBeenCalled();
  screen.unmount();
});

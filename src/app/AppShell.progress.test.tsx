import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { AppShell, type FeatureComponents } from './AppShell';
import { BackHandler } from 'react-native';
import { libraryRepository } from '../data/library-repository';
import { progressRepository } from '../data/progress-repository';
import { statsRepository } from '../data/stats-repository';
import type { StoredChapter } from '../domain/models';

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
  await act(async () => { finish(); });
  expect(libraryRepository.acquireChapterLocal).not.toHaveBeenCalled();
  await act(async () => { recover(); await opening; });
  expect(libraryRepository.getChapter).toHaveBeenCalledWith(1, 2);
  expect(libraryRepository.listChapters).toHaveBeenCalledTimes(1);
  expect(readerProps.book.currentLocation).toBe('epub:80');
  expect(readerProps.book.progress).toBe(0.8);
  expect(backListeners.mock.calls[backListeners.mock.calls.length - 1]![1]()).toBe(false);
  screen.unmount(); backListeners.mockRestore();
});

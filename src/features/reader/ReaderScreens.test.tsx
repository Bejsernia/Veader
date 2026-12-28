import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, AppState, FlatList } from 'react-native';
import NativeSlider from '@react-native-community/slider';
import { ReaderMenu } from './ReaderMenu';
import { DocumentReader } from './ReaderScreens';
import { contentLoader } from '../../content/content-loader';
import { readerSettingsRepository } from '../../data/reader-settings-repository';
import type { StoredBook } from '../../domain/models';

const mockWindow = { width: 375, height: 800, scale: 1, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    isDark: false,
    reducedMotion: true,
    tokens: jest.requireActual('../../ui/theme').lightTokens,
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../ui/components/floating-panel', () => ({
  ...jest.requireActual('../../ui/components/floating-panel'),
  FloatingPanel: () => null,
}));
jest.mock('../../content', () => ({ cropPageImage: async (uri: string) => uri }));
jest.mock('../../content/content-loader', () => ({
  contentLoader: { open: jest.fn() },
  contentLocatorFromBook: (book: any) => book,
}));
jest.mock('../../cache', () => ({ invalidatePageCacheUri: jest.fn(), schedulePageCacheTrim: jest.fn() }));
jest.mock('../../data/cache-leases', () => ({ acquireCacheLease: () => () => undefined }));
jest.mock('../../data/library-repository', () => ({
  libraryRepository: { recordContentInfo: async () => undefined },
}));
jest.mock('../../data/reader-settings-repository', () => ({
  readerSettingsRepository: {
    loadGlobal: jest.fn(async () => ({ smooth: false })),
    loadBookOverrides: async () => ({}),
    saveBookOverride: async () => undefined,
  },
}));
jest.mock('../../data/stats-repository', () => ({ statsRepository: {} }));
jest.mock('../../platform/system-bars', () => ({ setNavigationBarAppearance: jest.fn() }));
jest.mock('../../platform/volume-keys', () => ({ setVolumeKeyPagingEnabled: jest.fn() }));
jest.mock('../../reader/chapter-prefetcher', () => ({ chapterPrefetcher: { take: async () => undefined } }));

const book = {
  id: 1,
  title: '测试',
  format: 'epub',
  progress: 0.4,
  currentLocation: 'epub:4',
  localUri: 'file:///book.epub',
} as StoredBook;
beforeEach(() => {
  jest.clearAllMocks();
  mockWindow.width = 375;
  mockWindow.height = 800;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  jest.mocked(readerSettingsRepository.loadGlobal).mockResolvedValue({ smooth: false });
  jest.mocked(contentLoader.open).mockImplementation(
    async () =>
      ({
        comic: {
          title: '测试',
          author: '',
          direction: 'ltr',
          pages: Array.from({ length: 11 }, (_, index) => ({ index, imageUri: 'page-' + index })),
        },
        getPage: jest.fn(async (index: number) => ({ index, uri: 'file:///page.png' })),
        retry: async () => 'file:///page.png',
        close: async () => undefined,
      }) as any,
  );
});

it.each(['epub', 'pdf', 'mobi'] as const)(
  'restores %s progress, then retains the new page across rotation without reopening content',
  async (format) => {
    const onProgress = jest.fn(async (): Promise<void> => undefined);
    const element = (
      <DocumentReader
        book={{ ...book, format, currentLocation: `${format}:4` }}
        back={jest.fn()}
        onProgress={onProgress}
      />
    );
    const screen = render(element);
    await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith(0.4, `${format}:4`));
    const session = await jest.mocked(contentLoader.open).mock.results[0]!.value;
    expect(session.getPage).toHaveBeenNthCalledWith(1, 4, expect.anything());
    let pager = screen.UNSAFE_getByType(FlatList);
    expect(pager.props.initialScrollIndex).toBe(4);
    fireEvent(pager, 'scrollBeginDrag');
    fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 375 * 7, y: 0 } } });
    await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith(0.7, `${format}:7`));
    const staleMomentum = pager.props.onMomentumScrollEnd;
    mockWindow.width = 800;
    mockWindow.height = 375;
    screen.rerender(React.cloneElement(element));
    pager = screen.UNSAFE_getByType(FlatList);
    expect(pager.props.initialScrollIndex).toBe(7);
    await act(async () => {
      staleMomentum({ nativeEvent: { contentOffset: { x: 0, y: 0 } } });
      pager.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 0, y: 0 } } });
    });
    expect(contentLoader.open).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenLastCalledWith(0.7, `${format}:7`);
    screen.unmount();
  },
);

it.each([
  ['ltr', 'single'],
  ['rtl', 'single'],
  ['vertical', 'single'],
  ['ltr', 'double'],
  ['rtl', 'double'],
  ['vertical', 'double'],
] as const)(
  'keeps the exact saved page in %s/%s layout through both rotations',
  async (readingDirection, pageMode) => {
    jest
      .mocked(readerSettingsRepository.loadGlobal)
      .mockResolvedValue({ smooth: false, readingDirection, pageMode });
    const onProgress = jest.fn(async (): Promise<void> => undefined);
    const element = (
      <DocumentReader
        book={{ ...book, progress: 0.7, currentLocation: 'epub:7' }}
        back={jest.fn()}
        onProgress={onProgress}
      />
    );
    const screen = render(element);
    await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith(0.7, 'epub:7'));
    const group = Math.floor((readingDirection === 'rtl' ? 3 : 7) / (pageMode === 'double' ? 2 : 1));
    for (const [width, height] of [
      [800, 375],
      [375, 800],
    ]) {
      mockWindow.width = width!;
      mockWindow.height = height!;
      screen.rerender(React.cloneElement(element));
      const pager = screen.UNSAFE_getByType(FlatList);
      expect(pager.props.initialScrollIndex).toBe(group);
      await act(async () =>
        pager.props.onMomentumScrollEnd({
          nativeEvent: { contentOffset: { x: group * width!, y: group * height! } },
        }),
      );
      expect(onProgress).toHaveBeenLastCalledWith(0.7, 'epub:7');
    }
    expect(contentLoader.open).toHaveBeenCalledTimes(1);
    screen.unmount();
  },
);

it('flushes on background and waits for saving before returning; save failure keeps the reader open', async () => {
  const back = jest.fn();
  const onProgress = jest.fn(async (): Promise<void> => undefined);
  const listenerSpy = jest.spyOn(AppState, 'addEventListener');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const screen = render(<DocumentReader book={book} back={back} onProgress={onProgress} />);
  await waitFor(() => expect(onProgress).toHaveBeenCalled());
  const progressListener = listenerSpy.mock.calls[0]![1];
  await act(async () => progressListener('background'));
  expect(onProgress).toHaveBeenLastCalledWith(0.4, 'epub:4');
  // Opening the menu exposes the reader's return action.
  const pager = screen.UNSAFE_getByType(FlatList);
  fireEvent(pager, 'touchStart', { nativeEvent: { pageX: 180, pageY: 200 } });
  fireEvent(pager, 'touchEnd');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  onProgress.mockRejectedValueOnce(new Error('disk busy'));
  fireEvent.press(screen.getByLabelText('返回作品'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('进度保存失败', expect.any(String)));
  expect(back).not.toHaveBeenCalled();
  let finish!: () => void;
  onProgress.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.press(screen.getByLabelText('返回作品'));
  await act(async () => undefined);
  expect(back).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(back).toHaveBeenCalledTimes(1);
  screen.unmount();
  listenerSpy.mockRestore();
  alert.mockRestore();
  warn.mockRestore();
});

it('retries a failed chapter without saving progress until the original page is restored', async () => {
  jest.mocked(contentLoader.open).mockRejectedValueOnce(new Error('网络不可用'));
  const onProgress = jest.fn();
  const screen = render(<DocumentReader book={book} back={jest.fn()} onProgress={onProgress} />);
  expect(await screen.findByText('网络不可用')).toBeTruthy();
  expect(onProgress).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('重试'));
  await waitFor(() => expect(onProgress).toHaveBeenCalledWith(0.4, 'epub:4'));
  expect(contentLoader.open).toHaveBeenCalledTimes(2);
  expect(screen.UNSAFE_getByType(FlatList).props.initialScrollIndex).toBe(4);
  expect(screen.queryByText('网络不可用')).toBeNull();
  screen.unmount();
});

it('does not overwrite history when content has an empty page table', async () => {
  jest
    .mocked(contentLoader.open)
    .mockResolvedValueOnce({ comic: { pages: [] }, close: async () => undefined } as any);
  const onProgress = jest.fn();
  const screen = render(<DocumentReader book={book} back={jest.fn()} onProgress={onProgress} />);
  await waitFor(() => expect(screen.getByText('章节页表为空，已保留原阅读进度，请重新打开。')).toBeTruthy());
  screen.unmount();
  await act(async () => undefined);
  expect(onProgress).not.toHaveBeenCalled();
});

it.each(
  ['ltr', 'rtl', 'vertical'].flatMap((readingDirection) =>
    [true, false].map((smooth) => ({ readingDirection, smooth })),
  ),
)(
  'turns exactly one $readingDirection spread without native callbacks (smooth=$smooth)',
  async ({ readingDirection, smooth }) => {
    jest.mocked(readerSettingsRepository.loadGlobal).mockResolvedValue({
      smooth,
      readingDirection: readingDirection as 'ltr' | 'rtl' | 'vertical',
      pageMode: 'double',
    });
    const onProgress = jest.fn(async () => undefined);
    const screen = render(<DocumentReader book={book} onProgress={onProgress} back={jest.fn()} />);
    await waitFor(() => expect(onProgress).toHaveBeenCalled());
    const pager = screen.UNSAFE_getByType(FlatList);
    const start = { pageX: readingDirection === 'rtl' ? 40 : 340, pageY: 720 };
    const touch = (type: string, point: object) => fireEvent(pager, type, { nativeEvent: point });
    touch('touchStart', start);
    touch(
      'touchEnd',
      readingDirection === 'vertical' ? { pageX: 160, pageY: 718 } : { pageX: start.pageX, pageY: 520 },
    );
    touch('touchStart', start);
    touch('touchStart', { ...start, touches: [{}, {}] });
    touch('touchEnd', start);
    expect(onProgress).toHaveBeenCalledTimes(1);
    touch('touchStart', start);
    touch('touchEnd', start);
    expect(onProgress).toHaveBeenLastCalledWith(0.6, 'epub:6');
    screen.unmount();
  },
);

it.each(['ltr', 'rtl', 'vertical'] as const)(
  'crosses the %s last spread once, after saving',
  async (readingDirection) => {
    jest
      .mocked(readerSettingsRepository.loadGlobal)
      .mockResolvedValue({ readingDirection, pageMode: 'double' });
    const onSelectChapter = jest.fn();
    const onProgress = jest.fn(async () => undefined);
    const chapters = [1, 2].map((id) => ({
      ...book,
      id,
      chapterNumber: id,
      originalName: String(id),
    })) as import('../../domain/models').StoredChapter[];
    const screen = render(
      <DocumentReader
        book={book}
        chapters={chapters}
        initialPosition="end"
        onSelectChapter={onSelectChapter}
        onProgress={onProgress}
        back={jest.fn()}
      />,
    );
    await waitFor(() => expect(onProgress).toHaveBeenCalledWith(1, 'epub:10'));
    const pager = screen.UNSAFE_getByType(FlatList);
    for (let i = 0; i < 2; i++) {
      fireEvent(pager, 'touchStart', { nativeEvent: { pageX: 180, pageY: 400 } });
      fireEvent(pager, 'touchEnd', {
        nativeEvent:
          readingDirection === 'vertical'
            ? { pageX: 180, pageY: 80 }
            : { pageX: readingDirection === 'rtl' ? 350 : 10, pageY: 400 },
      });
    }
    await waitFor(() => expect(onSelectChapter).toHaveBeenCalledTimes(1));
    expect(onSelectChapter).toHaveBeenCalledWith(chapters[1], 'start');
    screen.unmount();
  },
);

it.each(['ltr', 'rtl', 'vertical'] as const)(
  'previews %s progress without seeking until release',
  (direction) => {
    const seek = jest.fn();
    const dragging = { current: false };
    const screen = render(
      <ReaderMenu
        visible
        comic={{ pages: Array(11), title: 'Test' } as any}
        currentPage={2}
        readingDirection={direction}
        notch={false}
        sliderDraggingRef={dragging}
        back={jest.fn()}
        openDirectory={jest.fn()}
        openSettings={jest.fn()}
        onSeek={seek}
      />,
    );
    const slider = screen.UNSAFE_getByType(NativeSlider);
    expect(slider.props.inverted).toBe(direction === 'rtl');
    fireEvent(slider, 'slidingStart', 2);
    fireEvent(slider, 'valueChange', 7);
    expect(screen.getByLabelText('第 8 页，共 11 页')).toBeTruthy();
    expect(seek).not.toHaveBeenCalled();
    fireEvent(slider, 'slidingComplete', 10);
    fireEvent(slider, 'valueChange', 10);
    expect(dragging.current).toBe(false);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenCalledWith(10);
  },
);

import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { Alert, AppState, DeviceEventEmitter, FlatList } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ZoomablePage } from './ZoomablePage';
import * as Haptics from 'expo-haptics';

import { ReaderMenu } from './ReaderMenu';
import { DocumentReader } from './ReaderScreens';
import { contentLoader } from '../../content/content-loader';
import { statsRepository } from '../../data/stats-repository';
import { readerSettingsRepository } from '../../data/reader-settings-repository';
import type { StoredBook } from '../../domain/models';

const mockWindow = { width: 375, height: 800, scale: 1, fontScale: 1 };
let mockReducedMotion = true;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    isDark: false,
    reducedMotion: mockReducedMotion,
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
    saveBookOverride: jest.fn(async () => undefined),
  },
}));
jest.mock('../../data/stats-repository', () => ({
  statsRepository: {
    startSession: jest.fn(async () => 10),
    recordPageViewed: jest.fn(async () => undefined),
    finishSession: jest.fn(async () => undefined),
    pauseSession: jest.fn(async () => undefined),
    resumeSession: jest.fn(async () => undefined),
  },
}));
jest.mock('../../platform/system-bars', () => ({ setNavigationBarAppearance: jest.fn() }));
jest.mock('../../platform/volume-keys', () => ({ setVolumeKeyPagingEnabled: jest.fn() }));
jest.mock('../../reader/chapter-prefetcher', () => ({ chapterPrefetcher: { take: async () => undefined } }));

// Jest has no native viewport, so FlatList can omit the restored cell.
function tap(screen: ReturnType<typeof render>, x: number, y: number) {
  const pager = screen.UNSAFE_getByType(FlatList);
  const index = pager.props.initialScrollIndex;
  const cell = pager.props.renderItem({ item: pager.props.data[index], index });
  expect(cell.props.active).toBe(true);
  act(() => cell.props.onTap(x, y));
}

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
  mockReducedMotion = true;
  mockWindow.fontScale = 1;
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
    const group = pageMode === 'double' ? (readingDirection === 'rtl' ? 1 : 4) : readingDirection === 'rtl' ? 3 : 7;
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

function rulerPan(screen: ReturnType<typeof render>) {
  const detector = screen.UNSAFE_getAllByType(GestureDetector).find((node) => {
    const g = node.props.gesture;
    const list = g?.toGestureArray?.() ?? [];
    return list.length === 1 && list[0]?.handlerName === 'PanGestureHandler';
  });
  expect(detector).toBeTruthy();
  const pan = detector!.props.gesture;
  return pan.handlers;
}

it('flushes on background and waits for saving before returning; save failure keeps the reader open', async () => {
  const back = jest.fn();
  const onProgress = jest.fn(async (): Promise<void> => undefined);
  const listenerSpy = jest.spyOn(AppState, 'addEventListener');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const screen = render(<DocumentReader book={book} back={back} onProgress={onProgress} />);
  await waitFor(() => expect(onProgress).toHaveBeenCalled());
  const progressListener = listenerSpy.mock.calls[0]![1];
  act(() => DeviceEventEmitter.emit('veaderVolumeKey', 'down'));
  await act(async () => progressListener('background'));
  expect(onProgress).toHaveBeenLastCalledWith(0.5, 'epub:5');
  // Opening the menu exposes the reader's return action.
  tap(screen, 180, 200);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const pan = rulerPan(screen);
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -20, velocityX: -100 });
    pan.onEnd({ velocityX: 0 }, true);
  });
  onProgress.mockRejectedValueOnce(new Error('disk busy'));
  fireEvent.press(screen.getByLabelText('返回作品'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('进度保存失败', expect.any(String)));
  expect(back).not.toHaveBeenCalled();
  expect(onProgress).toHaveBeenLastCalledWith(0.7, 'epub:7');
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
  expect(onProgress).toHaveBeenLastCalledWith(0.7, 'epub:7');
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
    tap(screen, start.pageX, start.pageY);
    await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith(0.5, 'epub:5'));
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
    const pan = rulerPan(screen);
    const sign = direction === 'rtl' ? 1 : -1;
    act(() => {
      pan.onStart({ translationX: 0, velocityX: 0 });
      pan.onUpdate({ translationX: sign * 50, velocityX: sign * 100 });
    });
    expect(screen.getByLabelText('第 8 页，共 11 页')).toBeTruthy();
    expect(Haptics.selectionAsync).toHaveBeenCalled();
    act(() => {
      pan.onFinalize({}, false);
    });
    expect(screen.getByLabelText('第 3 页，共 11 页')).toBeTruthy();
    expect(seek).not.toHaveBeenCalled();
    act(() => {
      pan.onStart({ translationX: 0, velocityX: 0 });
      pan.onUpdate({ translationX: sign * 50, velocityX: sign * 4000 });
      pan.onEnd({ velocityX: sign * 4000 }, true);
      pan.onEnd({ velocityX: sign * 4000 }, true);
    });
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    expect(dragging.current).toBe(false);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenCalledWith(10);
  },
);

it('renders one tick per page without half-page ticks and uses a single animated strip', () => {
  const screen = render(
    <ReaderMenu
      visible
      comic={{ pages: Array(11), title: 'Ticks' } as any}
      currentPage={2}
      readingDirection="ltr"
      notch={false}
      sliderDraggingRef={{ current: false }}
      back={jest.fn()}
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={jest.fn()}
    />,
  );
  const ruler = screen.getByLabelText('阅读进度');
  const ticks = within(ruler).getAllByTestId(/^ruler-tick-/);
  expect(ticks).toHaveLength(11);
  const accent = jest.requireActual('../../ui/theme').lightTokens.colors.accent;
  for (const tick of ticks) {
    expect(tick.props.style.backgroundColor).not.toBe(accent);
  }
  expect(within(ruler).getAllByTestId('ruler-strip')).toHaveLength(1);
  const animatedViews = screen.UNSAFE_getAllByType(
    jest.requireMock('react-native-reanimated').default.View,
  );
  const stripViews = animatedViews.filter((node) => node.props.testID === 'ruler-strip');
  expect(stripViews).toHaveLength(1);
});

it('uses pixel-domain decay inertia on fast flick, holds exact page on pause/moderate release, and snaps off-integer with spring', () => {
  mockReducedMotion = false;
  const reanimated = jest.requireMock('react-native-reanimated');
  const decaySpy = jest.spyOn(reanimated, 'withDecay');
  const springSpy = jest.spyOn(reanimated, 'withSpring');
  const seek = jest.fn();
  const dragging = { current: false };
  const screen = render(
    <ReaderMenu
      visible
      comic={{ pages: Array(30), title: 'Inertia' } as any}
      currentPage={5}
      readingDirection="ltr"
      notch={false}
      sliderDraggingRef={dragging}
      back={jest.fn()}
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={seek}
    />,
  );
  const pan = rulerPan(screen);
  const nowSpy = jest.spyOn(Date, 'now');
  nowSpy.mockReturnValue(1000);
  // Fast flick, immediate release -> withDecay in pixel domain (29 * 10 = 290)
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -30, velocityX: -800 });
    pan.onEnd({ velocityX: -800 }, true);
  });
  expect(decaySpy).toHaveBeenCalledWith(
    expect.objectContaining({ deceleration: 0.997, clamp: [0, 290] }),
    expect.any(Function),
  );

  // Moderate velocity below 420 -> NO decay, lands on exact integer page held
  decaySpy.mockClear();
  springSpy.mockClear();
  seek.mockClear();
  nowSpy.mockReturnValue(2000);
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -30, velocityX: -250 });
    pan.onEnd({ velocityX: -250 }, true);
  });
  expect(decaySpy).not.toHaveBeenCalled();
  expect(seek).toHaveBeenCalledWith(8);

  // Hold still >= 80ms even with high residual velocityX -> NO decay
  decaySpy.mockClear();
  springSpy.mockClear();
  seek.mockClear();
  nowSpy.mockReturnValue(3000);
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -20, velocityX: -400 });
  });
  nowSpy.mockReturnValue(3120);
  act(() => {
    pan.onEnd({ velocityX: -800 }, true);
  });
  expect(decaySpy).not.toHaveBeenCalled();
  expect(seek).toHaveBeenCalledWith(7);

  // Slow release off-integer -> NO decay, snaps via critically damped withSpring
  decaySpy.mockClear();
  springSpy.mockClear();
  nowSpy.mockReturnValue(4000);
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -12, velocityX: -40 });
    pan.onEnd({ velocityX: -40 }, true);
  });
  expect(decaySpy).not.toHaveBeenCalled();
  expect(springSpy).toHaveBeenCalledWith(
    expect.any(Number),
    expect.objectContaining({ damping: 30, stiffness: 420, mass: 0.5 }),
    expect.any(Function),
  );
  nowSpy.mockRestore();
  decaySpy.mockRestore();
  springSpy.mockRestore();
});

it('fires haptics only when a tick crosses the center needle, not halfway between ticks', () => {
  const screen = render(
    <ReaderMenu
      visible
      comic={{ pages: Array(30), title: 'Crossing' } as any}
      currentPage={5}
      readingDirection="ltr"
      notch={false}
      sliderDraggingRef={{ current: false }}
      back={jest.fn()}
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={jest.fn()}
    />,
  );
  const pan = rulerPan(screen);
  jest.mocked(Haptics.selectionAsync).mockClear();
  jest.mocked(Haptics.impactAsync).mockClear();
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -5, velocityX: -30 }); // halfway between ticks 5 and 6
  });
  expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
  act(() => {
    pan.onUpdate({ translationX: -9.5, velocityX: -30 }); // reaches tick 6 needle crossing
  });
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
});

it('throttles rapid minor haptics on the UI thread and coalesces previews to the latest tick', () => {
  const screen = render(
    <ReaderMenu
      visible
      comic={{ pages: Array(30), title: 'Coalesce' } as any}
      currentPage={5}
      readingDirection="ltr"
      notch={false}
      sliderDraggingRef={{ current: false }}
      back={jest.fn()}
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={jest.fn()}
    />,
  );
  const pan = rulerPan(screen);
  const nowSpy = jest.spyOn(Date, 'now');
  jest.mocked(Haptics.selectionAsync).mockClear();
  jest.mocked(Haptics.impactAsync).mockClear();
  nowSpy.mockReturnValue(5000);
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -10, velocityX: -50 }); // page 7 (logical 6, minor) -> fires
    nowSpy.mockReturnValue(5010);
    pan.onUpdate({ translationX: -20, velocityX: -50 }); // page 8 (logical 7, minor, +10ms < 34ms) -> throttled
    nowSpy.mockReturnValue(5040);
    pan.onUpdate({ translationX: -30, velocityX: -50 }); // page 9 (logical 8, minor, +40ms >= 34ms) -> fires
  });
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText('第 9 页，共 30 页')).toBeTruthy();
  nowSpy.mockRestore();
});

it('keeps periodic UI-thread ticks mounted across large jumps on long chapters', () => {
  const screen = render(
    <ReaderMenu
      visible
      comic={{ pages: Array(419), title: 'Long' } as any}
      currentPage={3}
      readingDirection="rtl"
      notch={false}
      sliderDraggingRef={{ current: false }}
      back={jest.fn()}
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={jest.fn()}
    />,
  );
  const ruler = screen.getByLabelText('阅读进度');
  expect(within(ruler).getByTestId('ruler-periodic-ticks')).toBeTruthy();
  expect(within(ruler).getAllByTestId(/^ruler-periodic-tick-/)).toHaveLength(70);
  expect(within(ruler).getByTestId('ruler-endpoint-start')).toBeTruthy();
  expect(within(ruler).getByTestId('ruler-endpoint-end')).toBeTruthy();
  screen.rerender(
    <ReaderMenu
      visible
      comic={{ pages: Array(419), title: 'Long' } as any}
      currentPage={203}
      readingDirection="rtl"
      notch={false}
      sliderDraggingRef={{ current: false }}
      back={jest.fn()}
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={jest.fn()}
    />,
  );
  expect(within(ruler).getByTestId('ruler-periodic-ticks')).toBeTruthy();
  expect(within(ruler).getAllByTestId(/^ruler-periodic-tick-/)).toHaveLength(70);
});

it('animates a smooth fade/scale settle when seeking via the ruler with motion enabled', async () => {
  mockReducedMotion = false;
  const reanimated = jest.requireMock('react-native-reanimated');
  const timingSpy = jest.spyOn(reanimated, 'withTiming');
  const onProgress = jest.fn(async (): Promise<void> => undefined);
  const screen = render(<DocumentReader book={book} back={jest.fn()} onProgress={onProgress} />);
  await waitFor(() => expect(onProgress).toHaveBeenCalled());
  tap(screen, 180, 200);
  timingSpy.mockClear();
  const pan = rulerPan(screen);
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -20, velocityX: -100 });
    pan.onEnd({ velocityX: 0 }, true);
  });
  expect(timingSpy).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 220 }));
  expect(onProgress).toHaveBeenLastCalledWith(0.4, 'epub:4');
  timingSpy.mockRestore();
  screen.unmount();
});

it.each(['ltr', 'rtl'] as const)('re-pairs %s at the exact saved page without reopening', async readingDirection => {
  jest.mocked(readerSettingsRepository.loadGlobal).mockResolvedValue({ pageMode: 'double', readingDirection });
  const onProgress = jest.fn();
  const element = <DocumentReader book={book} onProgress={onProgress} back={jest.fn()} />;
  const screen = render(element);
  await waitFor(() => expect(onProgress).toHaveBeenCalledWith(0.4, 'epub:4'));
  tap(screen, 180, 200);
  const pager = screen.UNSAFE_getByType(FlatList);
  const indices = (group: { page: { index: number } }[]) => group.map(item => item.page.index);
  expect(indices(pager.props.data[pager.props.initialScrollIndex])).toEqual(readingDirection === 'rtl' ? [4, 3] : [3, 4]);
  const oldScroll = pager.props.onScroll;
  const origin = pager.props.initialScrollIndex;
  const offset = (group: number) => ({ nativeEvent: { contentOffset: { x: group * 375, y: 0 } } });
  act(() => oldScroll(offset(origin)));
  expect(screen.getByLabelText('第 5 页，共 11 页')).toBeTruthy();
  fireEvent(pager, 'scrollBeginDrag');
  act(() => oldScroll(offset(origin + (readingDirection === 'rtl' ? -1 : 1))));
  expect(screen.getByLabelText('第 6 页，共 11 页')).toBeTruthy();
  act(() => oldScroll(offset(origin)));
  expect(screen.getByLabelText('第 5 页，共 11 页')).toBeTruthy();
  fireEvent(pager, 'momentumScrollEnd', offset(origin));
  fireEvent.press(screen.getByLabelText(/双页配对，封面单独成页/));
  expect(readerSettingsRepository.saveBookOverride).toHaveBeenCalledWith(book.id, 'doubleCoverSolo', false);
  expect(screen.getByText('1-2|3-4')).toBeTruthy();
  const paired = screen.UNSAFE_getByType(FlatList);
  expect(paired.props.initialScrollIndex).toBe(readingDirection === 'rtl' ? 3 : 2);
  expect(indices(paired.props.data[paired.props.initialScrollIndex])).toEqual(readingDirection === 'rtl' ? [5, 4] : [4, 5]);
  act(() => oldScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }));
  expect(screen.getByLabelText('第 5 页，共 11 页')).toBeTruthy();
  mockWindow.width = 800;
  mockWindow.height = 375;
  mockWindow.fontScale = 1.6;
  screen.rerender(React.cloneElement(element));
  expect(screen.UNSAFE_getByType(FlatList).props.initialScrollIndex).toBe(readingDirection === 'rtl' ? 3 : 2);
  fireEvent.press(screen.getByLabelText(/双页配对，第 1、2 页配对/));
  expect(screen.getByText('1|2-3')).toBeTruthy();
  const restored = screen.UNSAFE_getByType(FlatList);
  act(() => restored.props.onScroll({ nativeEvent: { contentOffset: { x: origin * 800, y: 0 } } }));
  expect(screen.getByLabelText('第 5 页，共 11 页')).toBeTruthy();
  expect(onProgress).toHaveBeenCalledTimes(1);
  expect(contentLoader.open).toHaveBeenCalledTimes(1);
  screen.unmount();
});

it('hides pairing in single mode and blocks volume paging only while the menu is open', async () => {
  const onProgress = jest.fn();
  const screen = render(<DocumentReader book={book} onProgress={onProgress} back={jest.fn()} />);
  await waitFor(() => expect(onProgress).toHaveBeenCalledTimes(1));
  tap(screen, 180, 200);
  expect(screen.queryByLabelText(/双页配对/)).toBeNull();
  act(() => {
    DeviceEventEmitter.emit('veaderVolumeKey', 'up');
    DeviceEventEmitter.emit('veaderVolumeKey', 'down');
  });
  expect(onProgress).toHaveBeenCalledTimes(1);
  tap(screen, 180, 200);
  act(() => DeviceEventEmitter.emit('veaderVolumeKey', 'down'));
  await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith(0.5, 'epub:5'));
  screen.unmount();
});

it('keeps raw tap releases out of paging and menu actions when double tapping', async () => {
  const onProgress = jest.fn();
  const screen = render(<DocumentReader book={book} onProgress={onProgress} back={jest.fn()} />);
  await waitFor(() => expect(onProgress).toHaveBeenCalledTimes(1));
  const pager = screen.UNSAFE_getByType(FlatList);
  for (const x of [340, 180]) {
    for (let i = 0; i < 2; i++) {
      const event = { nativeEvent: { pageX: x, pageY: 250 } };
      fireEvent(pager, 'touchStart', event);
      fireEvent(pager, 'touchEnd', event);
    }
    expect(screen.queryByLabelText('阅读进度')).toBeNull();
    expect(onProgress).toHaveBeenCalledTimes(1);
  }
  screen.unmount();
});

it.each([true, false])('prioritizes double tap and restores zoom with reduced motion=%s', reducedMotion => {
  mockReducedMotion = reducedMotion;
  const animation = jest.requireMock('react-native-reanimated');
  const timing = jest.spyOn(animation, 'withTiming');
  const onTap = jest.fn();
  const onZoomChange = jest.fn();
  const screen = render(
    <ZoomablePage width={375} height={800} active zoomed={false} first={false} last={false}
      vertical={false} onTap={onTap} onZoomChange={onZoomChange} onEdge={jest.fn()}>
      {null}
    </ZoomablePage>,
  );
  const gesture = screen.UNSAFE_getByType(GestureDetector).props.gesture;
  gesture.prepare();
  const [double, single] = gesture.toGestureArray().filter(
    (item: ReturnType<typeof Gesture.Tap>) => item.handlerName === 'TapGestureHandler',
  );
  expect(double.config.numberOfTaps).toBe(2);
  expect(single.config.requireToFail).toContain(double);
  const point = { x: 300, y: 250 };
  const fail = jest.fn();
  single.handlers.onTouchesDown({ numberOfTouches: 2 }, { fail });
  double.handlers.onTouchesDown({ numberOfTouches: 2 }, { fail });
  expect(fail).toHaveBeenCalledTimes(2);
  single.handlers.onEnd(point, false);
  double.handlers.onEnd(point, true);
  double.handlers.onEnd(point, true);
  expect(timing.mock.calls.map(call => call[0])).toEqual(reducedMotion ? [] : [-112.5, 150, 2, 0, 0, 1]);
  timing.mockRestore();
  expect(onZoomChange.mock.calls).toEqual([[true], [false]]);
  expect(onTap).not.toHaveBeenCalled();
  single.handlers.onEnd(point, true);
  expect(onTap).toHaveBeenCalledWith(300, 250);
  screen.unmount();
});

it('removes double-tap wait delay when doubleTapZoom is disabled', () => {
  const onTap = jest.fn();
  const screen = render(
    <ZoomablePage width={375} height={800} active zoomed={false} doubleTapZoom={false} first={false} last={false}
      vertical={false} onTap={onTap} onZoomChange={jest.fn()} onEdge={jest.fn()}>
      {null}
    </ZoomablePage>,
  );
  const gesture = screen.UNSAFE_getByType(GestureDetector).props.gesture;
  gesture.prepare();
  const taps = gesture.toGestureArray().filter(
    (item: ReturnType<typeof Gesture.Tap>) => item.handlerName === 'TapGestureHandler',
  );
  expect(taps).toHaveLength(1);
  expect(taps[0].config.requireToFail ?? []).toHaveLength(0);
  taps[0].handlers.onEnd({ x: 120, y: 200 }, true);
  expect(onTap).toHaveBeenCalledWith(120, 200);
  screen.unmount();
});

it('saves the last turn before crossing a chapter even inside the debounce window', async () => {
  const onProgress = jest.fn();
  const onSelectChapter = jest.fn();
  const chapters = [1, 2].map(id => ({ ...book, id, chapterNumber: id })) as import('../../domain/models').StoredChapter[];
  const screen = render(
    <DocumentReader book={{ ...book, currentLocation: 'epub:9' }} chapters={chapters}
      onProgress={onProgress} onSelectChapter={onSelectChapter} back={jest.fn()} />,
  );
  await waitFor(() => expect(onProgress).toHaveBeenCalledWith(0.9, 'epub:9'));
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  try {
    act(() => DeviceEventEmitter.emit('veaderVolumeKey', 'down'));
    expect(onProgress).toHaveBeenCalledTimes(1);
    await act(async () => { DeviceEventEmitter.emit('veaderVolumeKey', 'down'); });
    expect(onProgress).toHaveBeenLastCalledWith(1, 'epub:10');
    expect(onSelectChapter).toHaveBeenCalledWith(chapters[1], 'start');
    expect(onProgress.mock.invocationCallOrder[1]).toBeLessThan(onSelectChapter.mock.invocationCallOrder[0]!);
    act(() => jest.advanceTimersByTime(400));
    expect(onProgress).toHaveBeenCalledTimes(2);
  } finally {
    screen.unmount();
    jest.useRealTimers();
  }
});

it('coalesces rapid turns and flushes the latest page before the statistics session ends', async () => {
  const onProgress = jest.fn();
  const screen = render(
    <DocumentReader book={{ ...book, seriesId: 3 } as StoredBook} back={jest.fn()} onProgress={onProgress} />,
  );
  await waitFor(() => expect(statsRepository.recordPageViewed).toHaveBeenCalledTimes(1));
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  try {
    const next = () => act(() => DeviceEventEmitter.emit('veaderVolumeKey', 'down'));
    next();
    act(() => jest.advanceTimersByTime(200));
    next();
    act(() => jest.advanceTimersByTime(349));
    expect(onProgress).toHaveBeenCalledTimes(1);
    expect(statsRepository.recordPageViewed).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress).toHaveBeenLastCalledWith(0.6, 'epub:6');
    expect(statsRepository.recordPageViewed).toHaveBeenCalledTimes(2);
    expect(statsRepository.recordPageViewed).toHaveBeenLastCalledWith({ sessionId: 10, bookId: 1, pageIndex: 6 });
    next();
    await act(async () => screen.unmount());
    expect(onProgress).toHaveBeenLastCalledWith(0.7, 'epub:7');
    expect(statsRepository.recordPageViewed).toHaveBeenLastCalledWith({ sessionId: 10, bookId: 1, pageIndex: 7 });
    expect(statsRepository.finishSession).toHaveBeenCalledWith(10);
    act(() => jest.advanceTimersByTime(400));
    expect(onProgress).toHaveBeenCalledTimes(3);
    expect(statsRepository.recordPageViewed).toHaveBeenCalledTimes(3);
  } finally {
    jest.useRealTimers();
  }
});

it.each([true,false])('shows actual paired groups on the RTL ruler, solo=%s', doubleCoverSolo => {
  const seek = jest.fn();
  const screen = render(<ReaderMenu visible comic={{pages:Array(5),title:'paired'} as any}
    currentPage={0} readingDirection="rtl" pageMode="double" doubleCoverSolo={doubleCoverSolo}
    notch={false} sliderDraggingRef={{current:false}} back={jest.fn()} openDirectory={jest.fn()}
    openSettings={jest.fn()} onSeek={seek} />);
  const ruler = screen.getByLabelText('阅读进度');
  expect(within(ruler).getByText(doubleCoverSolo ? '2–3' : '1–2')).toBeTruthy();
  expect(within(ruler).getByText(doubleCoverSolo ? '4–5' : '5')).toBeTruthy();
  fireEvent(ruler,'accessibilityAction',{nativeEvent:{actionName:'increment'}});
  expect(seek).toHaveBeenCalledWith(doubleCoverSolo ? 1 : 2);
});

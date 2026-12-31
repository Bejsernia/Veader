import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { FlatList } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { ReaderMenu } from './ReaderMenu';
import { PageOverviewSheet } from './PageOverviewSheet';
import { ReaderSettingsFields } from './ReaderSettingsFields';
import { resolveCanvasAppearance } from '../../preferences';
import type { StoredBook, StoredChapter } from '../../domain/models';
import type { PageLoader } from '../../reader/page-loader';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../ui/components/floating-panel', () => ({
  ...jest.requireActual('../../ui/components/floating-panel'),
  FloatingPanel: ({ visible, children }: any) => (visible ? children : null),
  useMenuAnchor: () => {
    const state = jest.requireActual('../../ui/components/floating-panel').useMenuAnchor();
    return {
      ...state,
      ref: (node: unknown) => {
        state.ref.current = node ? { measureInWindow: (done: Function) => done(12, 40, 280, 56) } : null;
      },
    };
  },
}));
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    isDark: true,
    reducedMotion: true,
    tokens: jest.requireActual('../../ui/theme').darkTokens,
  }),
}));

function fakePageLoader(uriMap: Record<number, string> = {}): PageLoader {
  return {
    getState: (index: number) => ({
      index,
      status: uriMap[index] ? 'ready' : 'queued',
      uri: uriMap[index],
    }),
    subscribe: () => () => undefined,
    load: jest.fn(async (index: number) => ({ index, uri: uriMap[index] ?? `file:///p${index}.jpg` })),
  } as unknown as PageLoader;
}

const sampleBook = {
  id: 1,
  title: '富江',
  author: '伊藤润二',
  format: 'epub',
  localUri: 'file:///tomie.epub',
  originalName: 'tomie.epub',
  fileSize: 100,
  coverUri: 'file:///cover.jpg',
  progress: 0,
  currentLocation: 'epub:0',
  addedAt: 1,
  updatedAt: 1,
} as StoredBook;

it('matches single-page overview to single mode and hides the text page list for single chapters', () => {
  const onSelectPage = jest.fn();
  const onRemoveBookmark = jest.fn();
  const onClose = jest.fn();
  const loader = fakePageLoader({ 0: 'file:///0.jpg', 1: 'file:///1.jpg', 2: 'file:///2.jpg' });

  const screen = render(
    <PageOverviewSheet
      visible
      initialTab="grid"
      pageMode="single"
      comic={{
        title: '富江',
        author: '伊藤润二',
        direction: 'rtl',
        pages: Array.from({ length: 7 }, (_, index) => ({ index, imageUri: `p-${index}` })),
      }}
      book={sampleBook}
      chapters={[]}
      currentPage={2}
      readingDirection="rtl"
      doubleCoverSolo
      pageLoader={loader}
      bookmarks={[2, 5]}
      onClose={onClose}
      onSelectPage={onSelectPage}
      onRemoveBookmark={onRemoveBookmark}
    />,
  );

  // Single mode -> 3-column single-page grid, no middle text list tab.
  expect(screen.getByTestId('overview-single-grid')).toBeTruthy();
  expect(screen.UNSAFE_getByType(FlatList).props.numColumns).toBe(3);
  expect(screen.queryByLabelText('章节目录')).toBeNull();
  expect(screen.queryByTestId('overview-page-list')).toBeNull();

  fireEvent.press(screen.getByLabelText('跳转到第 3 页'));
  expect(onSelectPage).toHaveBeenCalledWith(2);
  expect(onClose).toHaveBeenCalledTimes(1);

  fireEvent.press(screen.getByLabelText('书签列表'));
  expect(screen.getByTestId('overview-bookmark-list')).toBeTruthy();
  expect(screen.getByText('第 3 页')).toBeTruthy();
  expect(screen.getByText('第 6 页')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('删除第 6 页书签'));
  expect(onRemoveBookmark).toHaveBeenCalledWith(5);
});

it('matches double-page overview to double mode and shows chapters tab only for multi-volume books', () => {
  const chapters = [
    { ...sampleBook, id: 1, seriesId: 1, chapterNumber: 1, chapterTitle: '富江 上' },
    { ...sampleBook, id: 2, seriesId: 1, chapterNumber: 2, chapterTitle: '富江 下' },
  ] as StoredChapter[];

  const screen = render(
    <PageOverviewSheet
      visible
      initialTab="grid"
      pageMode="double"
      comic={{
        title: '富江',
        author: '伊藤润二',
        direction: 'rtl',
        pages: Array.from({ length: 7 }, (_, index) => ({ index, imageUri: `p-${index}` })),
      }}
      book={sampleBook}
      chapters={chapters}
      currentPage={2}
      readingDirection="rtl"
      doubleCoverSolo
      pageLoader={fakePageLoader()}
      bookmarks={[]}
      onClose={jest.fn()}
      onSelectPage={jest.fn()}
    />,
  );

  const overviewList = screen.UNSAFE_getByType(FlatList);
  expect(screen.getByTestId('overview-spread-grid')).toBeTruthy();
  expect(overviewList.props.numColumns).toBe(2);
  // RTL double-page overview must still proceed top-to-bottom starting from cover [0],
  // while keeping each internal spread right-to-left ([2, 1], [4, 3], [6, 5]).
  expect(overviewList.props.data).toEqual([[0], [2, 1], [4, 3], [6, 5]]);
  fireEvent.press(screen.getByLabelText('章节目录'));
  expect(screen.getByTestId('overview-chapter-list')).toBeTruthy();
});

it('removes top-right preview button and floating right capsule while consolidating actions in bottom bar', () => {
  const openDirectory = jest.fn();
  const onToggleBookmark = jest.fn();
  const onTogglePageMode = jest.fn();
  const openSettings = jest.fn();
  const loader = fakePageLoader({ 5: 'file:///5.jpg' });

  const screen = render(
    <ReaderMenu
      visible
      comic={{
        title: '富江',
        author: '伊藤润二',
        direction: 'ltr',
        pages: Array.from({ length: 12 }, (_, index) => ({ index, imageUri: `p-${index}` })),
      }}
      currentPage={2}
      readingDirection="ltr"
      notch={false}
      pageMode="single"
      sliderDraggingRef={{ current: false }}
      back={jest.fn()}
      openDirectory={openDirectory}
      openSettings={openSettings}
      onSeek={jest.fn()}
      coverUri="file:///cover.jpg"
      pageLoader={loader}
      isBookmarked
      onToggleBookmark={onToggleBookmark}
      onTogglePageMode={onTogglePageMode}
      openOverview={jest.fn()}
    />,
  );

  // Removed floating clutter
  expect(screen.queryByLabelText('全书页面预览')).toBeNull();
  expect(screen.queryByTestId('reader-thumb-capsule')).toBeNull();

  // All actions live cleanly in the bottom bar
  fireEvent.press(screen.getByLabelText('章节目录'));
  expect(openDirectory).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('取消当前页书签'));
  expect(onToggleBookmark).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('切换为双页模式'));
  expect(onTogglePageMode).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('详细设置'));
  expect(openSettings).toHaveBeenCalledTimes(1);

  // Ruler drag preview peek card still works cleanly
  expect(screen.queryByTestId('ruler-peek-card')).toBeNull();
  const pan = screen.UNSAFE_getAllByType(GestureDetector)[0]!.props.gesture.handlers;
  act(() => {
    pan.onStart({ translationX: 0, velocityX: 0 });
    pan.onUpdate({ translationX: -30, velocityX: -80 });
  });
  expect(screen.getByTestId('ruler-peek-card')).toBeTruthy();
  act(() => {
    pan.onFinalize({}, false);
  });
  expect(screen.queryByTestId('ruler-peek-card')).toBeNull();
});

it('applies reading presets, warm paper canvas, paper texture, and simulated book crease toggle', async () => {
  const onChange = jest.fn();
  const screen = render(
    <ReaderSettingsFields value={{ pageMode: 'double', readingDirection: 'ltr' }} onChange={onChange} />,
  );

  fireEvent.press(screen.getByLabelText('阅读预设：日漫'));
  expect(onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ readingProfile: 'manga', readingDirection: 'rtl' }),
  );

  fireEvent.press(screen.getByLabelText('阅读背景'));
  fireEvent.press(screen.getByLabelText('阅读背景：暖纸'));
  expect(onChange).toHaveBeenLastCalledWith({ canvasBackground: 'paper', dark: false });

  fireEvent.press(screen.getByLabelText('纸张纹理'));
  fireEvent.press(screen.getByLabelText('纸张纹理：复古漫画纸'));
  expect(onChange).toHaveBeenLastCalledWith({ paperTexture: 'vintage' });

  fireEvent(screen.getByLabelText('模拟书籍中缝'), 'valueChange', false);
  expect(onChange).toHaveBeenLastCalledWith({ gutterShadow: false });

  await waitFor(() =>
    expect(resolveCanvasAppearance({ canvasBackground: 'paper' }, true)).toMatchObject({
      canvas: '#F2ECE0',
      isDarkCanvas: false,
    }),
  );
});

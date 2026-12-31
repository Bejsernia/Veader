import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { FlatList } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { ReaderMenu } from './ReaderMenu';
import { PageOverviewSheet } from './PageOverviewSheet';
import { ReaderSettingsFields } from './ReaderSettingsFields';
import { resolveCanvasAppearance } from '../../preferences';
import type { StoredBook } from '../../domain/models';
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

it('switches between double-spread grid, page directory, and bookmarks inside PageOverviewSheet', () => {
  const onSelectPage = jest.fn();
  const onRemoveBookmark = jest.fn();
  const onClose = jest.fn();
  const loader = fakePageLoader({ 0: 'file:///0.jpg', 1: 'file:///1.jpg', 2: 'file:///2.jpg' });

  const screen = render(
    <PageOverviewSheet
      visible
      initialTab="grid"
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

  // Double-spread grid opens cleanly with RTL pairs.
  expect(screen.getByTestId('overview-spread-grid')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('跳转到第 3 页'));
  expect(onSelectPage).toHaveBeenCalledWith(2);
  expect(onClose).toHaveBeenCalledTimes(1);

  // Switch to page directory tab.
  fireEvent.press(screen.getByLabelText('章节与页码目录'));
  expect(screen.getByTestId('overview-page-list')).toBeTruthy();

  // Switch to bookmarks tab and delete a bookmark.
  fireEvent.press(screen.getByLabelText('书签列表'));
  expect(screen.getByTestId('overview-bookmark-list')).toBeTruthy();
  expect(screen.getByText('第 3 页')).toBeTruthy();
  expect(screen.getByText('第 6 页')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('删除第 6 页书签'));
  expect(onRemoveBookmark).toHaveBeenCalledWith(5);
});

it('renders top-right quick overview button, right-hand 3-button capsule, and ruler thumbnail peek card', () => {
  const openOverview = jest.fn();
  const onToggleBookmark = jest.fn();
  const onTogglePageMode = jest.fn();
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
      openDirectory={jest.fn()}
      openSettings={jest.fn()}
      onSeek={jest.fn()}
      coverUri="file:///cover.jpg"
      pageLoader={loader}
      isBookmarked
      onToggleBookmark={onToggleBookmark}
      onTogglePageMode={onTogglePageMode}
      openOverview={openOverview}
    />,
  );

  fireEvent.press(screen.getByLabelText('全书页面预览'));
  expect(openOverview).toHaveBeenCalledWith('grid');

  expect(screen.getByTestId('reader-thumb-capsule')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('取消当前页书签'));
  expect(onToggleBookmark).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('切换为双页模式'));
  expect(onTogglePageMode).toHaveBeenCalledTimes(1);

  // Trigger ruler drag preview -> peek card renders cleanly without breaking ruler pan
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

it('applies reading presets, warm paper canvas, paper texture, and gutter shadow options', async () => {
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

  fireEvent(screen.getByLabelText('双页中缝阴影'), 'valueChange', false);
  expect(onChange).toHaveBeenLastCalledWith({ gutterShadow: false });

  await waitFor(() =>
    expect(resolveCanvasAppearance({ canvasBackground: 'paper' }, true)).toMatchObject({
      canvas: '#F2ECE0',
      isDarkCanvas: false,
    }),
  );
});

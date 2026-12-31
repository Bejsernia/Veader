import React from 'react';
import { FlatList } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import type { LibrarySeries, StoredChapter } from '../../domain/models';
import type { CollectionStyle, ShelfStyle } from '../../preferences';
import { SeriesDetail, SeriesLibrary } from './LibraryScreens';

const mockState = {
  shelfStyle: 'wood' as ShelfStyle,
  collectionStyle: 'stack' as CollectionStyle,
  shelfShowTitles: true,
};

const mockSetShelfStyle = jest.fn((value: ShelfStyle) => { mockState.shelfStyle = value; });
const mockSetCollectionStyle = jest.fn((value: CollectionStyle) => { mockState.collectionStyle = value; });
const mockSetShelfShowTitles = jest.fn((value: boolean) => { mockState.shelfShowTitles = value; });

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
}));
jest.mock('../../ui/components/floating-panel', () => ({
  ...jest.requireActual('../../ui/components/floating-panel'),
  FloatingPanel: ({ visible, children }: any) => (visible ? children : null),
}));
jest.mock('../../data/tag-repository', () => ({ tagRepository: { listTags: async () => [] } }));
jest.mock('../../data/library-repository', () => ({
  libraryRepository: { hydrateLocalCovers: jest.fn(async () => false) },
}));
jest.mock('../../preferences', () => ({
  ...jest.requireActual('../../preferences'),
  loadShelfColumns: jest.fn(async () => 3),
  saveShelfColumns: jest.fn(async () => undefined),
  loadDetailViewMode: jest.fn(async () => 'grid'),
  saveDetailViewMode: jest.fn(async () => undefined),
}));
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    isDark: true,
    mode: 'dark',
    palette: 'ink',
    reducedMotion: true,
    tokens: jest.requireActual('../../ui/theme').darkTokens,
    shelfStyle: mockState.shelfStyle,
    setShelfStyle: mockSetShelfStyle,
    collectionStyle: mockState.collectionStyle,
    setCollectionStyle: mockSetCollectionStyle,
    shelfShowTitles: mockState.shelfShowTitles,
    setShelfShowTitles: mockSetShelfShowTitles,
  }),
}));

beforeEach(() => {
  mockState.shelfStyle = 'wood';
  mockState.collectionStyle = 'stack';
  mockState.shelfShowTitles = true;
  mockSetShelfStyle.mockClear();
  mockSetCollectionStyle.mockClear();
  mockSetShelfShowTitles.mockClear();
});

const sampleSeries: LibrarySeries[] = [
  {
    id: 1,
    title: '伊藤润二爱藏版',
    author: '伊藤润二',
    sourceUri: 'smb://nas/junji',
    coverUri: 'file:///covers/junji-1.jpg',
    volumeCovers: [
      'file:///covers/junji-1.jpg',
      'file:///covers/junji-2.jpg',
      'file:///covers/junji-3.jpg',
    ],
    progress: 0.25,
    currentChapterId: 102,
    currentChapterTitle: '富江 下',
    currentChapterNumber: 2,
    chapterSearchText: '富江 上 富江 下',
    chapterCount: 11,
    updatedAt: 200,
    tags: [],
  },
  {
    id: 2,
    title: '银魂',
    author: '空知英秋',
    sourceUri: 'smb://nas/gintama',
    coverUri: 'file:///covers/gin-1.jpg',
    volumeCovers: ['file:///covers/gin-1.jpg', 'file:///covers/gin-2.jpg'],
    progress: 0.6,
    currentChapterId: 201,
    currentChapterTitle: '第1卷',
    currentChapterNumber: 1,
    chapterSearchText: '第1卷',
    chapterCount: 77,
    updatedAt: 100,
    tags: [],
  },
];

it('keeps the main bookshelf free of progress bars and renders a stacked continue reading deck', async () => {
  const continueSeries = jest.fn();
  const screen = render(
    <SeriesLibrary
      series={sampleSeries}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={continueSeries}
      openSources={jest.fn()}
    />,
  );
  // Two reading series appear in the clean stacked Continue Reading deck (no caption, play icon, or dots).
  expect(screen.getByTestId('continue-stacked-deck')).toBeTruthy();
  expect(screen.queryByText(/左右滑动/)).toBeNull();
  expect(screen.queryByLabelText('切换下一本继续阅读')).toBeNull();
  const progressBars = screen.getAllByRole('progressbar');
  // Only the stacked continue-reading cards (active + live incoming preview) have progress bars — zero on shelf grid items.
  expect(progressBars).toHaveLength(2);
  expect(screen.queryByText(/第 \d+\/\d+ 卷/)).toBeNull();
  expect(screen.getAllByTestId('shelf-ledge-wood').length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByTestId('collection-stack-layer').length).toBeGreaterThanOrEqual(2);

  // Swipe left 3 consecutive times across the 2 cards — real incoming card is visible underneath.
  expect(screen.getByTestId('continue-incoming-card')).toBeTruthy();
  const swipeLeft = () => {
    const pan = screen.UNSAFE_getAllByType(GestureDetector)[0]!.props.gesture.handlers;
    act(() => {
      pan.onEnd({ translationX: -90, velocityX: -450 });
    });
  };
  swipeLeft();
  await waitFor(() => expect(screen.getByLabelText(/继续阅读 银魂/)).toBeTruthy());
  swipeLeft();
  await waitFor(() => expect(screen.getByLabelText(/继续阅读 伊藤润二爱藏版/)).toBeTruthy());
  swipeLeft();
  await waitFor(() => expect(screen.getByLabelText(/继续阅读 银魂/)).toBeTruthy());
  fireEvent.press(screen.getByLabelText(/继续阅读 银魂/));
  expect(continueSeries).toHaveBeenCalledWith(sampleSeries[1]);
});

it('caps continue reading to 3 looping items, omits theme mode from shelf appearance, omits columns from sort panel, and uses dropdown source switcher', async () => {
  mockState.collectionStyle = 'obi';
  const extraSeries: LibrarySeries[] = [3, 4].map((num) => ({
    id: num,
    title: `作品${num}`,
    author: num === 3 ? '藤本树' : '尾田荣一郎',
    sourceUri: 'content://local/oneshots',
    sourceId: 20,
    coverUri: `file:///covers/oneshot-${num}.jpg`,
    progress: 0.1 * num,
    currentChapterId: 300 + num,
    currentChapterTitle: '第1卷',
    currentChapterNumber: 1,
    chapterSearchText: `作品${num}`,
    chapterCount: 1,
    updatedAt: 90 - num,
    tags: [],
  }));
  const sources = [
    { id: 10, type: 'smb' as const, name: 'NAS', endpoint: 'smb://nas/', enabled: true, bookCount: 2, createdAt: 1 },
    { id: 20, type: 'local' as const, name: '本机', endpoint: 'content://local/', enabled: true, bookCount: 2, createdAt: 2 },
  ];
  const screen = render(
    <SeriesLibrary
      series={[...sampleSeries, ...extraSeries]}
      sources={sources}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={jest.fn()}
      openSources={jest.fn()}
    />,
  );
  // Real incoming & third cards are mounted (capped at 3 looping items).
  expect(screen.getByTestId('continue-incoming-card')).toBeTruthy();
  expect(screen.getByTestId('continue-third-card')).toBeTruthy();
  // All 4 books (including single-volume works) get the obi strip.
  expect(screen.getAllByTestId('collection-obi-band')).toHaveLength(4);
  expect(screen.getByText('藤本树')).toBeTruthy();

  // No status filter pills on the shelf bar.
  expect(screen.queryByLabelText('筛选：未读')).toBeNull();
  expect(screen.queryByLabelText('筛选：在读')).toBeNull();

  // Shelf appearance excludes theme mode.
  fireEvent.press(screen.getByLabelText('书架外观'));
  expect(screen.queryByText('主题模式')).toBeNull();
  expect(screen.getByText('封面列数')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('完成外观设置'));

  // Sort & filter panel excludes column count.
  fireEvent.press(screen.getByLabelText('排序和筛选'));
  expect(screen.queryByText('封面列数')).toBeNull();
  expect(screen.getByText('排序方式')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('完成'));

  // Pop-up source switcher filters shelf grid to the 2 local works.
  fireEvent.press(screen.getByLabelText('切换漫画源'));
  fireEvent.press(screen.getByText('本机'));
  await waitFor(() => expect(screen.getAllByTestId('collection-obi-band')).toHaveLength(2));
  expect(screen.getByText('2 部')).toBeTruthy();
  expect(screen.queryByLabelText('银魂')).toBeNull();
});

it('supports switching shelf material, collection style, and pure cover gallery mode', async () => {
  const element = () => (
    <SeriesLibrary
      series={sampleSeries}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={jest.fn()}
      openSources={jest.fn()}
    />
  );
  const screen = render(element());
  expect(screen.getAllByTestId('shelf-quiet-title').length).toBe(2);

  fireEvent.press(screen.getByLabelText('书架外观'));
  fireEvent.press(screen.getByLabelText('层板材质：玻璃'));
  expect(mockSetShelfStyle).toHaveBeenCalledWith('clear');
  fireEvent.press(screen.getByLabelText('合集形态：腰封'));
  expect(mockSetCollectionStyle).toHaveBeenCalledWith('obi');
  fireEvent(screen.getByLabelText('层板下显示书名'), 'valueChange', false);
  expect(mockSetShelfShowTitles).toHaveBeenCalledWith(false);

  screen.rerender(element());
  expect(screen.getAllByTestId('shelf-ledge-clear').length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByTestId('collection-obi-band').length).toBe(2);
  expect(screen.queryByTestId('shelf-quiet-title')).toBeNull();

  mockState.collectionStyle = 'basket';
  screen.rerender(element());
  expect(screen.getAllByTestId('collection-basket').length).toBe(2);
});

it('renders full-bleed detail with volume cover wall, bookmark ribbon, and grid/list toggle', async () => {
  const chapters: StoredChapter[] = [
    {
      id: 101,
      seriesId: 1,
      chapterNumber: 1,
      chapterTitle: '富江 上',
      title: '富江 上',
      author: '伊藤润二',
      format: 'epub',
      localUri: 'smb://nas/junji/1.epub',
      originalName: '1.epub',
      fileSize: 10,
      coverUri: 'file:///covers/junji-1.jpg',
      progress: 1,
      currentLocation: 'epub:100',
      addedAt: 1,
      updatedAt: 1,
    },
    {
      id: 102,
      seriesId: 1,
      chapterNumber: 2,
      chapterTitle: '富江 下',
      title: '富江 下',
      author: '伊藤润二',
      format: 'epub',
      localUri: 'smb://nas/junji/2.epub',
      originalName: '2.epub',
      fileSize: 10,
      coverUri: 'file:///covers/junji-2.jpg',
      progress: 0.25,
      currentLocation: 'epub:25',
      addedAt: 2,
      updatedAt: 2,
    },
  ];

  const screen = render(
    <SeriesDetail
      series={sampleSeries[0]!}
      chapters={chapters}
      back={jest.fn()}
      openChapter={jest.fn()}
      continueReading={jest.fn()}
      uploadCover={jest.fn()}
      openCategory={jest.fn()}
    />,
  );

  await waitFor(() => expect(screen.UNSAFE_getByType(FlatList).props.numColumns).toBe(3));
  // Active volume shows the woven swallowtail bookmark ribbon (exactly 1).
  expect(screen.getAllByTestId('book-bookmark-ribbon')).toHaveLength(1);
  // No noisy "New" stickers and no compact resume button in scrolled header.
  expect(screen.queryByText('New')).toBeNull();
  expect(screen.queryByLabelText('继续阅读当前作品')).toBeNull();
  expect(screen.queryByLabelText('开始阅读当前作品')).toBeNull();

  // Switch from 3-column physical cover shelf wall -> spine showcase -> clean text list.
  fireEvent.press(screen.getByLabelText('切换目录视图'));
  await waitFor(() => expect(screen.getByTestId('detail-spine-showcase')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('切换目录视图'));
  await waitFor(() => expect(screen.UNSAFE_getByType(FlatList).props.numColumns).toBe(1));
  expect(screen.getByText('富江 上')).toBeTruthy();
  expect(screen.getByText('富江 下')).toBeTruthy();
});

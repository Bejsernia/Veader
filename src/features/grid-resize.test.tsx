import { FlashList } from '@shopify/flash-list';
import React from 'react';
import { FlatList } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SeriesLibrary, SeriesDetail, Recent } from './library/LibraryScreens';
import type { LibrarySeries, LibraryTag } from '../domain/models';
import { CategoriesScreen } from './categories/CategoriesScreen';
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
}));
const mockWindow = { width: 375, height: 800, scale: 1, fontScale: 1 };
let mockDark = false;
afterEach(() => { mockDark = false; Object.assign(mockWindow, { width: 375, height: 800, fontScale: 1 }); });
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../ui/theme', () => ({
  ...jest.requireActual('../ui/theme'),
  useTheme: () => ({
    isDark: mockDark,
    reducedMotion: true,
    tokens: jest.requireActual('../ui/theme')[mockDark ? 'darkTokens' : 'lightTokens'],
  }),
}));
jest.mock('../ui/components/floating-panel', () => ({
  ...jest.requireActual('../ui/components/floating-panel'),
  FloatingPanel: ({ visible, children }: any) => (visible ? children : null),
}));
jest.mock('../ui/components/book-card', () => ({ BookCard: () => null }));
jest.mock('../data/category-repository', () => ({
  categoryRepository: { listCategories: async () => [{ id: 1, name: '测试分类', tags: [], bookCount: 0 }] },
}));
const mockListTags = jest.fn(async (): Promise<LibraryTag[]> => []);
jest.mock('../data/tag-repository', () => ({ tagRepository: { listTags: () => mockListTags() } }));
afterEach(() => { mockListTags.mockReset().mockResolvedValue([]); });

it('remounts the library grid across column breakpoints without a FlatList invariant', () => {
  const element = (
    <SeriesLibrary
      series={[]}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={jest.fn()}
      openSources={jest.fn()}
    />
  );
  mockWindow.width = 375;
  const screen = render(element);
  for (const [width, columns] of [
    [600, 4],
    [900, 5], // Landscape leaves space for the navigation rail.
    [1000, 6],
    [375, 3],
  ] as const) {
    mockWindow.width = width;
    screen.rerender(React.cloneElement(element));
    expect(screen.UNSAFE_getByType(FlashList).props.numColumns).toBe(columns);
  }
});

it('switches phone shelf density between 3 and 2 columns from the shelf appearance panel', async () => {
  mockWindow.width = 390;
  mockWindow.fontScale = 1;
  const shelf = render(
    <SeriesLibrary
      series={[]}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={jest.fn()}
      openSources={jest.fn()}
    />,
  );
  expect(shelf.UNSAFE_getByType(FlashList).props.numColumns).toBe(3);
  fireEvent.press(shelf.getByLabelText('书架外观'));
  fireEvent.press(shelf.getByText('2 列'));
  await waitFor(() => expect(shelf.UNSAFE_getByType(FlashList).props.numColumns).toBe(2));
  fireEvent.press(shelf.getByText('3 列'));
  await waitFor(() => expect(shelf.UNSAFE_getByType(FlashList).props.numColumns).toBe(3));
});

it('hides automatic author categories that have zero matching books', async () => {
  mockListTags.mockResolvedValueOnce([
    { id: 10, name: '旧作者', kind: 'author', sources: ['metadata'] },
    { id: 11, name: '新作者', kind: 'author', sources: ['bangumi'] },
  ]);
  const book = {
    id: 1, title: '作品', author: '新作者', tags: [{ id: 11, name: '新作者', kind: 'author', sources: ['bangumi'] }],
    currentChapterId: null,
  } as unknown as LibrarySeries;
  const screen = render(<CategoriesScreen series={[book]} openSeries={jest.fn()} />);
  expect(await screen.findByText('新作者')).toBeTruthy();
  expect(screen.queryByText('旧作者')).toBeNull();
});

it('remounts the selected category grid across column breakpoints', async () => {
  mockWindow.width = 375;
  const element = <CategoriesScreen series={[]} openSeries={jest.fn()} />;
  const screen = render(element);
  await waitFor(() => expect(screen.getByLabelText('打开分类测试分类')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('打开分类测试分类'));
  for (const [width, columns] of [
    [600, 4],
    [900, 5], // Landscape leaves space for the navigation rail.
    [1000, 6],
    [375, 3],
  ] as const) {
    mockWindow.width = width;
    screen.rerender(React.cloneElement(element));
    expect(screen.UNSAFE_getByType(FlatList).props.numColumns).toBe(columns);
  }
});

it('waits for classification data and weekly reading statistics before showing an empty state', async () => {
  const categories = render(<CategoriesScreen series={[]} openSeries={jest.fn()} />);
  expect(categories.queryByText('还没有分类')).toBeNull();
  expect(categories.getByLabelText('正在加载分类')).toBeTruthy();
  await categories.findByLabelText('打开分类测试分类');
  const recent = render(<Recent series={[]} openSeries={jest.fn()} openStats={jest.fn()} clearHistory={jest.fn()} />);
  expect(recent.getByLabelText('正在加载本周阅读统计')).toBeTruthy();
  expect(recent.queryByText('0')).toBeNull();
});

it('groups work editing under one entry without losing the cover and tag actions', () => {
  const book = { id: 1, title: '作品', author: '', tags: [], currentChapterId: null } as unknown as LibrarySeries;
  const upload = jest.fn();
  const page = render(<SeriesDetail series={book} chapters={[]} back={jest.fn()} openChapter={jest.fn()}
    continueReading={jest.fn()} uploadCover={upload} openCategory={jest.fn()} />);
  fireEvent.press(page.getByLabelText('作品设置'));
  expect(page.queryByLabelText('上传封面')).toBeNull();
  fireEvent.press(page.getByLabelText('修改作品信息'));
  fireEvent.press(page.getByLabelText('添加作者'));
  expect(page.getByLabelText('作者名称')).toBeTruthy();
  fireEvent.press(page.getByLabelText('添加标签'));
  expect(page.getByLabelText('标签名称')).toBeTruthy();
  fireEvent.press(page.getByLabelText('上传封面'));
  expect(upload).toHaveBeenCalledTimes(1);
});

it('opens the category editor from inside the selected category', async () => {
  const screen = render(<CategoriesScreen series={[]} openSeries={jest.fn()} />);
  await waitFor(() => expect(screen.getByLabelText('打开分类测试分类')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('打开分类测试分类'));
  fireEvent.press(screen.getByLabelText('编辑分类'));
  expect(screen.getByLabelText('分类名称').props.value).toBe('测试分类');
});

it('opens matching categories directly from detail author and topic links', async () => {
  const author: LibraryTag = { id: 12, name: '作者甲', kind: 'author', sources: ['bangumi'] };
  const topic: LibraryTag = { id: 13, name: '悬疑', kind: 'general', sources: ['bangumi'] };
  const book = { id: 1, title: '作品', author: author.name, tags: [author, topic], currentChapterId: null } as LibrarySeries;
  const openCategory = jest.fn();
  const detail = render(<SeriesDetail series={book} chapters={[]} back={jest.fn()} openChapter={jest.fn()}
    continueReading={jest.fn()} uploadCover={jest.fn()} openCategory={openCategory} />);
  fireEvent.press(detail.getByText(author.name));
  expect(openCategory).toHaveBeenCalledWith(author);
  fireEvent.press(detail.getByLabelText(topic.name));
  expect(openCategory).toHaveBeenCalledWith(topic);
  detail.unmount();
  const category = render(<CategoriesScreen series={[book, { ...book, id: 2, tags: [] }]} openSeries={jest.fn()} initialTag={topic} />);
  expect(await category.findByText('1 部作品')).toBeTruthy();
  expect(category.UNSAFE_getByType(FlatList).props.data).toEqual([book]);
});

it('switches the selected category when initialTag changes on a mounted CategoriesScreen', async () => {
  const tagA: LibraryTag = { id: 21, name: '标签甲', kind: 'general', sources: ['bangumi'] };
  const tagB: LibraryTag = { id: 22, name: '标签乙', kind: 'general', sources: ['bangumi'] };
  const bookA = { id: 1, title: '甲书', author: '作者', tags: [tagA], currentChapterId: null } as LibrarySeries;
  const bookB = { id: 2, title: '乙书', author: '作者', tags: [tagB], currentChapterId: null } as LibrarySeries;
  const screen = render(<CategoriesScreen series={[bookA, bookB]} openSeries={jest.fn()} initialTag={tagA} />);
  expect(await screen.findByText('标签甲')).toBeTruthy();
  screen.rerender(<CategoriesScreen series={[bookA, bookB]} openSeries={jest.fn()} initialTag={tagB} />);
  expect(await screen.findByText('标签乙')).toBeTruthy();
  expect(screen.UNSAFE_getByType(FlatList).props.data).toEqual([bookB]);
});

it.each([true, false].flatMap(dark => [320, 390, 768, 1024].flatMap(width =>
  [1, 1.3, 2].map(fontScale => ({ dark, width, fontScale })))))
('keeps remote reading and download actions separate at $width dp, scale $fontScale, dark=$dark', async ({dark,width,fontScale}) => {
  mockDark = dark;
  Object.assign(mockWindow, { width, fontScale });
  const series = { id: 1, title: '长标题'.repeat(18), author: '作者', currentChapterId: null, tags: [] } as unknown as LibrarySeries;
  const chapter = { id: 3, seriesId: 1, sourceId: 2, remotePath: '/sample.pdf', format: 'pdf', chapterTitle: '远程章节', chapterNumber: 1 };
  const open = jest.fn();
  const detail = render(<SeriesDetail series={series} chapters={[chapter as any]} back={jest.fn()} openChapter={open}
    continueReading={jest.fn()} uploadCover={jest.fn()} openCategory={jest.fn()} />);
  // Offline download now lives inside 作品设置 and chapter long-press sheet.
  expect(detail.queryByText('离线下载')).toBeNull();
  fireEvent.press(detail.getByLabelText('打开第 1 章：远程章节'));
  expect(open).toHaveBeenCalledWith(chapter);
  fireEvent(detail.getByLabelText('打开第 1 章：远程章节'), 'onLongPress');
  expect(await detail.findByText('下载到本地')).toBeTruthy();
  fireEvent.press(detail.getByLabelText('作品设置'));
  expect(await detail.findByText('离线下载')).toBeTruthy();
  detail.unmount();
  const shelf = render(<SeriesLibrary series={[{...series,currentChapterId:3,chapterCount:2,progress:0.5}]}
    importing={false} refreshLibraries={jest.fn()} openSeries={jest.fn()} continueSeries={jest.fn()} openSources={jest.fn()} />);
  fireEvent.press(shelf.getByLabelText('排序和筛选'));
  fireEvent.press(shelf.getAllByText('未读').at(-1)!);
  expect(shelf.UNSAFE_getByType(FlashList).props.data).toHaveLength(0);
  fireEvent.press(shelf.getAllByText('在读').at(-1)!);
  expect(shelf.UNSAFE_getByType(FlashList).props.data).toHaveLength(1);
});

it.each([0, 3, 100, 1000])('keeps %i books in a virtualized searchable library', (count) => {
  mockWindow.width = 390;
  mockWindow.fontScale = 1;
  const series = Array.from({ length: count }, (_, id) => ({
    id,
    title: '测试作品' + id,
    author: '作者',
    tags: [],
    chapterSearchText: '',
    sourceUri: '',
    coverUri: null,
    progress: 0,
    currentChapterId: null,
    currentChapterTitle: null,
    currentChapterNumber: null,
    chapterCount: 3,
    updatedAt: id,
  }));
  const screen = render(
    <SeriesLibrary
      series={series}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={jest.fn()}
      openSources={jest.fn()}
    />,
  );
  expect(screen.UNSAFE_getByType(FlashList).props.data).toHaveLength(count);
  fireEvent.press(screen.getByLabelText('搜索作品'));
  fireEvent.changeText(screen.getByLabelText('搜索作品'), '没有匹配');
  expect(screen.UNSAFE_getByType(FlashList).props.data).toHaveLength(0);
});

it('switches to one column at large text without columnWrapperStyle', () => {
  mockWindow.width = 390;
  mockWindow.fontScale = 2;
  const screen = render(
    <SeriesLibrary
      series={[]}
      importing={false}
      refreshLibraries={jest.fn()}
      openSeries={jest.fn()}
      continueSeries={jest.fn()}
      openSources={jest.fn()}
    />,
  );
  expect(screen.UNSAFE_getByType(FlashList).props.numColumns).toBe(1);
  mockWindow.fontScale = 1;
});

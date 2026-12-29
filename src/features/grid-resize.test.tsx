import { SpineEditor } from './library/SpineEditor';
import { getDocumentReader } from '../platform/nativeContracts';
jest.mock('../platform/nativeContracts', () => ({...jest.requireActual('../platform/nativeContracts'),getDocumentReader:jest.fn()}));
jest.mock('expo-file-system',()=>({documentDirectory:'file:///docs/'}));
jest.mock('./library/jacket-pages',()=>({jacketPages:async()=>({
  matches:[{width:2400,height:1600,uri:'file:///wrap.jpg',strip:{left:0.47,right:0.53},page:2}],
  checked:8,count:150,failed:0,close:async()=>undefined,
})}));
import { rowBindings, SpineStrip } from './library/SpineStrip';
import { indexedVolumes } from './library/spines';
jest.mock('./library/spines', () => ({...jest.requireActual('./library/spines'),indexedVolumes: jest.fn()}));
jest.mock('../preferences', () => ({saveShelfMode: jest.fn(async()=>undefined)}));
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
jest.mock('../data/tag-repository', () => ({ tagRepository: { listTags: async () => [] } }));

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
    [375, 2],
  ] as const) {
    mockWindow.width = width;
    screen.rerender(React.cloneElement(element));
    expect(screen.UNSAFE_getByType(FlashList).props.numColumns).toBe(columns);
  }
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
    [375, 2],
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
  expect(await detail.findByText('离线下载')).toBeTruthy();
  expect(detail.getByLabelText('下载第 1 章')).toBeTruthy();
  fireEvent.press(detail.getByLabelText('打开第 1 章：远程章节'));
  expect(open).toHaveBeenCalledWith(chapter);
  detail.unmount();
  const shelf = render(<SeriesLibrary series={[{...series,currentChapterId:3,chapterCount:2,progress:0.5}]}
    importing={false} refreshLibraries={jest.fn()} openSeries={jest.fn()} continueSeries={jest.fn()} openSources={jest.fn()} />);
  fireEvent.press(shelf.getByLabelText('排序和筛选'));
  fireEvent.press(shelf.getByText('未读'));
  expect(shelf.UNSAFE_getByType(FlashList).props.data).toHaveLength(0);
  fireEvent.press(shelf.getByText('在读'));
  expect(shelf.UNSAFE_getByType(FlashList).props.data).toHaveLength(1);
  fireEvent.press(shelf.getByLabelText('完成'));
  const file = {id:3,seriesId:1,filename:'Sample_02.pdf',title:'Sample',progress:0.5};
  jest.mocked(indexedVolumes).mockResolvedValueOnce([file]);
  fireEvent.press(shelf.getByLabelText('切换书脊模式'));
  await waitFor(()=> expect(shelf.UNSAFE_getByType(FlashList).props.data[0]?.books[0].volume).toEqual(file));
  const row = shelf.UNSAFE_getByType(FlashList).props.data[0];
  const bindings = rowBindings(row,dark);
  expect(bindings[0]).toMatchObject({id:3, dark, series:1, number:'2', source:'',read:true,vertical:true});
  expect(bindings[0]?.description).toContain('第2卷，Sample_02，已读50%');
  const manage = jest.fn();
  const openBook = jest.fn();
  const strip = render(<SpineStrip row={row} open={openBook} manage={manage}/>);
  const binding = strip.getByLabelText(/第2卷，Sample_02，已读50%/);
  fireEvent.press(binding);
  fireEvent(binding,'longPress');
  expect(openBook).toHaveBeenCalledWith(row.books[0]);
  expect(manage).toHaveBeenCalledWith(row.books[0]);
  const saveSpine = jest.fn(async()=> 'file:///docs/covers/spines/1-3.png');
  jest.mocked(getDocumentReader).mockReturnValue({saveSpine} as any);
  const saved = jest.fn();
  const editor=render(<SpineEditor book={row.books[0]} close={jest.fn()} saved={saved}/>);
  expect(editor.getByText('导入书衣或书脊图')).toBeTruthy();
  fireEvent.press(editor.getByText('从本卷查找书衣'));
  fireEvent.press(await editor.findByLabelText('左边界右移0.2%'));
  expect(saveSpine).not.toHaveBeenCalled();
  fireEvent.press(editor.getByText('确认使用这条书脊'));
  await waitFor(()=>expect(saved).toHaveBeenCalledWith('file:///docs/covers/spines/1-3.png'));
  expect(saveSpine).toHaveBeenCalledWith('file:///wrap.jpg','1-3',0.472,0.53);
  editor.unmount();
  jest.mocked(getDocumentReader).mockReset();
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

it('keeps the actual volume during intermediate rotation layouts until another user scroll', async () => {
  const files = Array.from({length:100}, (_,index) => ({
    id:index+1,seriesId:1,title:'Book',filename:'Book_' + (index+1) + '.pdf',progress:0,
  }));
  jest.mocked(indexedVolumes).mockResolvedValueOnce(files);
  const session = {mode:'spine' as const,anchor:{seriesId:1,volumeId:50}};
  const library = <SeriesLibrary session={session} series={[{id:1,title:'Book',currentChapterId:null} as LibrarySeries]}
    importing={false} refreshLibraries={jest.fn()} openSeries={jest.fn()} continueSeries={jest.fn()} openSources={jest.fn()} />;
  const screen = render(library);
  const list = () => screen.UNSAFE_getByType(FlashList).props;
  await waitFor(()=>expect(list().data.length).toBeGreaterThan(2));
  for (const width of [700,900,375]) {
    mockWindow.width = width;
    screen.rerender(React.cloneElement(library));
    const props = list();
    props.onScroll({nativeEvent:{contentOffset:{y:0}}});
    props.onViewableItemsChanged({viewableItems:[{item:props.data[0]}]});
    expect(props.data[props.initialScrollIndex].books.some((book:any)=>book.volume.id===50)).toBe(true);
    expect(session.anchor.volumeId).toBe(50);
  }
  list().onScrollBeginDrag();
  list().onScroll({nativeEvent:{contentOffset:{y:0}}});
  expect(session.anchor.volumeId).toBe(1);
});

it('keeps series typography and independent progress without inventing original imagery', () => {
  const series = {id:8,title:'短篇集',chapterCount:3} as LibrarySeries;
  const books = ['sample','卷02','卷03'].map((label,i) => ({
    series, volume:{id:i+1,seriesId:8,title:label,filename:label,progress:i===0 ? 0.5 : 0},
    label, width:26, gap:1, number:i===0 ? undefined : String(i+1),
  }));
  const entries = rowBindings({id:'row',books},false);
  expect(entries.map(b=>b.number)).toEqual(['◇','2','3']);
  expect(new Set(entries.map(b=>b.title)).size).toBe(1);
  expect(entries.map(b=>b.source)).toEqual(['','','']);
  expect(entries.map(b=>b.read)).toEqual([true,false,false]);
});

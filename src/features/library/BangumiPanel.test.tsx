import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { BangumiPanel } from './BangumiPanel';
import { applyBangumi, storeBangumiCatalog } from '../../data/bangumi-repository';
import { searchBangumi, getBangumiSubject, getBangumiCatalog } from '../../data/bangumi';
import type { LibrarySeries } from '../../domain/models';

const mockWindow = { width: 390, height: 850, scale: 1, fontScale: 1 };
let mockDark = false;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => mockWindow,
}));
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({ tokens: jest.requireActual('../../ui/theme')[mockDark ? 'darkTokens' : 'lightTokens'],
    reducedMotion: true, isDark: mockDark }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../platform/system-bars', () => ({ setModalNavigationBar: jest.fn() }));
jest.mock('../../ui/components/book-cover', () => ({ BookCover: () => null }));
jest.mock('../../data/bangumi', () => ({ ...jest.requireActual('../../data/bangumi'), searchBangumi: jest.fn(), getBangumiSubject: jest.fn(), getBangumiCatalog: jest.fn() }));
jest.mock('../../data/bangumi-repository', () => ({ ...jest.requireActual('../../data/bangumi-repository'), applyBangumi: jest.fn(), storeBangumiCatalog: jest.fn() }));

const series = { id: 1, title: '海贼王', author: '手动作者', coverUri: null, tags: [] } as unknown as LibrarySeries;
const subject = {
  id: 3510, title: '航海王', originalTitle: 'ONE PIECE', author: '尾田栄一郎',
  summary: '简介', tags: ['热血'], version: '漫画 · 系列', manga: true,
};
beforeEach(() => {
  mockDark = false;
  Object.assign(mockWindow, { width: 390, fontScale: 1 });
  jest.clearAllMocks();
  jest.mocked(searchBangumi).mockResolvedValue([subject]);
  jest.mocked(getBangumiSubject).mockResolvedValue(subject);
  jest.mocked(getBangumiCatalog).mockResolvedValue({ entries: [{ kind: 'volume', number: 1, title: 'ONE PIECE (1)' }], incomplete: false, volumeError: false, episodeError: false });
  jest.mocked(applyBangumi).mockResolvedValue(undefined);
});

it.each([true, false].flatMap(dark => [320, 390, 768, 1024].flatMap(width =>
  [1, 1.3, 2].map(fontScale => ({ dark, width, fontScale })))))
('separates title and author fields at $width dp, scale $fontScale, dark=$dark', ({ dark, width, fontScale }) => {
  mockDark = dark;
  Object.assign(mockWindow, { width, fontScale });
  const book = { ...series, title: '伊藤润二爱藏版', author: '伊藤潤二' };
  const page = render(<BangumiPanel series={book} onClose={jest.fn()} onChanged={jest.fn()} />);
  expect(page.getByLabelText('书名、Bangumi 链接或 ID').props.value).toBe(book.title);
  expect(page.getAllByLabelText(/作者/)).toHaveLength(1);
  expect(page.getByLabelText('作者（可选）').props.value).toBe(book.author);
  expect(page.getByLabelText('搜索 Bangumi')).toBeTruthy();
});

it('opens a candidate immediately and lets the user apply without waiting for the catalog', async () => {
  jest.mocked(getBangumiCatalog).mockReturnValueOnce(new Promise(() => {}));
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  expect(page.getByText('正在加载卷册与章节…')).toBeTruthy();
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(applyBangumi).toHaveBeenCalledTimes(1));
});

it('does not discard the candidate or repeat the search when its details fail', async () => {
  jest.mocked(getBangumiSubject).mockRejectedValueOnce(new Error('查询超时'));
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  const retry = await page.findByLabelText('查询超时 · 重试详情');
  await act(async () => { fireEvent.press(retry); });
  expect(page.getByLabelText('一键应用')).toBeTruthy();
  expect(searchBangumi).toHaveBeenCalledTimes(1);
});

it('can return from an ID preview and change the search without getting stuck in a loading state', async () => {
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.changeText(page.getByLabelText('书名、Bangumi 链接或 ID'), '3510');
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('返回搜索'));
  expect(page.getByLabelText('书名、Bangumi 链接或 ID').props.editable).toBe(true);
  fireEvent.press(page.getByLabelText('选择 航海王 3510'));
  expect(page.getByLabelText('一键应用')).toBeTruthy();
  expect(searchBangumi).toHaveBeenCalledTimes(1);
  expect(getBangumiSubject).not.toHaveBeenCalled();
});

it('lets the user select the first results while the author lookup is still pending', async () => {
  jest.mocked(searchBangumi).mockImplementationOnce(async (_query, _signal, _author, onInitial) => {
    onInitial?.([subject]);
    return new Promise(() => {});
  });
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  const candidate = await page.findByLabelText('选择 航海王 3510');
  await act(async () => { fireEvent.press(candidate); });
  expect(page.getByLabelText('一键应用')).toBeTruthy();
  expect(jest.mocked(searchBangumi).mock.calls[0]![1].aborted).toBe(true);
});

it('shows twelve volumes at a time and does not mark a complete volume list as partial', async () => {
  jest.mocked(getBangumiCatalog).mockResolvedValueOnce({
    entries: Array.from({ length: 26 }, (_, index) => ({ kind: 'volume', number: index + 1, title: '单行本 ' + (index + 1) })),
    incomplete: true, volumeError: false, episodeError: true,
  });
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  fireEvent.press(await page.findByLabelText('卷册与章节'));
  expect(page.queryByText('部分目录未能加载')).toBeNull();
  expect(page.queryByText('单行本 13')).toBeNull();
  fireEvent.press(page.getByLabelText('显示更多 · 剩余 14 项'));
  expect(page.getByText('单行本 13')).toBeTruthy();
  expect(page.queryByText('单行本 25')).toBeNull();
});

it('prefills search, previews volume names and applies the selected metadata in one tap', async () => {
  const changed = jest.fn();
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={changed} />);
  expect(page.getByLabelText('作者（可选）').props.value).toBe('手动作者');
  expect(page.getByLabelText('书名、Bangumi 链接或 ID').props.value).toBe('海贼王');
  fireEvent.changeText(page.getByLabelText('书名、Bangumi 链接或 ID'), '航海王');
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  expect(await page.findByText('ONE PIECE')).toBeTruthy();
  fireEvent.press(await page.findByLabelText('卷册与章节'));
  expect(page.getByText('ONE PIECE (1)')).toBeTruthy();
  expect(applyBangumi).not.toHaveBeenCalled();
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  expect(applyBangumi).toHaveBeenCalledWith(series, expect.objectContaining({ id: 3510, catalog: expect.any(Array) }), {
    title: true, catalog: true, author: true, cover: true, tags: true, summary: true,
  });
});

it('keeps the preview available after an error and allows explicit author replacement', async () => {
  jest.mocked(applyBangumi).mockRejectedValueOnce(new Error('保存失败'));
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.changeText(page.getByLabelText('书名、Bangumi 链接或 ID'), '3510');
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  for (const name of ['书名', '作者', '封面', '简介', '标签', '卷册']) {
    expect((await page.findByLabelText('应用' + name)).props.accessibilityState.checked).toBe(true);
  }
  fireEvent.press(page.getByLabelText('应用作者'));
  fireEvent.press(page.getByLabelText('一键应用'));
  expect(await page.findByText('保存失败')).toBeTruthy();
  expect(applyBangumi).toHaveBeenCalledWith(series, expect.objectContaining({ id: 3510 }), expect.objectContaining({ author: false }));
});

it('saves the late catalog even if it finishes during the metadata write', async () => {
  let release!: () => void;
  let finish!: (value: Awaited<ReturnType<typeof getBangumiCatalog>>) => void;
  jest.mocked(getBangumiCatalog).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  jest.mocked(applyBangumi).mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
  jest.mocked(storeBangumiCatalog).mockResolvedValueOnce(true);
  const changed = jest.fn();
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={changed} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(applyBangumi).toHaveBeenCalledTimes(1));
  const entries = [{ kind: 'volume' as const, number: 1, title: '卷一' }];
  await act(async () => { finish({ entries, incomplete: false, volumeError: false, episodeError: false }); });
  await act(async () => { release(); });
  expect(storeBangumiCatalog).toHaveBeenCalledWith(series.id, subject.id, entries);
  expect(changed).toHaveBeenCalledTimes(2);
});

it('refreshes late volumes without waiting for episode pagination', async () => {
  let publish!: NonNullable<Parameters<typeof getBangumiCatalog>[2]>;
  jest.mocked(getBangumiCatalog).mockImplementationOnce((_id, _signal, onVolumes) => {
    publish = onVolumes!;
    return new Promise(() => {});
  });
  jest.mocked(storeBangumiCatalog).mockResolvedValueOnce(true);
  const changed = jest.fn();
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={changed} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  page.unmount();
  const volumes = [{ kind: 'volume' as const, number: 1, title: '第一卷' }];
  await act(async () => publish(volumes));
  expect(storeBangumiCatalog).toHaveBeenCalledWith(series.id, subject.id, volumes);
  expect(changed).toHaveBeenCalledTimes(2);
});

it('does not apply pending titles after turning off the catalog', async () => {
  let finish!: (value: Awaited<ReturnType<typeof getBangumiCatalog>>) => void;
  jest.mocked(getBangumiCatalog).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  fireEvent.press(page.getByLabelText('应用卷册'));
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(applyBangumi).toHaveBeenCalledWith(series, expect.anything(), expect.objectContaining({ catalog: false })));
  await act(async () => { finish({ entries: [{ kind: 'volume', title: '卷一' }], incomplete: false, volumeError: false, episodeError: false }); });
  expect(storeBangumiCatalog).not.toHaveBeenCalled();
});

it('clears the catalog loading indicator when apply fails after catalog finishes mid-save', async () => {
  let rejectApply!: (reason: Error) => void;
  let finishCatalog!: (value: Awaited<ReturnType<typeof getBangumiCatalog>>) => void;
  jest.mocked(getBangumiCatalog).mockReturnValueOnce(new Promise(resolve => { finishCatalog = resolve; }));
  jest.mocked(applyBangumi).mockReturnValueOnce(new Promise((_, reject) => { rejectApply = reject; }));
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(applyBangumi).toHaveBeenCalledTimes(1));
  await act(async () => {
    finishCatalog({ entries: [{ kind: 'volume', number: 1, title: '第一卷' }], incomplete: false, volumeError: false, episodeError: false });
  });
  await act(async () => {
    rejectApply(new Error('封面下载失败'));
  });
  expect(page.getByText('封面下载失败')).toBeTruthy();
  expect(page.queryByText('正在加载卷册与章节…')).toBeNull();
  expect(page.getByText('1 项')).toBeTruthy();
});

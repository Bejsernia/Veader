import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BangumiPanel } from './BangumiPanel';
import { applyBangumi } from '../../data/bangumi-repository';
import { searchBangumi, getBangumiSubject, getBangumiCatalog } from '../../data/bangumi';
import type { LibrarySeries } from '../../domain/models';

jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({ tokens: jest.requireActual('../../ui/theme').lightTokens, reducedMotion: true }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../platform/system-bars', () => ({ setModalNavigationBar: jest.fn() }));
jest.mock('../../ui/components/book-cover', () => ({ BookCover: () => null }));
jest.mock('../../data/bangumi', () => ({ ...jest.requireActual('../../data/bangumi'), searchBangumi: jest.fn(), getBangumiSubject: jest.fn(), getBangumiCatalog: jest.fn() }));
jest.mock('../../data/bangumi-repository', () => ({ ...jest.requireActual('../../data/bangumi-repository'), applyBangumi: jest.fn() }));

const series = { id: 1, title: '海贼王', author: '手动作者', coverUri: null, tags: [] } as unknown as LibrarySeries;
const subject = {
  id: 3510, title: '航海王', originalTitle: 'ONE PIECE', author: '尾田栄一郎',
  summary: '简介', tags: ['热血'], version: '漫画 · 系列', manga: true,
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(searchBangumi).mockResolvedValue([subject]);
  jest.mocked(getBangumiSubject).mockResolvedValue(subject);
  jest.mocked(getBangumiCatalog).mockResolvedValue({ entries: [{ kind: 'volume', number: 1, title: 'ONE PIECE (1)' }], incomplete: false });
  jest.mocked(applyBangumi).mockResolvedValue(undefined);
});

it('prefills search, previews volume names and applies the selected metadata in one tap', async () => {
  const changed = jest.fn();
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={changed} />);
  expect(page.getByLabelText('作者（可选）').props.value).toBe('手动作者');
  expect(page.getByLabelText('书名、作者、Bangumi 链接或 ID').props.value).toBe('海贼王');
  fireEvent.changeText(page.getByLabelText('书名、作者、Bangumi 链接或 ID'), '航海王');
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择 航海王 3510'));
  expect(await page.findByText('ONE PIECE')).toBeTruthy();
  fireEvent.press(await page.findByLabelText('卷册与章节'));
  expect(page.getByText('ONE PIECE (1)')).toBeTruthy();
  expect(applyBangumi).not.toHaveBeenCalled();
  fireEvent.press(page.getByLabelText('一键应用'));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  expect(applyBangumi).toHaveBeenCalledWith(series, expect.objectContaining({ id: 3510, catalog: expect.any(Array) }), {
    title: false, author: true, cover: false, tags: true, summary: true,
  });
});

it('keeps the preview available after an error and allows explicit author replacement', async () => {
  jest.mocked(applyBangumi).mockRejectedValueOnce(new Error('保存失败'));
  const page = render(<BangumiPanel series={series} onClose={jest.fn()} onChanged={jest.fn()} />);
  fireEvent.changeText(page.getByLabelText('书名、作者、Bangumi 链接或 ID'), '3510');
  fireEvent.press(page.getByLabelText('搜索 Bangumi'));
  fireEvent.press(await page.findByLabelText('选择应用字段'));
  fireEvent(page.getByLabelText('应用作者'), 'valueChange', true);
  fireEvent.press(page.getByLabelText('一键应用'));
  expect(await page.findByText('保存失败')).toBeTruthy();
  expect(applyBangumi).toHaveBeenCalledWith(series, expect.objectContaining({ id: 3510 }), expect.objectContaining({ author: true }));
});

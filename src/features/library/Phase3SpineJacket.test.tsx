import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { LibrarySeries, StoredChapter } from '../../domain/models';
import { BookSpine, DetailSpineShowcase, ShelfSpineSeriesGroup, spineWidthFor } from './SpineShelfComponents';
import { BookCoversScreen } from './BookCoversScreen';
import { JacketCropEditor } from './JacketCropEditor';
import { Book3DModal } from './Book3DViewer';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));
jest.mock('../../data/jacket-repository', () => ({
  jacketRepository: {
    saveChapterCoverSlot: jest.fn(async () => 'file:///documents/covers/jackets/new.jpg'),
    clearChapterCoverSlot: jest.fn(async () => undefined),
    applyJacketCrop: jest.fn(async () => ({
      frontUri: 'file:///f.jpg',
      spineUri: 'file:///s.jpg',
      backUri: 'file:///b.jpg',
    })),
    clearSeriesJackets: jest.fn(async () => undefined),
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

const sampleSeries: LibrarySeries = {
  id: 1,
  title: '伊藤润二爱藏版',
  author: '伊藤润二',
  sourceUri: 'smb://nas/junji',
  coverUri: 'file:///covers/j1.jpg',
  volumeSpines: [
    { id: 101, chapterNumber: 1, title: '富江 上', coverUri: 'file:///covers/j1.jpg', spineUri: 'file:///jackets/s1.jpg', backUri: 'file:///jackets/b1.jpg', pageCount: 200 },
    { id: 102, chapterNumber: 2, title: '富江 下', coverUri: 'file:///covers/j2.jpg', spineUri: null, backUri: null, pageCount: 380 },
  ],
  progress: 0.3,
  currentChapterId: 102,
  currentChapterTitle: '富江 下',
  currentChapterNumber: 2,
  chapterSearchText: '富江 上 富江 下',
  chapterCount: 2,
  updatedAt: 100,
  tags: [],
};

const sampleChapters: StoredChapter[] = [
  {
    id: 101,
    seriesId: 1,
    chapterNumber: 1,
    chapterTitle: '富江 上',
    title: '富江 上',
    author: '伊藤润二',
    format: 'epub',
    localUri: 'file:///1.epub',
    originalName: '1.epub',
    fileSize: 10,
    coverUri: 'file:///covers/j1.jpg',
    spineUri: 'file:///jackets/s1.jpg',
    backUri: 'file:///jackets/b1.jpg',
    progress: 1,
    currentLocation: 'epub:100',
    addedAt: 1,
    updatedAt: 1,
    pageCount: 200,
  },
  {
    id: 102,
    seriesId: 1,
    chapterNumber: 2,
    chapterTitle: '富江 下',
    title: '富江 下',
    author: '伊藤润二',
    format: 'epub',
    localUri: 'file:///2.epub',
    originalName: '2.epub',
    fileSize: 10,
    coverUri: 'file:///covers/j2.jpg',
    spineUri: null,
    backUri: null,
    progress: 0.3,
    currentLocation: 'epub:30',
    addedAt: 2,
    updatedAt: 2,
    pageCount: 380,
  },
];

it('uses realistic slim tankobon spine widths, cover bleed-edge background, and outlined text', () => {
  expect(spineWidthFor(60, true)).toBeLessThan(spineWidthFor(420, true));
  expect(spineWidthFor(200, true)).toBeLessThanOrEqual(19);
  expect(spineWidthFor(200, false)).toBeLessThanOrEqual(27);

  const custom = render(<BookSpine title="富江 上" chapterNumber={1} spineUri="file:///s1.jpg" height={180} />);
  expect(custom.getByTestId('book-spine-custom')).toBeTruthy();

  const auto = render(<BookSpine title="富江 下" chapterNumber={2} coverUri="file:///j2.jpg" height={180} active />);
  expect(auto.getByTestId('book-spine-auto')).toBeTruthy();
  expect(auto.getByTestId('book-spine-bleed')).toBeTruthy();
  expect(auto.getAllByText('02').length).toBeGreaterThanOrEqual(1);

  const shelfGroup = render(
    <ShelfSpineSeriesGroup
      series={sampleSeries}
      shelfStyle="wood"
      collectionStyle="obi"
      showTitle
      isFirstInRow
      isLastInRow
      gutter={12}
      columnIndex={0}
      columnCount={2}
      onPress={jest.fn()}
    />,
  );
  expect(shelfGroup.getByTestId('shelf-spine-group')).toBeTruthy();
  expect(shelfGroup.getByTestId('spine-obi-band')).toBeTruthy();

  const detailShowcase = render(
    <DetailSpineShowcase
      chapters={sampleChapters}
      fallbackCoverUri={sampleSeries.coverUri}
      currentChapterId={102}
      shelfStyle="wood"
      pageInset={16}
      onPressChapter={jest.fn()}
    />,
  );
  expect(detailShowcase.getByTestId('detail-spine-showcase')).toBeTruthy();
  expect(detailShowcase.getByTestId('book-spine-custom')).toBeTruthy();
  expect(detailShowcase.getByTestId('book-spine-auto')).toBeTruthy();
});

it('filters BookCoversScreen across todo/complete/all and switches between list and single-volume editor', async () => {
  const screen = render(
    <BookCoversScreen
      visible
      series={sampleSeries}
      chapters={sampleChapters}
      onClose={jest.fn()}
      onChanged={jest.fn()}
    />,
  );

  expect(screen.getByLabelText('待补齐 (1)')).toBeTruthy();
  expect(screen.getByLabelText('已完成 (1)')).toBeTruthy();
  expect(screen.getByLabelText('全部 (2)')).toBeTruthy();

  fireEvent.press(screen.getByLabelText('待补齐 (1)'));
  expect(screen.queryByLabelText('编辑第 1 卷封面与书衣')).toBeNull();
  expect(screen.getByLabelText('编辑第 2 卷封面与书衣')).toBeTruthy();

  fireEvent.press(screen.getByLabelText('编辑第 2 卷封面与书衣'));
  await waitFor(() => expect(screen.getByText('展开书衣一键裁切')).toBeTruthy());
  expect(screen.getByText('3D 预览')).toBeTruthy();
  expect(screen.getByLabelText('选择封底')).toBeTruthy();
  expect(screen.getByLabelText('选择书脊')).toBeTruthy();
  expect(screen.getByLabelText('选择封面')).toBeTruthy();
});

it('renders the interactive 3D cuboid book viewer with quick angle controls', () => {
  const onClose = jest.fn();
  const screen = render(
    <Book3DModal
      visible
      title="富江 下"
      author="伊藤润二"
      chapterNumber={2}
      frontUri="file:///covers/j2.jpg"
      pageCount={380}
      onClose={onClose}
    />,
  );
  expect(screen.getByTestId('book-3d-stage')).toBeTruthy();
  expect(screen.getByLabelText('切换视角：封面')).toBeTruthy();
  expect(screen.getByLabelText('切换视角：书脊')).toBeTruthy();
  expect(screen.getByLabelText('切换视角：封底')).toBeTruthy();
  expect(screen.getByLabelText('切换视角：书口')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('切换视角：书脊'));
  fireEvent.press(screen.getByLabelText('关闭 3D 预览'));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('switches RTL/LTR binding labels, rotates 90 deg, and submits crop settings in JacketCropEditor', async () => {
  const onApply = jest.fn();
  const screen = render(
    <JacketCropEditor
      visible
      sourceUri="file:///cache/jacket.jpg"
      chapterTitle="富江 下"
      defaultBinding="rtl"
      onCancel={jest.fn()}
      onApply={onApply}
    />,
  );

  expect(screen.getByTestId('jacket-proportion-summary').props.children).toContain('左面板(封面)');
  fireEvent.press(screen.getByLabelText('左翻书 (底 | 脊 | 封)'));
  expect(screen.getByTestId('jacket-proportion-summary').props.children).toContain('左面板(封底)');
  fireEvent.press(screen.getByLabelText('旋转 90°'));
  fireEvent.press(screen.getByLabelText('厚脊 14%'));
  fireEvent.press(screen.getByText('裁切并应用到本卷'));

  await waitFor(() =>
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceUri: 'file:///cache/jacket.jpg',
        binding: 'ltr',
        rotation: 90,
      }),
    ),
  );
});

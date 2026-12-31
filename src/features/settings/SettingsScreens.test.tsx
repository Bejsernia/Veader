jest.mock('../../ui/components/floating-panel', () => ({
  ...jest.requireActual('../../ui/components/floating-panel'),
  useMenuAnchor: () => {
    const state = jest.requireActual('../../ui/components/floating-panel').useMenuAnchor();
    return {
      ...state,
      ref: (node: unknown) => {
        state.ref.current = node ? { measureInWindow: (done: Function) => done(12, 40, 280, 56) } : null;
      },
    };
  },
  FloatingPanel: ({ visible, children }: any) => (visible ? children : null),
}));
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { AppearancePage, CacheSettings, Me, SettingsPage } from './SettingsScreens';
import { ReaderSettingsFields } from '../reader/ReaderSettingsFields';
import { cacheManager } from '../../data/cache-manager';
let mockThemeMode: 'system' | 'light' | 'dark' = 'system';
const mockSetPalette = jest.fn();
const mockSetThemeMode = jest.fn();
const mockSetShelfStyle = jest.fn();
const mockSetCollectionStyle = jest.fn();
const mockSetShelfShowTitles = jest.fn();
jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    palette: 'green',
    setPalette: mockSetPalette,
    tokens: jest.requireActual('../../ui/theme').lightTokens,
    reducedMotion: true,
    mode: mockThemeMode,
    setMode: mockSetThemeMode,
    shelfStyle: 'wood',
    setShelfStyle: mockSetShelfStyle,
    collectionStyle: 'stack',
    setCollectionStyle: mockSetCollectionStyle,
    shelfShowTitles: true,
    setShelfShowTitles: mockSetShelfShowTitles,
  }),
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.1.0' } } }));
jest.mock('../../data/reader-settings-repository', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('../../data/cache-manager', () => ({
  cacheManager: {
    getBreakdown: jest.fn(async () => ({ page: 0, thumbnail: 0, source: 0, cover: 0, other: 0, session: 0, total: 0 })),
    getPageLimitMb: jest.fn(async () => 512),
    getThumbnailLimitMb: jest.fn(async () => 256),
    getSourceLimitMb: jest.fn(async () => 1024),
    setPageLimitMb: jest.fn(async () => 512),
    setThumbnailLimitMb: jest.fn(async () => 256),
    setSourceLimitMb: jest.fn(async () => 1024),
    clear: jest.fn(),
  },
}));

it('cycles the settings header through system, light, and dark appearance', async () => {
  mockThemeMode = 'system';
  mockSetThemeMode.mockClear();
  const screen = render(<Me navigate={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('当前跟随系统外观，切换为浅色'));
  expect(mockSetThemeMode).toHaveBeenLastCalledWith('light');
  mockThemeMode = 'light';
  screen.rerender(<Me navigate={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('当前浅色外观，切换为深色'));
  expect(mockSetThemeMode).toHaveBeenLastCalledWith('dark');
  mockThemeMode = 'dark';
  screen.rerender(<Me navigate={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('当前深色外观，切换为跟随系统'));
  expect(mockSetThemeMode).toHaveBeenLastCalledWith('system');
});

it('shows the Veader entry and the author GitHub link without about copy', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const settings = render(<Me navigate={jest.fn()} />);
  expect(settings.getByLabelText('Veader')).toBeTruthy();
  expect(settings.queryByText('关于')).toBeNull();
  settings.unmount();
  const about = render(<SettingsPage screen="about" back={jest.fn()} />);
  expect(about.queryByText('关于 Veader')).toBeNull();
  expect(about.getByText('Veader')).toBeTruthy();
  expect(about.getByText('Bejsernia')).toBeTruthy();
  expect(about.getByText('https://github.com/Bejsernia')).toBeTruthy();
  fireEvent.press(about.getByLabelText('GitHub'));
  expect(open).toHaveBeenCalledWith('https://github.com/Bejsernia');
  open.mockRestore();
});

it('keeps cache edits as drafts, rejects invalid limits and saves only on explicit action', async () => {
  const screen = render(<CacheSettings back={jest.fn()} />);
  const field = screen.getByLabelText('页面缓存上限（MB）');
  await waitFor(() => expect(field.props.value).toBe('512'));
  expect(screen.getByLabelText('缩略图缓存上限（MB）').props.value).toBe('256');
  expect(screen.getByLabelText('远程源文件上限（MB）').props.value).toBe('1024');
  fireEvent.changeText(field, '2');
  expect(cacheManager.setPageLimitMb).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('保存缓存上限'));
  expect(cacheManager.setPageLimitMb).not.toHaveBeenCalled();
  fireEvent.changeText(field, '384');
  fireEvent.press(screen.getByLabelText('保存缓存上限'));
  await waitFor(() => expect(cacheManager.setSourceLimitMb).toHaveBeenCalledWith(1024));
  expect(cacheManager.setThumbnailLimitMb).toHaveBeenCalledWith(256);
  expect(cacheManager.setPageLimitMb).toHaveBeenCalledWith(384);
});

it('emits a single preference patch and exposes the selected choice', () => {
  const change = jest.fn();
  const screen = render(
    <ReaderSettingsFields value={{ readingDirection: 'rtl', pageMode: 'single' }} onChange={change} />,
  );
  fireEvent.press(screen.getByLabelText('阅读方向'));
  expect(screen.getByLabelText('阅读方向：从右到左').props.accessibilityState.checked).toBe(true);
  fireEvent.press(screen.getByLabelText('关闭阅读方向'));
  fireEvent.press(screen.getByLabelText('页面布局'));
  fireEvent.press(screen.getByLabelText('页面布局：双页'));
  expect(screen.queryByLabelText('页面布局：双页')).toBeNull();
  expect(change).toHaveBeenCalledWith({ pageMode: 'double' });
  expect(screen.queryByText('双页顺序')).toBeNull();
  expect(screen.queryByLabelText('封面单独成页')).toBeNull();
  screen.rerender(<ReaderSettingsFields value={{ pageMode: 'double' }} onChange={change} />);
  expect(screen.getByText('双页顺序')).toBeTruthy();
  expect(screen.getByLabelText('封面单独成页').props.value).toBe(true);
  fireEvent(screen.getByLabelText('封面单独成页'), 'valueChange', false);
  expect(change).toHaveBeenCalledWith({ doubleCoverSolo: false });
  screen.rerender(<ReaderSettingsFields value={{ pageMode: 'double', doubleCoverSolo: false }} onChange={change} />);
  expect(screen.getByLabelText('封面单独成页').props.value).toBe(false);
});

it('exposes the selected color pair and lets users choose a different theme and shelf appearance', () => {
  const screen = render(<AppearancePage back={jest.fn()} />);
  expect(screen.getByLabelText('紫色与松石绿').props.accessibilityState.checked).toBe(true);
  fireEvent.press(screen.getByLabelText('钴蓝与金黄'));
  expect(mockSetPalette).toHaveBeenCalledWith('blue');
  fireEvent.press(screen.getByLabelText('层板材质：玻璃'));
  expect(mockSetShelfStyle).toHaveBeenCalledWith('clear');
  fireEvent.press(screen.getByLabelText('合集形态：腰封'));
  expect(mockSetCollectionStyle).toHaveBeenCalledWith('obi');
  fireEvent(screen.getByLabelText('层板下显示书名'), 'valueChange', false);
  expect(mockSetShelfShowTitles).toHaveBeenCalledWith(false);
});

it('filters settings by protocol and opens the matching source screen', async () => {
  const navigate = jest.fn();
  const screen = render(<Me navigate={navigate} />);
  fireEvent.changeText(screen.getByLabelText('搜索设置'), 'smb');
  expect(screen.queryByText('缓存')).toBeNull();
  fireEvent.press(screen.getByLabelText('漫画源'));
  expect(navigate).toHaveBeenCalledWith('sources');
});

it('pins the current appearance when turning off system mode and accepts explicit dark mode', () => {
  mockThemeMode = 'system';
  const screen = render(<AppearancePage back={jest.fn()} />);
  fireEvent(screen.getByLabelText('跟随系统'), 'valueChange', false);
  expect(mockSetThemeMode).toHaveBeenLastCalledWith('light');
  fireEvent.press(screen.getByLabelText('深色模式'));
  expect(mockSetThemeMode).toHaveBeenLastCalledWith('dark');
});

it('opens work matching as a standalone destination and waits for real preferences', async () => {
  const navigate = jest.fn();
  const menu = render(<Me navigate={navigate} />);
  expect(menu.queryByLabelText('Bangumi 自动匹配')).toBeNull();
  fireEvent.press(menu.getByLabelText('作品匹配'));
  expect(navigate).toHaveBeenCalledWith('workMatching');
  menu.unmount();
  const page = render(<SettingsPage screen="workMatching" back={jest.fn()} />);
  expect(page.queryByLabelText('Bangumi 自动匹配')).toBeNull();
  expect(await page.findByLabelText('Bangumi 自动匹配')).toBeTruthy();
  expect(page.getByLabelText('搜索语言')).toBeTruthy();
});

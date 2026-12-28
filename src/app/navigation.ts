import type Ionicons from '@expo/vector-icons/Ionicons';

export type AppTab = 'library' | 'categories' | 'recent' | 'me';
export type AppScreen =
  | 'main'
  | 'sources'
  | 'document'
  | 'seriesDetail'
  | 'about'
  | 'cache'
  | 'readingStats'
  | 'appearance'
  | 'workMatching'
  | 'readerSettings';

export type AppTabDefinition = {
  key: AppTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
};

export const appTabs: AppTabDefinition[] = [
  { key: 'library', label: '书架', icon: 'library-outline' },
  { key: 'categories', label: '分类', icon: 'albums-outline' },
  { key: 'recent', label: '最近', icon: 'time-outline' },
  { key: 'me', label: '设置', icon: 'settings-outline' },
];

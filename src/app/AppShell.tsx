import { ErrorBoundary } from './ErrorBoundary';
import { Button } from '../ui/components/button';
import { useTabLayout } from '../ui/tab-layout';
import { OverlayScreen, PageTransition } from '../ui/components/motion-views';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, StatusBar, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppScreen as Screen, AppTab as Tab } from './navigation';
import { appTabs } from './navigation';
import type { LibrarySeries, LibraryTag, ReadingStatsSummary, StoredBook, StoredChapter, StoredSource } from '../domain/models';
import { libraryRepository } from '../data/library-repository';
import { sourceRepository } from '../data/source-repository';
import { matchShelf } from '../data/bangumi-repository';
import { progressRepository } from '../data/progress-repository';
import { statsRepository } from '../data/stats-repository';
import { BottomTabBar } from '../ui/components/bottom-tab-bar';
import { useTheme } from '../ui/theme';
import { setNavigationBarAppearance } from '../platform/system-bars';
import { cleanupStaleSessionCache } from '../cache';
import { chapterPrefetcher } from '../reader/chapter-prefetcher';

export type LibraryFeatureProps = {
  series: LibrarySeries[];
  sources?: StoredSource[];
  importing: boolean;
  refreshError?: string;
  refreshLibraries: () => void | Promise<void>;
  openSeries: (series: LibrarySeries, manage?: boolean) => void | Promise<void>;
  continueSeries: (series: LibrarySeries) => void | Promise<void>;
  openSources: () => void;
};

export type RecentFeatureProps = {
  series: LibrarySeries[];
  openSeries: (series: LibrarySeries) => void | Promise<void>;
  clearHistory: (seriesId: number) => void | Promise<void>;
  statsSummary?: ReadingStatsSummary;
  statsFailed?: boolean;
  openStats: () => void;
};

export type ReaderFeatureProps = {
  book: StoredBook;
  chapters: StoredChapter[];
  initialPosition?: 'start' | 'end';
  back: () => void;
  onSelectChapter: (chapter: StoredChapter, position?: 'start' | 'end') => void | Promise<void>;
  onProgress: (progress: number, location: string) => void | Promise<void>;
  onSetCover: (uri: string) => void | Promise<void>;
};

export type FeatureComponents = {
  Library: React.ComponentType<LibraryFeatureProps>;
  Categories: React.ComponentType<{
    series: LibrarySeries[];
    initialTag?: LibraryTag;
    onExitTag?: () => void;
    openSeries: (series: LibrarySeries) => void | Promise<void>;
  }>;
  Recent: React.ComponentType<RecentFeatureProps>;
  Me: React.ComponentType<{ navigate: (screen: Screen) => void }>;
  SeriesDetail: React.ComponentType<{
    manage?: boolean;
    series: LibrarySeries;
    chapters: StoredChapter[];
    back: () => void;
    openChapter: (chapter: StoredChapter) => void | Promise<void>;
    continueReading: () => void | Promise<void>;
    uploadCover: () => void | Promise<void>;
    openCategory: (tag: LibraryTag) => void;
    onSeriesChanged?: () => void | Promise<void>;
  }>;
  DocumentReader: React.ComponentType<ReaderFeatureProps>;
  Sources: React.ComponentType<{ back: () => void; onBooksChanged: () => void }>;
  CacheSettings: React.ComponentType<{ back: () => void }>;
  SettingsPage: React.ComponentType<{ screen: Screen; back: () => void }>;
  ReadingStats: React.ComponentType<{ back: () => void }>;
  ReaderSettings: React.ComponentType<{ back: () => void }>;
};

function TabPane({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const { tokens, reducedMotion } = useTheme();
  const opacity = useSharedValue(active ? 1 : 0);

  useEffect(() => {
    opacity.value = reducedMotion
      ? active ? 1 : 0
      : withTiming(active ? 1 : 0, {
          duration: active ? 130 : 80,
          easing: Easing.out(Easing.quad),
        });
  }, [active, opacity, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: tokens.colors.background,
          zIndex: active ? 2 : 0,
        },
        animStyle,
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function AppShell({ features }: { features: FeatureComponents }) {
  const { isDark, tokens } = useTheme();
  const { railWidth, bottomSpace } = useTabLayout();
  const [tab, setTab] = useState<Tab>('library');
  const [visitedTabs, setVisitedTabs] = useState<Set<Tab>>(() => new Set<Tab>(['library']));
  const selectTab = (next: Tab) => {
    setVisitedTabs((prev) => {
      if (prev.has(next)) return prev;
      const copy = new Set(prev);
      copy.add(next);
      return copy;
    });
    setTab(next);
  };
  const [categoryTag, setCategoryTag] = useState<LibraryTag>();
  const [screen, setScreen] = useState<Screen>('main');
  const [selectedStored, setSelectedStored] = useState<StoredBook>();
  const [readerInitialPosition, setReaderInitialPosition] = useState<'start' | 'end'>();
  const [importing, setImporting] = useState(false);
  const [opening, setOpening] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [libraryReady, setLibraryReady] = useState(false);
  const [series, setSeries] = useState<LibrarySeries[]>([]);
  const [sources, setSources] = useState<StoredSource[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<LibrarySeries>();
  const selectedId = useRef<number>();
  selectedId.current = selectedSeries?.id;
  const [seriesChapters, setSeriesChapters] = useState<StoredChapter[]>([]);
  const [statsSummary, setStatsSummary] = useState<ReadingStatsSummary>();
  const [statsFailed, setStatsFailed] = useState(false);
  const sourceRelease = useRef<(() => void) | undefined>();
  const openingGeneration = useRef(0);
  useEffect(
    () => () => {
      openingGeneration.current += 1;
      sourceRelease.current?.();
      sourceRelease.current = undefined;
    },
    [],
  );

  useEffect(() => {
    if (screen !== 'document') return;
    // The shell survives chapter switches, so only leaving the reader clears
    // adjacent sessions. A chapter component unmount must preserve handoff.
    return () => {
      sourceRelease.current?.();
      sourceRelease.current = undefined;
      void chapterPrefetcher.clear().catch(console.warn);
    };
  }, [screen]);

  useEffect(() => {
    setNavigationBarAppearance(tokens.colors.background, !isDark);
  }, [isDark, tokens.colors.background]);

  const refreshBooks = async (refreshMetadata = false) => {
    const [nextSeries, nextSources] = await Promise.all([
      libraryRepository.listSeries(refreshMetadata ? { refreshMetadata: true } : undefined),
      sourceRepository.list().catch(() => undefined),
    ]);
    setSeries(nextSeries);
    if (nextSources) setSources(nextSources);
  };
  const sessionCleanup = useRef<Promise<void>>();
  const attemptedMatches = useRef(new Set<string>());
  const statsRecovery = useRef<Promise<void>>();

  useEffect(() => {
    if (!libraryReady || screen !== 'main' || tab !== 'library' || importing || !series.length) return;
    const controller = new AbortController();
    void matchShelf(series, attemptedMatches.current, controller.signal, async () => {
      const updated = await libraryRepository.listSeries();
      if (!controller.signal.aborted) setSeries(updated);
    }).catch(console.warn);
    return () => controller.abort();
  }, [libraryReady, screen, tab, importing, series]);

  // History is only shown on the Recent tab. Avoid aggregating all reading
  // events while the first shelf and its thumbnails are being laid out.
  useEffect(() => {
    if (!libraryReady || tab !== 'recent' || screen !== 'main') return;
    let active = true;
    setStatsFailed(false);
    void (async () => {
      await statsRecovery.current;
      const summary = await statsRepository.getSummary('7d');
      if (active) setStatsSummary(summary);
    })().catch(error => {
      if (active) setStatsFailed(true);
      console.warn(error);
    });
    return () => { active = false; };
  }, [libraryReady, tab, screen]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        await libraryRepository.initialize();
        const [fastSeries, loadedSources] = await Promise.all([
          libraryRepository.listSeries(),
          sourceRepository.list().catch(() => [] as StoredSource[]),
        ]);
        if (!active) return;
        setSeries(fastSeries);
        setSources(loadedSources);
        setLibraryReady(true);
        // Recovery and stale archive removal must finish before the first
        // reader session, but the shelf can already be used.
        statsRecovery.current = statsRepository.recoverOpenSessions().catch(console.warn);
        sessionCleanup.current = cleanupStaleSessionCache().catch(console.warn);
      } catch (reason) {
        console.warn(reason);
        if (active) setLibraryReady(true);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const cancelOpening = () => {
    openingGeneration.current += 1;
    setOpening(false);
  };

  const goBack = () => {
    cancelOpening();
    const currentScreen = screen;
    setScreen(currentScreen === 'document' ? 'seriesDetail' : 'main');
    if (currentScreen === 'document') {
      void libraryRepository
        .listSeries()
        .then((updated) => {
          setSeries(updated);
          if (selectedSeries) {
            const next = updated.find((item) => item.id === selectedSeries.id);
            if (next) {
              setSelectedSeries(next);
              void libraryRepository.listChapters(next.id).then(setSeriesChapters);
            }
          }
        })
        .catch(console.warn);
    }
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      // The reader owns Back so it can finish saving before navigation.
      // Shell listeners may be registered last and run first on Android.
      if (opening) {
        cancelOpening();
        return true;
      }
      if (screen === 'document') return false;
      if (screen === 'main') return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [screen, selectedSeries, opening]);

  const refreshLibraries = async () => {
    attemptedMatches.current.clear();
    setImporting(true);
    try {
      setRefreshError('');
      const errors: string[] = [];
      await libraryRepository.refreshAll(
        message => errors.push(message),
        () => void refreshBooks().catch(console.warn),
      );
      setRefreshError(errors.join('\n'));
      await refreshBooks();
    } catch {
      setRefreshError('漫画源刷新失败，请稍后重试。');
    } finally {
      setImporting(false);
    }
  };

  const [manageSeries,setManageSeries] = React.useState(false);
  const openSeries = async (value: LibrarySeries, manage = false) => {
    setOpening(false);
    const generation = ++openingGeneration.current;
    const chapters = await libraryRepository.listChapters(value.id);
    if (generation !== openingGeneration.current) return;
    setManageSeries(manage);
    setSelectedSeries(value);
    setSeriesChapters(chapters);
    setScreen('seriesDetail');
  };

  const openChapter = async (
    chapter: StoredChapter | undefined,
    owner: LibrarySeries | undefined = selectedSeries,
    position?: 'start' | 'end',
  ) => {
    const generation = ++openingGeneration.current;
    setManageSeries(false);
    if (screen !== 'document') setOpening(true);
    try {
      // Continue reading also needs the chapter list before acquisition.
      if (!chapter && owner) {
        const chapters = await libraryRepository.listChapters(owner.id);
        if (generation !== openingGeneration.current) return;
        chapter = chapters.find(item => item.id === owner.currentChapterId) || chapters[0];
        if (!chapter) return;
        setSelectedSeries(owner);
        setSeriesChapters(chapters);
      }
      if (!chapter) return;
      await Promise.all([progressRepository.flush(), sessionCleanup.current, statsRecovery.current]);
      // Chapter rows held by the detail/directory screen can predate the last
      // reading session. Always restore from the persisted row on open.
      if (generation !== openingGeneration.current) return;
      const latest = await libraryRepository.getChapter(chapter.seriesId, chapter.id);
      if (generation !== openingGeneration.current) return;
      if (!latest) throw new Error('章节已不存在，请刷新作品');
      const acquired = await libraryRepository.acquireChapterLocal(latest);
      if (generation !== openingGeneration.current) {
        acquired.release();
        return;
      }
      sourceRelease.current?.();
      sourceRelease.current = acquired.release;
      const localChapter = acquired.chapter;
      setReaderInitialPosition(position);
      setSelectedStored({ ...localChapter, author: owner?.author || localChapter.author || '' });
      setScreen('document');
    } catch (reason) {
      if (generation !== openingGeneration.current) return;
      if (screen === 'document') throw reason;
      Alert.alert('无法打开章节', reason instanceof Error ? reason.message : String(reason), [
        { text: '取消', style: 'cancel' },
        { text: '重试', onPress: () => void openChapter(chapter, owner, position) },
      ]);
    } finally {
      if (generation === openingGeneration.current) setOpening(false);
    }
  };

  const continueSeries = (value: LibrarySeries) => openChapter(undefined, value);

  const refreshSelectedSeries = async () => {
    const shelf = await libraryRepository.listSeries();
    setSeries(shelf);
    if (!selectedSeries || selectedId.current !== selectedSeries.id) return;
    const updated = shelf.find((item) => item.id === selectedSeries.id);
    if (updated) {
      setSelectedSeries(updated);
      const chapters = await libraryRepository.listChapters(updated.id);
      if (selectedId.current === updated.id) setSeriesChapters(chapters);
    }
  };
  const openingNotice = opening && (
    <View
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        { zIndex: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.colors.scrim },
      ]}
    >
      <View style={{
        alignItems: 'center', gap: 12, padding: 24,
        backgroundColor: tokens.colors.surface, borderRadius: tokens.radius.lg,
      }}>
        <ActivityIndicator color={tokens.colors.primary} />
        <Text accessibilityLiveRegion="polite" style={{ color: tokens.colors.text }}>正在打开章节…</Text>
        <Button label="取消" variant="secondary" onPress={cancelOpening} />
      </View>
    </View>
  );

  let overlay: React.ReactNode = null;
  if (screen === 'document' && selectedStored) {
    overlay = (
      <View style={[StyleSheet.absoluteFill, { zIndex: 20, backgroundColor: tokens.colors.background }]}>
        <ErrorBoundary
          key={selectedStored.id}
          onReturnToLibrary={() => {
            cancelOpening();
            setTab('library');
            setScreen('main');
            void refreshBooks().catch(console.warn);
          }}
        >
          <features.DocumentReader
            book={selectedStored}
            chapters={seriesChapters}
            initialPosition={readerInitialPosition}
            onSelectChapter={(chapter, position) => openChapter(chapter, selectedSeries, position)}
            back={goBack}
            onProgress={(progress, location) => {
              if (!('seriesId' in selectedStored)) return;
              return progressRepository.saveProgress({
                chapter: selectedStored as StoredChapter,
                progress,
                location,
              });
            }}
            onSetCover={(uri) => {
              if (selectedSeries)
                void libraryRepository
                  .setSeriesCover(selectedSeries.id, uri)
                  .then(() => refreshBooks())
                  .catch(console.warn);
            }}
          />
        </ErrorBoundary>
      </View>
    );
  } else if (screen === 'seriesDetail' && selectedSeries) {
    overlay = (
      <OverlayScreen key={screen} onBack={goBack}>
        <features.SeriesDetail
          manage={manageSeries}
          series={selectedSeries}
          chapters={seriesChapters}
          back={goBack}
          openChapter={openChapter}
          continueReading={() => continueSeries(selectedSeries)}
          onSeriesChanged={refreshSelectedSeries}
          openCategory={tag => {
            setCategoryTag(tag);
            selectTab('categories');
            setScreen('main');
          }}
          uploadCover={() =>
            libraryRepository
              .chooseSeriesCover(selectedSeries.id)
              .then(uri => uri ? refreshSelectedSeries() : undefined)
              .catch(console.warn)
          }
        />
      </OverlayScreen>
    );
  } else if (screen === 'sources') {
    overlay = (
      <OverlayScreen key={screen} onBack={goBack}>
        <features.Sources
          back={goBack}
          onBooksChanged={() => {
            void refreshBooks(true);
          }}
        />
      </OverlayScreen>
    );
  } else if (screen === 'cache') {
    overlay = (
      <OverlayScreen key={screen} onBack={goBack}>
        <features.CacheSettings back={goBack} />
      </OverlayScreen>
    );
  } else if (screen === 'about' || screen === 'appearance' || screen === 'workMatching') {
    overlay = (
      <OverlayScreen key={screen} onBack={goBack}>
        <features.SettingsPage screen={screen} back={goBack} />
      </OverlayScreen>
    );
  } else if (screen === 'readingStats') {
    overlay = (
      <OverlayScreen key={screen} onBack={goBack}>
        <features.ReadingStats back={goBack} />
      </OverlayScreen>
    );
  } else if (screen === 'readerSettings') {
    overlay = (
      <OverlayScreen key={screen} onBack={goBack}>
        <features.ReaderSettings back={goBack} />
      </OverlayScreen>
    );
  }

  const mainTabs = !libraryReady ? (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <ActivityIndicator size="large" color={tokens.colors.primary} />
      <Text style={{ color: tokens.colors.mutedText }}>正在加载漫画库…</Text>
    </View>
  ) : (
    <View style={{ flex: 1, position: 'relative' }}>
      <TabPane active={tab === 'library'}>
        <features.Library
          series={series}
          sources={sources}
          importing={importing}
          refreshError={refreshError}
          refreshLibraries={refreshLibraries}
          openSeries={openSeries}
          continueSeries={continueSeries}
          openSources={() => {
            setRefreshError('');
            setScreen('sources');
          }}
        />
      </TabPane>
      {visitedTabs.has('categories') && (
        <TabPane active={tab === 'categories'}>
          <features.Categories
            series={series}
            openSeries={openSeries}
            initialTag={categoryTag}
            onExitTag={() => setCategoryTag(undefined)}
          />
        </TabPane>
      )}
      {visitedTabs.has('recent') && (
        <TabPane active={tab === 'recent'}>
          <features.Recent
            series={series}
            openSeries={openSeries}
            clearHistory={(id) =>
              progressRepository
                .clearHistory(id)
                .then(() => refreshBooks())
                .catch(console.warn)
            }
            statsSummary={statsSummary}
            statsFailed={statsFailed}
            openStats={() => setScreen('readingStats')}
          />
        </TabPane>
      )}
      {visitedTabs.has('me') && (
        <TabPane active={tab === 'me'}>
          <features.Me navigate={setScreen} />
        </TabPane>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: tokens.colors.background }}>
      <View
        pointerEvents={screen === 'main' ? 'auto' : 'none'}
        accessibilityElementsHidden={screen !== 'main'}
        importantForAccessibility={screen === 'main' ? 'auto' : 'no-hide-descendants'}
        style={{ flex: 1 }}
      >
        <SafeAreaView
          edges={['top', 'left', 'right']}
          style={{ flex: 1, backgroundColor: tokens.colors.background }}
        >
          {screen !== 'document' && (
            <StatusBar
              barStyle={isDark ? 'light-content' : 'dark-content'}
              backgroundColor={tokens.colors.background}
            />
          )}
          <View style={{ flex: 1, paddingBottom: bottomSpace, paddingLeft: railWidth }}>
            {mainTabs}
          </View>
          <BottomTabBar
            tabs={appTabs.map((item) => ({
              key: item.key,
              label: item.label,
              icon: item.icon,
              activeIcon: item.icon.replace(/-outline$/, '') as typeof item.icon,
            }))}
            value={tab}
            onChange={(key) => { setCategoryTag(undefined); selectTab(key as Tab); }}
          />
        </SafeAreaView>
      </View>
      {overlay}
      {openingNotice}
    </View>
  );
}

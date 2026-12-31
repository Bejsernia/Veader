import { ReaderMenu } from './ReaderMenu';
import { PageOverviewSheet, type OverviewTab } from './PageOverviewSheet';
import { spreadLayout } from '../../reader/spread-layout';
import { pageAtOffset } from '../../reader/seek-position';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  InteractionManager,
  PixelRatio,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { ZoomablePage } from './ZoomablePage';
import { resolveCanvasAppearance, type ReaderPreferences } from '../../preferences';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ComicPage } from './ComicPage';
import { type EpubComic, type EpubComicPage } from '../../content';
import { contentLoader, contentLocatorFromBook } from '../../content/content-loader';

import { bookmarkRepository } from '../../data/bookmark-repository';
import { libraryRepository } from '../../data/library-repository';
import { readerSettingsRepository } from '../../data/reader-settings-repository';
import { statsRepository } from '../../data/stats-repository';
import type { StoredBook, StoredChapter } from '../../domain/models';
import { setNavigationBarAppearance } from '../../platform/system-bars';
import { setVolumeKeyPagingEnabled } from '../../platform/volume-keys';
import { chapterBoundaryDelta, turnTarget, tapDelta } from '../../reader/chapter-boundary';
import { orderedChapters } from '../../reader/chapter-navigation';
import { chapterPrefetcher, type PrefetchEdge } from '../../reader/chapter-prefetcher';
import { PageLoader } from '../../reader/page-loader';
import { ReaderController } from '../../reader/reader-controller';
import { FloatingPanel, PanelHeader } from '../../ui/components/floating-panel';
import { Button } from '../../ui/components/button';
import { SmoothGradient } from '../../ui/components/smooth-gradient';

import { useScreenStyles } from '../../ui/screen-styles';
import { readerAppearance, useTheme, typography } from '../../ui/theme';
import { IconButton } from '../../ui/components/icon-button';
import { lightImpact } from '../../ui/haptics';
import { motionEasing } from '../../ui/motion';
import { ReaderSettingsFields } from './ReaderSettingsFields';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

function ReaderBackHeader({
  title,
  subtitle,
  back,
  color,
  mutedColor,
  titleLines = 1,
}: {
  title: string;
  subtitle?: string;
  back: () => void;
  color: string;
  mutedColor: string;
  titleLines?: number;
}) {
  return (
    <View style={{ paddingHorizontal: 16, alignItems: 'flex-start' }}>
      <IconButton name="chevron-back" label="返回作品" onPress={back} color={color} />
      <Text
        numberOfLines={titleLines}
        style={{ color, ...typography.sectionTitle, marginTop: 8, textAlign: 'left' }}
      >
        {title}
      </Text>
      {!!subtitle && (
        <Text
          numberOfLines={1}
          style={{ color: mutedColor, ...typography.caption, marginTop: 2, textAlign: 'left' }}
        >
          {subtitle}
        </Text>
      )}
    </View>
  );
}

type ReaderDisplayPage = { page: EpubComicPage };

export function DocumentReader({
  book,
  back: navigateBack,
  onProgress,
  onSetCover,
  chapters = [],
  onSelectChapter,
  initialPosition,
}: {
  book: StoredBook;
  back: () => void;
  onProgress?: (progress: number, location: string) => void | Promise<void>;
  onSetCover?: (uri: string) => void;
  chapters?: StoredChapter[];
  onSelectChapter?: (chapter: StoredChapter, position?: 'start' | 'end') => void | Promise<void>;
  initialPosition?: 'start' | 'end';
}) {
  const { styles } = useScreenStyles();
  const { tokens, isDark: appIsDark, reducedMotion } = useTheme();
  const [failedPages, setFailedPages] = useState<Set<number>>(new Set());
  const reportPageError = useCallback((index: number, failed: boolean) => {
    setFailedPages((previous) => {
      if (previous.has(index) === failed) return previous;
      const next = new Set(previous);
      if (failed) next.add(index);
      else next.delete(index);
      return next;
    });
  }, []);
  const [comic, setComic] = useState<EpubComic>();
  const [error, setError] = useState('');
  const [openAttempt, setOpenAttempt] = useState(0);
  const [menu, setMenu] = useState(false);
  const [overview, setOverview] = useState<OverviewTab | null>(null);
  const [settings, setSettings] = useState(false);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [globalSettings, setGlobalSettings] = useState<ReaderPreferences>();
  const [bookOverrides, setBookOverrides] = useState<ReaderPreferences>({});
  const preferencesReady = globalSettings !== undefined;
  const {
    readingDirection = comic?.direction ?? 'ltr',
    tapZones = true,
    doubleTapZoom = true,
    smooth = true,
    dark = true,
    crop = false,
    notch = false,
    volume = true,
    pageMode = 'single',
    doubleOrder = 'natural',
    doubleCoverSolo = true,
    canvasBackground,
    paperTexture = 'none',
    gutterShadow = true,
    readingProfile,
  } = { ...globalSettings, ...bookOverrides };
  const canvasInfo = resolveCanvasAppearance({ canvasBackground, dark }, appIsDark);
  const [currentPage, setCurrentPage] = useState(0);
  const currentPageRef = useRef(0);
  const committedPageRef = useRef(0);
  const lastAnimatedTurn = useRef(-Infinity);
  const seekingPageRef = useRef<number>();
  const sliderDraggingRef = useRef(false);
  const seekOpacity = useSharedValue(1);
  const seekScale = useSharedValue(1);
  const seekStyle = useAnimatedStyle(() => ({
    opacity: seekOpacity.value,
    transform: [{ scale: seekScale.value }],
  }));
  const windowSize = useWindowDimensions();
  const [viewport, setViewport] = useState<{ width: number; height: number }>();
  const { width, height } = viewport ?? windowSize;
  const readingSessionRef = useRef<{ id: number; lastPage: number; pending: Promise<void> }>();
  const listRef = useRef<FlatList<ReaderDisplayPage[]>>(null);
  const pageLoaderRef = useRef<PageLoader>();
  const [pageLoader, setPageLoader] = useState<PageLoader>();
  const readerControllerRef = useRef<ReaderController>();
  const touchStart = useRef({ x: 0, y: 0, time: 0 });
  const gestureStartPageRef = useRef(0);
  const lastProgress = useRef({ progress: book.progress, location: book.currentLocation || 'epub:0' });
  const zoomedRef = useRef(false);
  const [zoomed, setZoomed] = useState(false);
  const multiTouch = useRef(false);
  const onZoomChange = useCallback((value: boolean) => {
    zoomedRef.current = value;
    setZoomed(value);
  }, []);
  const chapterTransitionRef = useRef<{ targetId: number; delta: -1 | 1 }>();
  const progressCallbackRef = useRef(onProgress);
  progressCallbackRef.current = onProgress;
  const progressReadyRef = useRef(false);
  const lastWrite = useRef<{ snapshot: typeof lastProgress.current; promise: Promise<void> }>();
  const progressTimer = useRef<ReturnType<typeof setTimeout>>();
  const flushProgress = () => {
    clearTimeout(progressTimer.current);
    progressTimer.current = undefined;
    if (!progressReadyRef.current) return Promise.resolve();
    const session = readingSessionRef.current;
    const pageIndex = committedPageRef.current;
    if (session && session.lastPage !== pageIndex) {
      session.lastPage = pageIndex;
      session.pending = statsRepository.recordPageViewed({ sessionId: session.id, bookId: book.id, pageIndex })
        .catch(console.warn);
    }
    const snapshot = lastProgress.current;
    if (lastWrite.current?.snapshot === snapshot) return lastWrite.current.promise;
    const callback = progressCallbackRef.current;
    try {
      const promise = Promise.resolve(callback?.(snapshot.progress, snapshot.location)).finally(() => {
        if (lastWrite.current?.snapshot === snapshot) lastWrite.current = undefined;
      });
      lastWrite.current = { snapshot, promise };
      return promise;
    } catch (reason) {
      return Promise.reject(reason);
    }
  };
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flushProgress().catch(console.warn);
    });
    return () => {
      subscription.remove();
      void flushProgress().catch(console.warn);
    };
  }, []);
  const doublePage = pageMode === 'double';
  const pagerKey = `${width}:${height}:${readingDirection}:${pageMode}:${doubleOrder}:${doubleCoverSolo}`;
  const pagerKeyRef = useRef(pagerKey);
  const scrollGestureRef = useRef(false);
  if (pagerKeyRef.current !== pagerKey) {
    pagerKeyRef.current = pagerKey;
    currentPageRef.current = committedPageRef.current;
    lastAnimatedTurn.current = -Infinity;
    seekingPageRef.current = undefined;
    sliderDraggingRef.current = false;
    scrollGestureRef.current = false;
  }
  useEffect(() => {
    StatusBar.setHidden(true, 'none');
    return () => {
      StatusBar.setHidden(false, 'none');
    };
  }, []);
  const appBars = useRef({ background: tokens.colors.background, light: !appIsDark });
  appBars.current = { background: tokens.colors.background, light: !appIsDark };
  useEffect(() => () => {
    setNavigationBarAppearance(appBars.current.background, appBars.current.light);
  }, []);
  useEffect(() => {
    if (!comic) return;
    const sheetOpen = overview !== null || settings || menu;
    const background = sheetOpen ? tokens.colors.surface : canvasInfo.canvas;
    setNavigationBarAppearance(background, sheetOpen ? !appIsDark : !canvasInfo.isDarkCanvas);
  }, [
    appIsDark,
    canvasInfo.canvas,
    canvasInfo.isDarkCanvas,
    comic,
    overview,
    settings,
    menu,
    tokens.colors.background,
    tokens.colors.surface,
  ]);
  useEffect(() => {
    let foreground = AppState.currentState === 'active';
    const heartbeat = setInterval(() => {
      const session = readingSessionRef.current;
      if (session && foreground) void statsRepository.pauseSession(session.id).catch(() => undefined);
    }, 15000);
    const subscription = AppState.addEventListener('change', (state) => {
      const session = readingSessionRef.current;
      const nextForeground = state === 'active';
      if (session && foreground !== nextForeground)
        void (
          nextForeground
            ? statsRepository.resumeSession(session.id)
            : statsRepository.pauseSession(session.id)
        ).catch(() => undefined);
      foreground = nextForeground;
    });
    return () => {
      clearInterval(heartbeat);
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    let active = true;
    void bookmarkRepository
      .listByBook(book.id)
      .then((entries) => {
        if (active) setBookmarks(entries.map((entry) => entry.pageIndex));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [book.id]);

  const toggleCurrentBookmark = useCallback(() => {
    const pageIndex = currentPageRef.current;
    lightImpact();
    setBookmarks((prev) =>
      prev.includes(pageIndex) ? prev.filter((item) => item !== pageIndex) : [...prev, pageIndex].sort((a, b) => a - b),
    );
    void bookmarkRepository.toggle(book.id, pageIndex).catch(() => undefined);
  }, [book.id]);

  const removeBookmark = useCallback((pageIndex: number) => {
    setBookmarks((prev) => prev.filter((item) => item !== pageIndex));
    void bookmarkRepository.remove(book.id, pageIndex).catch(() => undefined);
  }, [book.id]);

  useEffect(() => {
    let active = true;
    Promise.all([readerSettingsRepository.loadGlobal(), readerSettingsRepository.loadBookOverrides(book.id)])
      .then(([globalPreferences, overrides]) => {
        if (!active) return;
        setBookOverrides(overrides);
        setGlobalSettings(globalPreferences);
      })
      .catch(() => {
        if (active) setGlobalSettings({});
      });
    return () => {
      active = false;
    };
  }, [book.id]);
  const updatePreferences = (patch: ReaderPreferences) => {
    setBookOverrides((current) => ({ ...current, ...patch }));
    for (const key of Object.keys(patch) as (keyof ReaderPreferences)[]) {
      void readerSettingsRepository
        .saveBookOverride(book.id, key, patch[key])
        .catch((reason) => Alert.alert('无法保存阅读设置', String(reason)));
    }
  };
  useEffect(() => {
    if (!preferencesReady) return;
    setVolumeKeyPagingEnabled(volume);
    return () => setVolumeKeyPagingEnabled(false);
  }, [preferencesReady, volume]);
  const resetBookPreferences = async () => {
    await readerSettingsRepository.resetBookOverrides(book.id);
    setBookOverrides({});
  };
  useEffect(() => {
    let active = true;
    progressReadyRef.current = false;
    setComic(undefined);
    setError('');
    setCurrentPage(0);
    lastProgress.current = { progress: book.progress, location: book.currentLocation || book.format + ':0' };
    const ratio = PixelRatio.get() || 2;
    const targetWidth = Math.min(2048, Math.max(960, Math.round(width * ratio)));
    const openContentChapter = (target: StoredBook, chapterSessionId: string) =>
      contentLoader.open(contentLocatorFromBook(target), { sessionId: chapterSessionId, targetWidth });
    const controller = new ReaderController({
      targetWidth,
      prefetchDistance: book.remotePath ? 2 : 3,
      concurrency: book.remotePath ? 1 : 2,
      openChapter: openContentChapter,
      takePreloadedChapter: (target) => chapterPrefetcher.take(target),
    });
    readerControllerRef.current = controller;
    controller
      .open(book, (pageCount) => {
        const restoredLocation = book.currentLocation?.match(new RegExp('^' + book.format + ':(\\d+)$'));
        return initialPosition === 'start'
          ? 0
          : initialPosition === 'end'
            ? pageCount - 1
            : Math.max(
                0,
                Math.min(
                  pageCount - 1,
                  restoredLocation
                    ? Number(restoredLocation[1])
                    : Math.round(book.progress * (pageCount - 1)),
                ),
              );
      })
      .then((state) => {
        if (!active) {
          void controller.close().catch(console.warn);
          return;
        }
        const value = state.contentSession.comic;
        if (!value.pages.length) throw new Error('章节页表为空，已保留原阅读进度，请重新打开。');
        const restoredPage = state.currentPage;
        pageLoaderRef.current = state.pageLoader;
        setPageLoader(state.pageLoader);
        setComic({ ...value, author: value.author || book.author || '未知作者' });
        currentPageRef.current = restoredPage;
        committedPageRef.current = restoredPage;
        setCurrentPage(restoredPage);
        void libraryRepository.recordContentInfo(book.id, value.pages.length).catch(console.warn);
        progressReadyRef.current = true;
        updateProgress(restoredPage / Math.max(1, value.pages.length - 1), book.format + ':' + restoredPage);
        void flushProgress().catch(console.warn);
        const seriesId = 'seriesId' in book ? Number((book as StoredChapter).seriesId) : 0;
        if (seriesId > 0)
          void statsRepository
            .startSession({ bookId: book.id, seriesId })
            .then((id) => {
              // A slow session insert may complete after the first progress flush.
              const pageIndex = progressTimer.current ? restoredPage : committedPageRef.current;
              const pending = statsRepository.recordPageViewed({ sessionId: id, bookId: book.id, pageIndex })
                .catch(console.warn);
              if (!active) return pending.then(() => statsRepository.finishSession(id));
              readingSessionRef.current = { id, lastPage: pageIndex, pending };
            })
            .catch(() => undefined);
      })
      .catch((reason) => {
        if (!active) return;
        void libraryRepository.recordContentInfo(book.id, 0, 'error').catch(console.warn);
        setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      active = false;
      const readingSession = readingSessionRef.current;
      readingSessionRef.current = undefined;
      if (readingSession)
        void readingSession.pending.then(() => statsRepository.finishSession(readingSession.id)).catch(console.warn);
      if (readerControllerRef.current === controller) {
        readerControllerRef.current = undefined;
        pageLoaderRef.current = undefined;
        setPageLoader(undefined);
      }
      void controller.close().catch(console.warn);
    };
    // Geometry changes remount only the pager, never the content session or its
    // saved entry position. AppShell keys the reader by chapter ID.
  }, [book.id, initialPosition, openAttempt]);
  useEffect(() => {
    // During a native smooth scroll currentPage is only a visual preview. Do
    // not start decoding or prefetching from that preview; wait for the
    // settled page so JS work cannot compete with the scroll animation.
    if (!comic || currentPage !== committedPageRef.current) return;
    const loader = pageLoaderRef.current;
    if (!loader) return;
    let active = true;
    const task = InteractionManager.runAfterInteractions(() => {
      void loader
        .load(currentPage)
        .then(() => {
          if (active && committedPageRef.current === currentPage) loader.prefetchAround(currentPage);
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
      task.cancel();
    };
  }, [comic, currentPage]);
  const ordered = useMemo(() => orderedChapters(chapters), [chapters]);
  const chapterIndex = useMemo(
    () => ordered.findIndex((chapter) => chapter.id === book.id),
    [ordered, book.id],
  );
  const threshold = comic ? Math.min(20, Math.max(8, Math.ceil(comic.pages.length * 0.12))) : 0;
  const nearStart = currentPage <= threshold;
  const nearEnd = !!comic && currentPage >= comic.pages.length - 1 - threshold;
  const renderWidth = Math.min(2048, Math.max(960, Math.round(width * (PixelRatio.get() || 2))));
  useEffect(() => {
    if (!comic || chapterIndex < 0) return;
    // Start warming the neighboring chapter while there is still enough time
    // for SAF/ZIP work to finish before the user reaches the edge.

    const candidates: Array<{ chapter: StoredChapter | undefined; edge: PrefetchEdge }> = [];
    if (nearStart) candidates.push({ chapter: ordered[chapterIndex - 1], edge: 'end' });
    if (nearEnd) candidates.push({ chapter: ordered[chapterIndex + 1], edge: 'start' });
    let active = true;
    const task = InteractionManager.runAfterInteractions(() => {
      const loader = pageLoaderRef.current;
      if (!loader || !candidates.length) return;
      void loader
        .load(committedPageRef.current)
        .then(() =>
          Promise.all(
            candidates.map(async ({ chapter, edge }) => {
              if (!chapter || !active || chapter.remotePath) return;
              const acquired = await libraryRepository.acquireChapterLocal(chapter);
              try {
                if (!active) return;
                await chapterPrefetcher.prefetch(acquired.chapter, edge, renderWidth, (target, sessionId) =>
                  contentLoader.open(contentLocatorFromBook(target), { sessionId, targetWidth: renderWidth }),
                );
              } finally {
                acquired.release();
              }
            }),
          ),
        )
        .catch(() => undefined);
    });
    return () => {
      active = false;
      task.cancel();
    };
  }, [chapterIndex, ordered, comic, nearStart, nearEnd, renderWidth]);
  useEffect(() => {
    if (!comic) return;
    // This sync is for a new chapter/layout only. Including currentPage here
    // interrupts FlatList's native smooth-scroll animation after every tap.
    onZoomChange(false);
    setCurrentPage(committedPageRef.current);
  }, [comic, pageMode, doubleOrder, doubleCoverSolo, readingDirection, width, height]);
  const updateProgress = (progress: number, location: string) => {
    if (lastProgress.current.location !== location || lastProgress.current.progress !== progress)
      lastProgress.current = { progress, location };
  };
  const leaving = useRef(false);
  const leaveReader = async () => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      await flushProgress();
      navigateBack();
    } catch (reason) {
      leaving.current = false;
      console.warn(reason);
      Alert.alert('进度保存失败', '请重试返回，以免丢失当前阅读位置。');
    }
  };
  const back = leaveReader;
  const leaveReaderRef = useRef<() => Promise<void>>();
  leaveReaderRef.current = leaveReader;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void leaveReaderRef.current?.();
      return true;
    });
    return () => subscription.remove();
  }, []);
  const pageChanged = (page: number) => {
    if (!comic || leaving.current || chapterTransitionRef.current) return;
    const safe = Math.max(0, Math.min(comic.pages.length - 1, page));
    sliderDraggingRef.current = false;
    currentPageRef.current = safe;
    committedPageRef.current = safe;
    setCurrentPage(safe);
    // Keep the latest page available for lifecycle flushes while coalescing turns.
    updateProgress(safe / Math.max(1, comic.pages.length - 1), `${book.format}:${safe}`);
    clearTimeout(progressTimer.current);
    progressTimer.current = setTimeout(() => void flushProgress().catch(console.warn), 350);
  };
  const layout = useMemo(
    () => spreadLayout(comic?.pages.length ?? 0, readingDirection, doublePage, doubleCoverSolo),
    [comic, readingDirection, doublePage, doubleCoverSolo],
  );
  const { toGroup } = layout;
  const displayGroups = useMemo(() => {
    if (!comic) return [];
    return Array.from({ length: layout.groupCount }, (_, group) =>
      layout.pages(group, doubleOrder).map(index => ({ page: comic.pages[index]! })),
    );
  }, [comic, layout, doubleOrder]);
  const changeChapter = (delta: -1 | 1) => {
    const target = chapterIndex < 0 ? undefined : ordered[chapterIndex + delta];
    if (!target || !onSelectChapter || chapterTransitionRef.current) return;
    lastAnimatedTurn.current = -Infinity;
    seekingPageRef.current = undefined;
    sliderDraggingRef.current = false;

    chapterTransitionRef.current = { targetId: target.id, delta };
    lightImpact();
    void flushProgress()
      .then(() => onSelectChapter(target, delta === 1 ? 'start' : 'end'))
      .catch((reason) => {
        chapterTransitionRef.current = undefined;
        Alert.alert('无法切换章节', String(reason));
      });
  };
  const goTo = (actual: number, animated = smooth) => {
    if (!comic || leaving.current || chapterTransitionRef.current) return;
    if (actual >= comic.pages.length) return changeChapter(1);
    if (actual < 0) return changeChapter(-1);
    const safe = Math.max(0, Math.min(comic.pages.length - 1, actual));
    seekingPageRef.current = safe;
    const targetGroup = toGroup(safe);
    const currentGroup = toGroup(currentPageRef.current);
    // Queue the target at high priority before the native animation reveals it.
    // The load is intentionally not awaited: FlatList should start moving
    // immediately, while PageLoader prevents duplicate render work.
    void pageLoaderRef.current?.load(safe).catch(() => undefined);
    const now = Date.now();
    const animate =
      animated &&
      !reducedMotion &&
      Math.abs(targetGroup - currentGroup) === 1 &&
      now - lastAnimatedTurn.current >= tokens.motion.emphasis;
    lastAnimatedTurn.current = animate ? now : -Infinity;
    listRef.current?.scrollToIndex({ index: targetGroup, animated: animate });
    // Android can omit the last scroll event for programmatic animations.
    // The requested page is authoritative until a new drag begins.
    pageChanged(safe);
  };
  const seekToPage = (page: number) => {
    if (
      !reducedMotion &&
      comic &&
      toGroup(Math.max(0, Math.min(comic.pages.length - 1, page))) !== toGroup(currentPageRef.current)
    ) {
      seekOpacity.value = 0.2;
      seekScale.value = 0.985;
      goTo(page, false);
      seekOpacity.value = withTiming(1, { duration: 220, easing: motionEasing });
      seekScale.value = withTiming(1, { duration: 220, easing: motionEasing });
    } else {
      goTo(page, false);
    }
  };
  const turn = (delta: -1 | 1) => {
    if (!comic || zoomedRef.current || menu || overview !== null || settings) return;
    goTo(
      turnTarget(
        committedPageRef.current,
        delta,
        comic.pages.length,
        readingDirection,
        doublePage,
        doubleCoverSolo,
      ),
    );
  };
  const turnRef = useRef(turn);
  turnRef.current = turn;
  useEffect(() => {
    if (!volume) return;
    const subscription = DeviceEventEmitter.addListener('veaderVolumeKey', (key: string) =>
      turnRef.current(key === 'up' ? -1 : 1),
    );
    return () => subscription.remove();
  }, [volume]);
  const handleTouchRelease = (event?: import('react-native').GestureResponderEvent) => {
    const start = touchStart.current;
    const multiple = multiTouch.current;
    multiTouch.current = false;
    touchStart.current = { x: 0, y: 0, time: 0 };
    if (!comic || multiple || zoomedRef.current || !start.time || pagerKeyRef.current !== pagerKey) return;
    const dx = (event?.nativeEvent.pageX ?? start.x) - start.x;
    const dy = (event?.nativeEvent.pageY ?? start.y) - start.y;
    const vertical = readingDirection === 'vertical';
    const main = vertical ? dy : dx,
      cross = vertical ? dx : dy;
    if (Math.abs(main) >= 24 && Math.abs(main) > Math.abs(cross)) {
      const delta = chapterBoundaryDelta(
        main,
        readingDirection,
        gestureStartPageRef.current,
        comic.pages.length,
        24,
        doublePage,
        doubleCoverSolo,
      );
      if (delta) changeChapter(delta);
    }
  };
  // Only the exclusive single-tap recognizer may turn pages or change the menu.
  // FlatList touch releases still handle outward swipes at chapter boundaries.
  const handleTap = (x: number, y: number) => {
    if (zoomedRef.current || scrollGestureRef.current || pagerKeyRef.current !== pagerKey) return;
    const vertical = readingDirection === 'vertical';
    const delta = tapZones
      ? tapDelta(vertical ? y : x, vertical ? height : width, readingDirection)
      : 0;
    if (failedPages.has(committedPageRef.current) && !delta && !menu) return;
    if (menu || !delta) {
      sliderDraggingRef.current = false;
      setMenu(!menu);
    } else turn(delta > 0 ? 1 : -1);
  };
  const menuDark = appIsDark;
  const [pageRatios, setPageRatios] = useState<Record<string, number>>({});
  const reportPageAspectRatio = useCallback((pageKey: string, ratio: number) => {
    setPageRatios((previous) => (previous[pageKey] === ratio ? previous : { ...previous, [pageKey]: ratio }));
  }, []);
  const renderPageGroup = ({ item, index: groupIndex }: { item: ReaderDisplayPage[]; index: number }) => {
    const isVertical = readingDirection === 'vertical';
    const activeGroup = toGroup(currentPageRef.current);
    // A single image already uses native contain. Only a spread needs the
    // measured ratios to align its two pages along the gutter.
    const single = item.length === 1;
    const sizes = single
      ? [{ width, height }]
      : spreadSizes(
          item.map(({ page }) => pageRatios[page.imageUri] ?? 0.68),
          width,
          height,
          isVertical,
        );
    const contentWidth = isVertical
      ? Math.max(...sizes.map((size) => size.width))
      : sizes.reduce((sum, size) => sum + size.width, 0);
    const contentHeight = isVertical
      ? sizes.reduce((sum, size) => sum + size.height, 0)
      : Math.max(...sizes.map((size) => size.height));
    return (
      <ZoomablePage
        width={width}
        height={height}
        active={groupIndex === activeGroup}
        zoomed={zoomed}
        doubleTapZoom={doubleTapZoom}
        first={groupIndex === 0}
        last={groupIndex === displayGroups.length - 1}
        vertical={isVertical}
        onEdge={(movement) => {
          if (
            !comic ||
            zoomedRef.current ||
            pagerKeyRef.current !== pagerKey ||
            groupIndex !== toGroup(committedPageRef.current)
          )
            return;
          const delta = chapterBoundaryDelta(
            movement,
            readingDirection,
            committedPageRef.current,
            comic.pages.length,
            24,
            doublePage,
            doubleCoverSolo,
          );
          if (delta) changeChapter(delta);
        }}
        onTap={handleTap}
        onZoomChange={onZoomChange}
      >
        <View
          style={{
            width: contentWidth,
            height: contentHeight,
            flexDirection: isVertical ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {item.map((display, i) => (
            <ComicPage
              key={display.page.index}
              page={display.page}
              width={sizes[i]!.width}
              height={sizes[i]!.height}
              crop={crop}
              dark={canvasInfo.isDarkCanvas}
              canvasColor={canvasInfo.canvas}
              pageLoader={pageLoader}
              onAspectRatio={single ? undefined : reportPageAspectRatio}
              onErrorChange={reportPageError}
            />
          ))}
          {item.length === 2 && gutterShadow !== false && !isVertical && (
            <View
              testID="double-page-gutter"
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: sizes[0]!.width - 14,
                top: 0,
                bottom: 0,
                width: 28,
                alignItems: 'center',
              }}
            >
              <SmoothGradient
                orientation="horizontal"
                colors={[
                  'rgba(0,0,0,0)',
                  'rgba(0,0,0,0.22)',
                  'rgba(0,0,0,0.40)',
                  'rgba(0,0,0,0.22)',
                  'rgba(0,0,0,0)',
                ]}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={{
                  width: 1,
                  height: '100%',
                  backgroundColor: 'rgba(0,0,0,0.34)',
                }}
              />
            </View>
          )}
        </View>
      </ZoomablePage>
    );
  };
  if (error)
    return (
      <SafeAreaView style={styles.documentReader}>
        <View style={styles.documentTop}>
          <ReaderBackHeader
            title={book.title}
            titleLines={2}
            back={back}
            color={readerAppearance.dark.text}
            mutedColor={readerAppearance.dark.muted}
          />
        </View>
        <View style={styles.readerMessage}>
          <Ionicons name="warning-outline" size={38} color={readerAppearance.dark.accent} />
          <Text style={styles.errorText}>{error}</Text>
          <Button label="重试" onPress={() => setOpenAttempt(attempt => attempt + 1)} />
        </View>
      </SafeAreaView>
    );
  if (!comic || !preferencesReady)
    return (
      <SafeAreaView style={styles.documentReader}>
        <View style={styles.readerMessage}>
          <ActivityIndicator color={readerAppearance.dark.accent} size="large" />
          <Text style={styles.readerChapter}>正在建立 {book.format.toUpperCase()} 页表…</Text>
        </View>
      </SafeAreaView>
    );
  return (
    <View style={[styles.comicReader, { backgroundColor: canvasInfo.canvas }]}>
      <StatusBar hidden barStyle={menuDark ? 'light-content' : 'dark-content'} />
      <Animated.View
        collapsable={false}
        style={[{ flex: 1 }, seekStyle]}
        onLayout={({ nativeEvent: { layout } }) => {
          if (layout.width > 0 && layout.height > 0 && (layout.width !== width || layout.height !== height)) {
            setViewport({ width: layout.width, height: layout.height });
          }
        }}
      >
        <FlatList
          key={pagerKey}
          ref={listRef}
          data={displayGroups}
          extraData={`${canvasInfo.canvas}:${paperTexture}:${gutterShadow}:${crop}:${pageMode}:${readingDirection}:${Object.keys(pageRatios).length}:${zoomed}`}
          scrollEnabled={!zoomed}
          horizontal={readingDirection !== 'vertical'}
          pagingEnabled
          initialScrollIndex={toGroup(committedPageRef.current)}
          getItemLayout={(_, index) => ({
            length: readingDirection === 'vertical' ? height : width,
            offset: (readingDirection === 'vertical' ? height : width) * index,
            index,
          })}
          windowSize={3}
          initialNumToRender={3}
          maxToRenderPerBatch={4}
          updateCellsBatchingPeriod={16}
          removeClippedSubviews={false}
          keyExtractor={(group) => group.map((item) => item.page.index).join('|')}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          renderItem={renderPageGroup}
          onScroll={
            !menu
              ? undefined
              : (event) => {
                  // Initial layout and rotation also emit scroll events. Only a user
                  // drag may preview another spread, never replace a restored page.
                  if (
                    !scrollGestureRef.current ||
                    seekingPageRef.current !== undefined ||
                    pagerKeyRef.current !== pagerKey ||
                    sliderDraggingRef.current
                  ) return;
                  const axis = readingDirection === 'vertical' ? height : width;
                  const offset =
                    readingDirection === 'vertical'
                      ? event.nativeEvent.contentOffset.y
                      : event.nativeEvent.contentOffset.x;
                  // Preview only. A settled scroll or explicit seek owns the saved page.
                  const previewPage = pageAtOffset({
                    offset, extent: axis, pageCount: comic.pages.length,
                    direction: readingDirection, doublePage, doubleCoverSolo,
                  });
                  if (previewPage === undefined) return;
                  const committed = committedPageRef.current;
                  const page = toGroup(previewPage) === toGroup(committed) ? committed : previewPage;
                  if (page !== currentPageRef.current) {
                    currentPageRef.current = page;
                    // Only render a preview while the menu is visible. A closed-menu
                    // swipe stays on the native pager path and avoids JS interruptions.
                    setCurrentPage(page);
                  }
                }
          }
          scrollEventThrottle={48}
          onTouchStart={(event) => {
            const touches = (event.nativeEvent as unknown as { touches?: unknown[] }).touches;
            if (touches && touches.length > 1) multiTouch.current = true;
            else if (!multiTouch.current) {
              const x = event.nativeEvent.pageX ?? event.nativeEvent.locationX;
              const y = event.nativeEvent.pageY ?? event.nativeEvent.locationY;
              scrollGestureRef.current = false;
              touchStart.current = { x, y, time: Date.now() };

              gestureStartPageRef.current = currentPageRef.current;
            }
          }}
          onTouchCancel={() => {
            touchStart.current.time = 0;
            multiTouch.current = false;
          }}
          onTouchEnd={handleTouchRelease}
          onScrollBeginDrag={() => {
            if (pagerKeyRef.current !== pagerKey) return;
            scrollGestureRef.current = true;
            seekingPageRef.current = undefined;
            lastAnimatedTurn.current = -Infinity;

            gestureStartPageRef.current = currentPageRef.current;
          }}
          onMomentumScrollEnd={(event) => {
            if (
              pagerKeyRef.current !== pagerKey ||
              (!scrollGestureRef.current && seekingPageRef.current === undefined)
            )
              return;
            scrollGestureRef.current = false;
            if (zoomedRef.current || chapterTransitionRef.current) return;
            const offset =
              readingDirection === 'vertical'
                ? event.nativeEvent.contentOffset.y
                : event.nativeEvent.contentOffset.x;
            if (sliderDraggingRef.current) return;
            const settled = pageAtOffset({
              offset,
              extent: readingDirection === 'vertical' ? height : width,
              pageCount: comic.pages.length,
              direction: readingDirection,
              doublePage,
              doubleCoverSolo,
              target: seekingPageRef.current,
            });
            if (settled === undefined) return;
            const committed = committedPageRef.current;
            if (toGroup(settled) !== toGroup(committed)) pageChanged(settled);
            else if (currentPageRef.current !== committed) {
              currentPageRef.current = committed;
              setCurrentPage(committed);
            }
          }}
        />
      </Animated.View>
      {paperTexture !== 'none' && (
        <View
          testID="reader-paper-texture"
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { zIndex: 4 }]}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  paperTexture === 'vintage'
                    ? canvasInfo.isDarkCanvas
                      ? 'rgba(235,204,148,0.10)'
                      : 'rgba(216,186,132,0.17)'
                    : paperTexture === 'rough'
                      ? canvasInfo.isDarkCanvas
                        ? 'rgba(255,240,208,0.07)'
                        : 'rgba(232,216,184,0.11)'
                      : canvasInfo.isDarkCanvas
                        ? 'rgba(255,244,220,0.04)'
                        : 'rgba(244,234,212,0.06)',
              },
            ]}
          />
          {paperTexture === 'vintage' && (
            <>
              <SmoothGradient
                orientation="horizontal"
                colors={['rgba(116,86,42,0.14)', 'rgba(116,86,42,0)']}
                style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 28 }}
              />
              <SmoothGradient
                orientation="horizontal"
                colors={['rgba(116,86,42,0)', 'rgba(116,86,42,0.14)']}
                style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 28 }}
              />
            </>
          )}
        </View>
      )}
      <ReaderMenu
        visible={menu && overview === null}
        comic={comic}
        currentPage={currentPage}
        readingDirection={readingDirection}
        notch={notch}
        pageMode={pageMode}
        doubleCoverSolo={doubleCoverSolo}
        onToggleDoubleCoverSolo={() => updatePreferences({ doubleCoverSolo: !doubleCoverSolo })}
        sliderDraggingRef={sliderDraggingRef}
        back={back}
        openDirectory={() => setOverview('grid')}
        openSettings={() => setSettings(true)}
        onSeek={seekToPage}
        coverUri={book.coverUri}
        pageLoader={pageLoader}
        isBookmarked={bookmarks.includes(currentPage)}
        onToggleBookmark={toggleCurrentBookmark}
        onTogglePageMode={() => updatePreferences({ pageMode: pageMode === 'double' ? 'single' : 'double' })}
        openOverview={(tab) => setOverview(tab)}
      />
      <PageOverviewSheet
        visible={overview !== null}
        initialTab={overview ?? 'grid'}
        pageMode={pageMode}
        comic={comic}
        book={book}
        chapters={chapters}
        currentPage={currentPage}
        readingDirection={readingDirection}
        doubleCoverSolo={doubleCoverSolo}
        pageLoader={pageLoader}
        bookmarks={bookmarks}
        onClose={() => setOverview(null)}
        onSelectPage={seekToPage}
        onRemoveBookmark={removeBookmark}
        onSelectChapter={async (chapter) => {
          try {
            await flushProgress();
            await onSelectChapter?.(chapter);
          } catch (reason) {
            console.warn(reason);
            Alert.alert('章节切换失败', '请重试，当前阅读位置将继续保留。');
          }
        }}
      />
      <FloatingPanel
        style={{ backgroundColor: tokens.colors.background }}
        visible={settings}
        onClose={() => setSettings(false)}
        maxHeight="90%"
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingBottom: 16 }}
        >
          <PanelHeader
            title="详细阅读设置"
            trailing={<IconButton name="close" label="关闭阅读设置" onPress={() => setSettings(false)} />}
          />
          <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText, marginBottom: 16 }]}>
            {Object.keys(bookOverrides).length ? '本书使用单独设置' : '本书使用全局默认设置'}
          </Text>
          <View style={{ flexDirection: width > height ? 'row' : 'column', gap: 12 }}>
            {Object.keys(bookOverrides).length > 0 && (
              <Button
                variant="secondary"
                label="恢复全局默认"
                onPress={() => {
                  void resetBookPreferences().catch((reason) => Alert.alert('无法恢复设置', String(reason)));
                }}
                style={width > height ? { flex: 1 } : undefined}
              />
            )}
            {onSetCover && (
              <Button
                variant="secondary"
                label={'将当前第 ' + (currentPage + 1) + ' 页设为作品封面'}
                icon="image-outline"
                style={width > height ? { flex: 1 } : undefined}
                onPress={() => {
                  pageLoaderRef.current
                    ?.load(currentPage)
                    .then((result) => {
                      onSetCover(result.uri);
                      setSettings(false);
                    })
                    .catch(console.warn);
                }}
              />
            )}
          </View>
          <ReaderSettingsFields
            value={{
              readingDirection,
              smooth,
              pageMode,
              doubleCoverSolo,
              doubleOrder,
              crop,
              tapZones,
              doubleTapZoom,
              dark,
              notch,
              volume,
              canvasBackground,
              paperTexture,
              gutterShadow,
              readingProfile,
            }}
            onChange={updatePreferences}
          />
        </ScrollView>
      </FloatingPanel>
    </View>
  );
}

function spreadSizes(ratios: number[], width: number, height: number, vertical: boolean) {
  const total = ratios.reduce((sum, ratio) => sum + (vertical ? 1 / ratio : ratio), 0);
  const scale = vertical ? Math.min(width, height / total) : Math.min(height, width / total);
  return ratios.map((ratio) =>
    vertical ? { width: scale, height: scale / ratio } : { width: scale * ratio, height: scale },
  );
}

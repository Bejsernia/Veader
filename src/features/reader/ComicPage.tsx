import { PressableScale } from '../../ui/components/pressable-scale';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { invalidatePageCacheUri, schedulePageCacheTrim } from '../../cache';
import { cropPageImage, type EpubComicPage } from '../../content';
import { acquireCacheLease } from '../../data/cache-leases';
import type { PageLoader } from '../../reader/page-loader';
import { useScreenStyles } from '../../ui/screen-styles';
import { readerAppearance, useTheme } from '../../ui/theme';
export const ComicPage = React.memo(function ComicPage({
  page,
  width,
  height,
  crop = false,
  dark = true,
  canvasColor,
  pageLoader,
  onAspectRatio,
  onErrorChange,
}: {
  page: EpubComicPage;
  width: number;
  height: number;
  crop?: boolean;
  dark?: boolean;
  canvasColor?: string;
  pageLoader?: PageLoader;
  onAspectRatio?: (pageKey: string, ratio: number) => void;
  onErrorChange?: (index: number, failed: boolean) => void;
}) {
  const { styles } = useScreenStyles();
  const { reducedMotion } = useTheme();
  const [source, setSource] = useState<string>(() =>
    crop ? '' : (pageLoader?.getState(page.index).uri ?? ''),
  );
  const [error, setError] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [showSpinner, setShowSpinner] = useState(false);
  const appliedRetry = useRef(0);
  const failedImage = useRef('');
  const pageKey = `${page.index}:${crop}:${retryAttempt}`;
  const lastPageKeyRef = useRef('');
  const initialCachedRef = useRef(false);
  if (lastPageKeyRef.current !== pageKey) {
    lastPageKeyRef.current = pageKey;
    initialCachedRef.current = !crop && Boolean(pageLoader?.getState(page.index).uri);
  }
  useEffect(() => {
    if (source || error) {
      setShowSpinner(false);
      return;
    }
    const timer = setTimeout(() => setShowSpinner(true), 180);
    return () => clearTimeout(timer);
  }, [source, error]);
  useEffect(() => {
    onErrorChange?.(page.index, error);
    return () => onErrorChange?.(page.index, false);
  }, [error, page.index, onErrorChange]);

  useEffect(() => {
    let active = true;
    let releaseImage: (() => void) | undefined;
    const retryRequested = retryAttempt !== appliedRetry.current;
    appliedRetry.current = retryAttempt;
    const cachedSource = crop || retryRequested ? '' : (pageLoader?.getState(page.index).uri ?? '');
    setSource(cachedSource);
    setError(false);
    const unsubscribe = pageLoader?.subscribe((state) => {
      if (!active || state.index !== page.index) return;
      if (state.status === 'ready' && state.uri && !crop) setSource(state.uri);
      if (state.status === 'error') setError(true);
    });
    const load = pageLoader
      ? (async () => {
          if (retryRequested) {
            if (failedImage.current) await invalidatePageCacheUri(failedImage.current);
            return (await pageLoader.retry(page.index)).uri;
          }
          return (await pageLoader.load(page.index)).uri;
        })()
      : Promise.reject(new Error('阅读页面加载器未就绪'));
    load
      .then((uri) => (crop ? cropPageImage(uri) : uri))
      .then((uri) => {
        if (!active) return;
        releaseImage = acquireCacheLease(uri);
        setSource(uri);
      })
      .catch(() => active && setError(true));
    return () => {
      active = false;
      unsubscribe?.();
      releaseImage?.();
      schedulePageCacheTrim();
    };
  }, [page.index, crop, pageLoader, retryAttempt]);
  const imageSource = useMemo(() => ({ uri: source }), [source]);
  const image =
    source && !error ? (
      <Image
        source={imageSource}
        fadeDuration={initialCachedRef.current || reducedMotion ? 0 : 180}
        style={styles.epubImage}
        resizeMode="contain"
        onError={() => {
          failedImage.current = source;
          setError(true);
        }}
        onLoad={
          !onAspectRatio
            ? undefined
            : (event) => {
                const imageWidth = event.nativeEvent.source?.width ?? 0;
                const imageHeight = event.nativeEvent.source?.height ?? 0;
                if (imageWidth > 0 && imageHeight > 0)
                  onAspectRatio?.(page.imageUri, imageWidth / imageHeight);
              }
        }
      />
    ) : (
      <View style={styles.readerMessage}>
        {error ? (
          <>
            <Ionicons name="warning-outline" size={32} color={readerAppearance.dark.accent} />
            <Text style={[styles.readerChapter, { color: readerAppearance[dark ? 'dark' : 'light'].muted }]}>
              第 {page.index + 1} 页加载失败
            </Text>
            <PressableScale
              scale={0.99}
              accessibilityRole="button"
              accessibilityLabel={`重试第 ${page.index + 1} 页`}
              onTouchStart={(event) => event.stopPropagation()}
              onTouchEnd={(event) => event.stopPropagation()}
              onPress={() => {
                setError(false);
                setSource('');
                setRetryAttempt((value) => value + 1);
              }}
              style={{ minWidth: 96, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: readerAppearance[dark ? 'dark' : 'light'].accent, fontWeight: '700' }}>
                点击重试
              </Text>
            </PressableScale>
          </>
        ) : showSpinner ? (
          <ActivityIndicator color={readerAppearance.dark.accent} />
        ) : null}
      </View>
    );
  return (
    <View
      style={[
        styles.epubPage,
        { width, height, backgroundColor: canvasColor ?? readerAppearance[dark ? 'dark' : 'light'].canvas },
      ]}
    >
      {image}
    </View>
  );
});

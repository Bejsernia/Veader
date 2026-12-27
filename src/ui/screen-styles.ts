import { StyleSheet } from 'react-native';
import { readerAppearance, ThemeTokens, useTheme } from './theme';

// Feature-specific layouts only. Shared controls live in components/.
function createScreenStyles(tokens: ThemeTokens) {
  const styles = StyleSheet.create({
    flex: { flex: 1 },
    page: { padding: 16, paddingBottom: 28 },
    meta: { ...tokens.typography.caption, color: tokens.colors.mutedText },
    sectionTitle: { ...tokens.typography.sectionTitle, color: tokens.colors.text },
    rowTitle: { ...tokens.typography.row, color: tokens.colors.text, marginBottom: 4 },
    detailTop: { flexDirection: 'row', justifyContent: 'space-between' },
    readerTop: {
      position: 'absolute',
      top: 10,
      left: 0,
      right: 0,
      paddingHorizontal: 16,
      backgroundColor: readerAppearance.dark.overlay,
      flexDirection: 'row',
      alignItems: 'center',
    },
    readerTopTitle: {
      position: 'absolute',
      left: 64,
      right: 64,
      top: 0,
      bottom: 0,
      minWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    readerBook: {
      ...tokens.typography.label,
      color: readerAppearance.dark.text,
      fontWeight: '700',
      textAlign: 'center',
      maxWidth: '100%',
    },
    readerChapter: {
      color: readerAppearance.dark.muted,
      ...tokens.typography.caption,
      marginTop: 3,
      textAlign: 'center',
      maxWidth: '100%',
    },
    empty: { width: '100%', alignItems: 'center', gap: 10, paddingVertical: 40 },
    sourceCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.spacing.md,
      backgroundColor: tokens.colors.surface,
      padding: tokens.spacing.lg,
      borderRadius: tokens.radius.group,
      marginBottom: 12,
    },
    sourceIcon: {
      width: 48,
      height: 48,
      borderRadius: tokens.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sourceStatus: { ...tokens.typography.caption, color: tokens.colors.primary, marginTop: 5 },
    documentReader: { flex: 1, backgroundColor: readerAppearance.dark.canvas },
    documentTop: { minHeight: 112, paddingTop: 16, backgroundColor: readerAppearance.dark.canvas },
    readerMessage: { flex: 1, padding: 30, alignItems: 'center', justifyContent: 'center', gap: 18 },
    errorText: {
      ...tokens.typography.body,
      color: readerAppearance.dark.text,
      textAlign: 'center',
      lineHeight: 22,
    },
    comicReader: { flex: 1, backgroundColor: readerAppearance.dark.canvas },
    epubPage: {
      backgroundColor: readerAppearance.dark.canvas,
      alignItems: 'center',
      justifyContent: 'center',
    },
    epubImage: { width: '100%', height: '100%' },
    epubBottom: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: readerAppearance.dark.overlay,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 16,
    },
    epubCounter: {
      ...tokens.typography.row,
      flex: 1,
      minWidth: 0,
      color: readerAppearance.dark.text,
      fontWeight: '600',
      textAlign: 'center',
    },
    readerOverlay: { zIndex: 20, elevation: 20 },
    quickActions: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
      minHeight: 48,
      marginTop: 0,
    },
    sourceSwipe: {
      position: 'relative',
      overflow: 'hidden',
      borderRadius: tokens.radius.group,
      marginBottom: 12,
    },
    sourceDelete: {
      position: 'absolute',
      right: 0,
      top: 0,
      bottom: 0,
      width: 78,
      backgroundColor: tokens.colors.danger,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    sourceDeleteText: { color: tokens.colors.onPrimary, ...tokens.typography.caption, fontWeight: '600' },
    readerMenuSurface: { marginHorizontal: 12, borderRadius: tokens.radius.xl, overflow: 'hidden' },
    tagList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    categoryCardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    statsPanel: {
      backgroundColor: tokens.colors.surface,
      borderRadius: tokens.radius.group,
      padding: 16,
      marginTop: 24,
      gap: tokens.spacing.md,
    },
  });
  const categoryStyles = StyleSheet.create({
    customCategoryCard: {
      backgroundColor: tokens.colors.surface,
      borderRadius: tokens.radius.lg,
      padding: 16,
      marginTop: tokens.spacing.lg,
    },
  });
  const statsChartStyles = StyleSheet.create({
    dailyYAxis: { width: 34, height: 152, marginRight: 8, position: 'relative' },
    dailyYAxisTicks: { height: 128, justifyContent: 'space-between' },
    dailyAxisText: { ...tokens.typography.caption, color: tokens.colors.mutedText, textAlign: 'right' },
    dailyPlot: { height: 152 },
    dailyPlotArea: { position: 'relative' },
    dailyGridLine: {
      position: 'absolute',
      left: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: tokens.colors.divider,
    },
    dailyBarsRow: { flexDirection: 'row', alignItems: 'flex-end' },
    dailyBarSlot: { height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
    dailyBar: { borderRadius: 4, backgroundColor: tokens.colors.accent },
    dailyXAxis: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: 4 },
    dailyXAxisLabel: { ...tokens.typography.caption, color: tokens.colors.mutedText, textAlign: 'center' },
  });
  const pageLayoutStyles = StyleSheet.create({
    rowContent: { flex: 1, minWidth: 0 },
  });
  const layoutStyles = StyleSheet.create({
    detailTopAligned: { marginHorizontal: -12 },
    sourceCardInset: { marginRight: 0, marginBottom: 0 },
    sourceDeleteInset: { right: 0, top: 0, bottom: 0, width: 60 },
  });
  const uiStyles = StyleSheet.create({
    loadingState: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  });
  const categoryUiStyles = StyleSheet.create({
    categoryDetailCount: { ...tokens.typography.caption, marginTop: 8, marginBottom: 20 },
  });
  return {
    styles,
    categoryStyles,
    statsChartStyles,
    pageLayoutStyles,
    layoutStyles,
    uiStyles,
    categoryUiStyles,
  };
}
const cache = new WeakMap<ThemeTokens, ReturnType<typeof createScreenStyles>>();
export function useScreenStyles() {
  const { tokens } = useTheme();
  let styles = cache.get(tokens);
  if (!styles) {
    styles = createScreenStyles(tokens);
    cache.set(tokens, styles);
  }
  return styles;
}

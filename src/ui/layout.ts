export function navigationHeight(fontScale: number) {
  return 74 + Math.ceil(Math.max(0, fontScale - 1) * 18);
}

export function getGridLayout(width: number, fontScale = 1, phoneColumns: 2 | 3 = 3) {
  const contentWidth = Math.min(width, 1100);
  const gutter = width >= 600 ? 16 : phoneColumns === 3 && width >= 360 ? 10 : 12;
  const baseInset = width >= 900 ? 32 : width >= 600 ? 24 : 16;
  const pageInset = baseInset + (width - contentWidth) / 2;
  const defaultColumns =
    width < 360
      ? 2
      : width < 600
        ? phoneColumns
        : Math.min(6, Math.floor((contentWidth - baseInset * 2 + gutter) / (120 + gutter)));
  const columns =
    fontScale >= 1.8
      ? 1
      : fontScale > 1.2 && width < 600
        ? Math.min(2, defaultColumns)
        : Math.max(1, Math.floor(defaultColumns / Math.max(1, fontScale / 1.3)));
  const available = Math.max(0, width - pageInset * 2 - gutter * (columns - 1));
  return { columns, gutter, pageInset, cardWidth: available / columns };
}
export function isCompactWidth(width: number) {
  return width < 380;
}

export function contentMaxWidth(width: number) {
  return Math.min(width - 32, 760);
}

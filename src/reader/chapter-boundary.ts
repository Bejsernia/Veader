import { spreadLayout } from './spread-layout';

export type ReaderDirection = 'ltr' | 'rtl' | 'vertical';

/**
 * Converts a finger movement at a chapter edge into a chapter transition.
 * This intentionally uses finger coordinates only; FlatList content offsets
 * have the opposite sign in RTL mode and must not be mixed into this rule.
 */
export function chapterBoundaryDelta(
  movement: number,
  direction: ReaderDirection,
  currentPage: number,
  pageCount: number,
  threshold = 24,
  doublePage = false,
  doubleCoverSolo = true,
): -1 | 0 | 1 {
  if (!Number.isFinite(movement) || Math.abs(movement) < threshold || pageCount <= 0) return 0;
  const delta = (direction === 'rtl' ? movement > 0 : movement < 0) ? 1 : -1;
  const target = turnTarget(currentPage, delta, pageCount, direction, doublePage, doubleCoverSolo);
  return target < 0 ? -1 : target >= pageCount ? 1 : 0;
}

/** Move one spread in reading order, even when the saved page is its second page. */
export function turnTarget(
  page: number,
  delta: -1 | 1,
  count: number,
  direction: ReaderDirection,
  doublePage: boolean,
  doubleCoverSolo = true,
) {
  const layout = spreadLayout(count, direction, doublePage, doubleCoverSolo);
  const step = direction === 'rtl' ? -delta : delta;
  return layout.firstPage(layout.toGroup(page) + step);
}

export function tapDelta(coordinate: number, extent: number, direction: ReaderDirection) {
  if (!Number.isFinite(coordinate) || extent <= 0 || coordinate < 0 || coordinate > extent) return 0;
  const side = coordinate < extent / 3 ? -1 : coordinate > (extent * 2) / 3 ? 1 : 0;
  return side && direction === 'rtl' ? -side : side;
}

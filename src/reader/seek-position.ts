import type { ReaderDirection } from './chapter-boundary';
import { spreadLayout } from './spread-layout';

/** Resolve native offsets without allowing stale scroll callbacks to undo a seek. */
export function pageAtOffset({ offset, extent, pageCount, direction, doublePage, doubleCoverSolo, target, moving = false }: {
  offset: number; extent: number; pageCount: number; direction: ReaderDirection;
  doublePage: boolean; doubleCoverSolo?: boolean; target?: number; moving?: boolean;
}): number | undefined {
  if (extent <= 0 || pageCount <= 0 || !Number.isFinite(offset)) return undefined;
  const layout = spreadLayout(pageCount, direction, doublePage, doubleCoverSolo);
  if (target !== undefined) {
    const targetGroup = layout.toGroup(target);
    // During an animation rounding to the destination group is not arrival.
    if (moving ? Math.abs(offset - targetGroup * extent) > 1 : Math.round(offset / extent) !== targetGroup) return undefined;
    return target; // Keep the requested page within a two-page spread.
  }
  const group = Math.min(layout.groupCount - 1, Math.max(0, Math.round(offset / extent)));
  return layout.firstPage(group);
}

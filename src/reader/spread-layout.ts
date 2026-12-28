import type { ReaderDirection } from './chapter-boundary';

/** Pair pages in reading order first. Only the physical list and its slots depend on RTL. */
export function spreadLayout(count: number, direction: ReaderDirection, doublePage: boolean, doubleCoverSolo = true) {
  const step = doublePage ? 2 : 1;
  const offset = doublePage && doubleCoverSolo ? 1 : 0;
  const groupCount = count ? Math.ceil((count + offset) / step) : 0;
  const rtl = direction === 'rtl';
  const physical = (group: number) => rtl ? groupCount - 1 - group : group;
  const toGroup = (page: number) => physical(Math.floor((page + offset) / step));

  // A turn past either edge uses the same sentinels as a single-page reader.
  const firstPage = (group: number) => {
    const logical = physical(group);
    if (logical < 0) return -1;
    if (logical >= groupCount) return count;
    return Math.max(0, logical * step - offset);
  };

  const pages = (group: number, order: 'natural' | 'reverse' = 'natural') => {
    const first = firstPage(group);
    const next = first + 1;
    if (next >= count || toGroup(next) !== group) return [first];
    return rtl !== (order === 'reverse') ? [next, first] : [first, next];
  };

  return { groupCount, toGroup, firstPage, pages };
}

import { spreadLayout } from './spread-layout';

const samples = [
  { count: 1, solo: [[0]], paired: [[0]] },
  { count: 2, solo: [[0], [1]], paired: [[0, 1]] },
  { count: 3, solo: [[0], [1, 2]], paired: [[0, 1], [2]] },
  { count: 10, solo: [[0], [1, 2], [3, 4], [5, 6], [7, 8], [9]], paired: [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9]] },
  { count: 11, solo: [[0], [1, 2], [3, 4], [5, 6], [7, 8], [9, 10]], paired: [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10]] },
];

describe.each(['ltr', 'rtl'] as const)('%s spreads', direction => {
  it.each(samples)('maps all $count pages in both layouts and slot orders', ({ count, solo, paired }) => {
    for (const cover of [undefined, true, false]) {
      const layout = spreadLayout(count, direction, true, cover);
      const logical = cover === false ? paired : solo;
      const groups = direction === 'rtl' ? [...logical].reverse() : logical;
      expect(layout.groupCount).toBe(groups.length);
      groups.forEach((pages, group) => {
        const visual = direction === 'rtl' ? [...pages].reverse() : pages;
        expect(layout.pages(group)).toEqual(visual);
        expect(layout.pages(group, 'reverse')).toEqual([...visual].reverse());
        expect(layout.firstPage(group)).toBe(pages[0]);
        for (const page of pages) expect(layout.toGroup(page)).toBe(group);
      });
    }
  });
});

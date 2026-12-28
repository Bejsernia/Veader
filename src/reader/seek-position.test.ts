import { pageAtOffset } from './seek-position';

const base = { extent: 400, pageCount: 100, direction: 'ltr' as const, doublePage: false };
it('ignores old and intermediate events before and after a seek settles', () => {
  const seek = { ...base, target: 70 };
  expect(pageAtOffset({ ...seek, offset: 400 })).toBeUndefined();
  expect(pageAtOffset({ ...seek, offset: 27900, moving: true })).toBeUndefined();
  expect(pageAtOffset({ ...seek, offset: 28000, moving: true })).toBe(70);
  expect(pageAtOffset({ ...seek, offset: 400 })).toBeUndefined();
  expect(pageAtOffset({ ...base, offset: 28400 })).toBe(71);
});
it('only accepts the newest destination when seeks overlap', () => {
  expect(pageAtOffset({ ...base, target: 20, offset: 28000 })).toBeUndefined();
  expect(pageAtOffset({ ...base, target: 20, offset: 8000 })).toBe(20);
});
describe.each(['ltr', 'rtl', 'vertical'] as const)('%s offset mapping', direction => {
  it.each([1, 2, 3, 10, 11])('settles and seeks exactly within %i pages', pageCount => {
    for (const doubleCoverSolo of [true, false]) {
      const options = { ...base, direction, pageCount, doublePage: true, doubleCoverSolo };
      const starts = [0];
      for (let page = doubleCoverSolo ? 1 : 2; page < pageCount; page += 2) starts.push(page);
      starts.forEach((first, logical) => {
        const group = direction === 'rtl' ? starts.length - 1 - logical : logical;
        const offset = group * base.extent;
        expect(pageAtOffset({ ...options, offset })).toBe(first);
        for (let target = first; target < (starts[logical + 1] ?? pageCount); target++) {
          expect(pageAtOffset({ ...options, target, offset })).toBe(target);
          expect(pageAtOffset({ ...options, target, offset: offset + base.extent })).toBeUndefined();
        }
      });
    }
  });
});

import { chapterBoundaryDelta, turnTarget, tapDelta } from './chapter-boundary';

describe('chapter boundary gestures', () => {
  it('keeps RTL edge decisions based on finger direction', () => {
    expect(chapterBoundaryDelta(-80, 'rtl', 0, 10)).toBe(-1);
    expect(chapterBoundaryDelta(80, 'rtl', 0, 10)).toBe(0);
    expect(chapterBoundaryDelta(80, 'rtl', 9, 10)).toBe(1);
    expect(chapterBoundaryDelta(-80, 'rtl', 9, 10)).toBe(0);
  });

  it('does not leave the chapter from an inward swipe', () => {
    expect(chapterBoundaryDelta(-80, 'ltr', 0, 10)).toBe(0);
    expect(chapterBoundaryDelta(80, 'ltr', 9, 10)).toBe(0);
    expect(chapterBoundaryDelta(80, 'ltr', 0, 10)).toBe(-1);
    expect(chapterBoundaryDelta(-80, 'ltr', 9, 10)).toBe(1);
  });
});

describe.each(['ltr', 'rtl', 'vertical'] as const)('%s paging', (direction) => {
  it('turns by a complete spread and crosses each end only once', () => {
    for (const count of [1, 2, 3, 10, 11, 198, 199]) {
      for (const double of [false, true]) {
        let page = 0;
        const groups: number[] = [];
        while (page < count && groups.length <= count) {
          groups.push(page);
          const next = turnTarget(page, 1, count, direction, double);
          expect(next).toBeGreaterThan(page);
          page = next;
        }
        expect(groups).toHaveLength(Math.ceil(count / (double ? 2 : 1)));
        const forward = direction === 'rtl' ? 60 : -60;
        expect(chapterBoundaryDelta(forward, direction, groups[groups.length - 1]!, count, 24, double)).toBe(
          1,
        );
        for (let i = 1; i < groups.length; i++) {
          const previous = turnTarget(groups[i]!, -1, count, direction, double);
          expect(turnTarget(previous, 1, count, direction, double)).toBe(groups[i]);
        }
      }
    }
  });
  it('reserves the middle third for the menu', () => {
    expect(tapDelta(50, 300, direction)).toBe(direction === 'rtl' ? 1 : -1);
    expect(tapDelta(250, 300, direction)).toBe(direction === 'rtl' ? -1 : 1);
    expect(tapDelta(150, 300, direction)).toBe(0);
  });
});

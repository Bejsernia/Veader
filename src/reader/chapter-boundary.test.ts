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
        for (const solo of [true, false]) {
          const forward = direction === 'rtl' ? 60 : -60;
          const starts = [0];
          for (let page = double && solo ? 1 : double ? 2 : 1; page < count; page += double ? 2 : 1)
            starts.push(page);
          starts.forEach((start, group) => {
            const end = starts[group + 1] ?? count;
            for (let page = start; page < end; page++) {
              expect(turnTarget(page, 1, count, direction, double, solo)).toBe(end);
              expect(turnTarget(page, -1, count, direction, double, solo)).toBe(starts[group - 1] ?? -1);
              expect(chapterBoundaryDelta(forward, direction, page, count, 24, double, solo)).toBe(end === count ? 1 : 0);
              expect(chapterBoundaryDelta(-forward, direction, page, count, 24, double, solo)).toBe(group === 0 ? -1 : 0);
            }
          });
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

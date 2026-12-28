import { palettes, Palette } from '../palettes';
import { themeFor, darkTokens, lightTokens } from './theme';

describe('theme tokens', () => {
  test('dark mode uses neutral surfaces and has readable contrast tokens', () => {
    expect(darkTokens.colors.background).toBe('#000000');
    expect(darkTokens.colors.text).not.toBe(darkTokens.colors.background);
    expect(darkTokens.spacing).toEqual({ xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 });
    expect(darkTokens.motion.fast).toBe(160);
  });

  test('light mode keeps the same structural scale', () => {
    expect(lightTokens.spacing).toEqual(darkTokens.spacing);
    expect(lightTokens.radius).toEqual(darkTokens.radius);
    expect(lightTokens.colors.background).not.toBe(darkTokens.colors.background);
  });
});

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = hex
    .slice(1)
    .match(/../g)!
    .map((pair) => {
      const v = parseInt(pair, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
it.each([true, false])('keeps all palette combinations readable, dark=%s', (dark) => {
  const pairs = Object.values(palettes);
  expect(new Set(pairs.map(pair => pair.primary)).size).toBe(pairs.length);
  expect(new Set(pairs.map(pair => pair.accent)).size).toBe(pairs.length);
  for (const id of Object.keys(palettes) as Palette[]) {
    const c = themeFor(dark, id).colors;
    for (const [fg, bg] of [
      [c.accentText, c.accentSurface],
      [c.onSelectedContainer, c.selectedContainer],
      [c.primary, c.surface],
      [c.text, c.background],
      [c.mutedText, c.surface],
      [c.onPrimary, c.primary],
      [c.accentText, c.background],
    ] as const) {
      const x = luminance(fg),
        y = luminance(bg);
      expect((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it('keeps short tap feedback separate from navigation transitions', () => {
  const { motion } = lightTokens;
  expect(motion.press).toBeLessThan(motion.cover);
  expect(motion.release).toBeLessThan(motion.reveal);
  expect(motion.normal).toBeLessThan(motion.navigation);
  expect(Math.max(...Object.values(motion))).toBeLessThanOrEqual(240);
});

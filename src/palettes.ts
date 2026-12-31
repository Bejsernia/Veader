export const palettes = {
  ink: { label: '素墨与暖琥珀', primary: 'ink', accent: 'orange' },
  slate: { label: '雾灰与玫瑰粉', primary: 'slate', accent: 'pink' },
  green: { label: '紫色与松石绿', primary: 'violet', accent: 'green' },
  blue: { label: '钴蓝与金黄', primary: 'blue', accent: 'gold' },
  teal: { label: '深青与珊瑚红', primary: 'teal', accent: 'coral' },
  wine: { label: '酒红与青蓝', primary: 'wine', accent: 'cyan' },
} as const;
export type Palette = keyof typeof palettes;
export const defaultPalette: Palette = 'ink';

export function isPalette(value: unknown): value is Palette {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(palettes, value);
}

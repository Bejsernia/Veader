export const palettes = {
  green: { label: '紫色与松石绿', primary: 'violet', accent: 'green' },
  slate: { label: '灰色与琥珀橙', primary: 'slate', accent: 'orange' },
  blue: { label: '钴蓝与金黄', primary: 'blue', accent: 'gold' },
  teal: { label: '深青与珊瑚红', primary: 'teal', accent: 'coral' },
  ink: { label: '墨黑与玫瑰粉', primary: 'ink', accent: 'pink' },
  wine: { label: '酒红与青蓝', primary: 'wine', accent: 'cyan' },
} as const;
export type Palette = keyof typeof palettes;
export const defaultPalette: Palette = 'green';

export function isPalette(value: unknown): value is Palette {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(palettes, value);
}

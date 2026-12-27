// Keep the two original identifiers so existing preferences load directly.
export const palettes = {
  green: { label: '紫色与松石绿', primary: 'violet', accent: 'green' },
  orange: { label: '紫色与琥珀橙', primary: 'violet', accent: 'orange' },
  blue: { label: '蓝色与琥珀橙', primary: 'blue', accent: 'orange' },
  slate: { label: '灰色与琥珀橙', primary: 'slate', accent: 'orange' },
  forest: { label: '森林绿与金色', primary: 'forest', accent: 'gold' },
  rose: { label: '玫瑰红与湖蓝', primary: 'rose', accent: 'aqua' },
} as const;
export type Palette = keyof typeof palettes;
export const defaultPalette: Palette = 'green';

export function isPalette(value: unknown): value is Palette {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(palettes, value);
}

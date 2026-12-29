import { adjustStrip, attachSpines, jacketStrip } from './spines';
import { packRows, spineHeight, thickness, titleLines, volumeLabel, Volume } from './spines';
import type { LibrarySeries } from '../../domain/models';

const volumes = Array.from(
  { length: 1600 },
  (_, i): Volume => ({
    id: i + 1,
    seriesId: Math.floor(i / 20) + 1,
    filename: 'Sample_' + ((i % 20) + 1) + '.pdf',
    title: 'Sample',
    progress: 0,
    pages: i % 500,
  }),
);
const series = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, title: 'Title' }) as LibrarySeries);

test('clamps derived dimensions and falls back on corrupt dimensions', () => {
  expect([undefined, 0, -2, NaN, Infinity, 1, 1.42, 3].map(spineHeight)).toEqual([
    150, 150, 150, 150, 150, 125, 142, 165,
  ]);
  expect([undefined, 0, -1, NaN, 1, 200, 900].map(thickness)).toEqual([21, 21, 21, 21, 12, 21, 40]);
});
test('prefers explicit volume metadata and keeps filenames for ambiguous files', () => {
  const label = (filename: string, title = '') => volumeLabel({ ...volumes[0]!, title, filename });
  expect(label('Sample_09.pdf', '第３巻').number).toBe('3');
  expect(label('Sample_09.pdf').number).toBe('9');
  expect(label('Vol. 02.epub').number).toBe('2');
  expect(label('上册.mobi')).toEqual({ label: '上册', number: undefined });
  expect(label('Book 2024.pdf').number).toBeUndefined();
  expect(label('全1-3卷.pdf').number).toBeUndefined();
  expect(titleLines('夏目友人帳', 4)).toEqual({ vertical: true, text: '夏\n目\n友\n…' });
  expect(titleLines('Sample Book', 4).vertical).toBe(false);
});
test.each([256, 350, 720, 960])(
  'packs every indexed book once at width %i in filtered series order',
  (width) => {
    const rows = packRows(series, volumes, width, 1);
    expect(rows.every((row) => row.books.reduce((sum, b) => sum + b.gap + b.width, 0) <= width)).toBe(true);
    expect(rows.flatMap((r) => r.books.map((b) => b.volume.id))).toEqual(volumes.map((v) => v.id));
    const subset = packRows([series[2]!, series[0]!], volumes, width, 2);
    expect(subset.flatMap((r) => r.books.map((b) => b.volume.id))).toEqual(
      volumes
        .slice(40, 60)
        .concat(volumes.slice(0, 20))
        .map((v) => v.id),
    );
  },
);

test('recognizes wrap and separate strip candidates without accepting a portrait cover', () => {
  expect(jacketStrip(1000, 1500)).toBeUndefined();
  expect(jacketStrip(0, 1000)).toBeUndefined();
  expect(jacketStrip(140, 1500)).toEqual({ left: 0, right: 1 });
  expect(jacketStrip(2400, 1600)).toEqual({ left: 0.47, right: 0.53 });
  const strip = { left: 0.47, right: 0.53 };
  expect(adjustStrip(strip, 'left', 1).left).toBeCloseTo(0.525);
  expect(adjustStrip(strip, 'right', -1).right).toBeCloseTo(0.475);
  expect(adjustStrip(strip, 'right', 1).right).toBe(1);
});
test('only attaches completed spine scans to the exact series and volume', () => {
  const result = attachSpines(
    volumes.slice(0, 2),
    [
      '1-1-1800000000000-old.png',
      '1-1-1900000000000-new.png',
      '2-2-1900000000000-other.png',
      '1-2-1900000000000-a.part',
      'cover.jpg',
    ],
    'file:///spines/',
  );
  expect(result[0]?.spineUri).toBe('file:///spines/1-1-1900000000000-new.png');
  expect(result[1]?.spineUri).toBeUndefined();
});

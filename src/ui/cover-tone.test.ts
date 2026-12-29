import { cachedTone, sampleCover } from './cover-tone';
import { getDocumentReader } from '../platform/nativeContracts';

jest.mock('../platform/nativeContracts', () => ({ getDocumentReader: jest.fn() }));

it('shares pending work by local cover version, retries failures and bounds the cache', async () => {
  const inspectCover = jest.fn(async (uri: string) => ({ color: uri, ratio: 1.4 }));
  jest.mocked(getDocumentReader).mockReturnValue({ inspectCover } as any);
  const old = 'file:///covers/1-v1.jpg';
  const replacement = 'file:///covers/1-v2.jpg';
  const other = 'file:///covers/2-v1.jpg';
  await Promise.all([sampleCover(old), sampleCover(old), sampleCover(other)]);
  expect(inspectCover).toHaveBeenCalledTimes(2);
  expect(cachedTone(old)?.color).toBe(old);
  expect(cachedTone(replacement)).toBeUndefined();
  expect(await sampleCover(replacement)).toMatchObject({ color: replacement });
  expect(await sampleCover(other)).toMatchObject({ color: other });
  expect(inspectCover).toHaveBeenCalledTimes(3);
  inspectCover.mockRejectedValueOnce(new Error('missing'));
  const failed = 'file:///covers/missing.jpg';
  expect(await sampleCover(failed)).toBeNull();
  expect(await sampleCover(failed)).toMatchObject({ color: failed });
  for (let i = 0; i < 128; i++) await sampleCover('file:///covers/test-' + i);
  expect(cachedTone(old)).toBeUndefined();
  inspectCover.mockClear();
  await sampleCover(old);
  expect(inspectCover).toHaveBeenCalledTimes(1);
});

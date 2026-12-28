jest.mock('../content', () => ({
  clearMobiSession: jest.fn(async () => undefined),
  loadEpubComic: jest.fn(async () => ({ title: 'EPUB', author: 'Author', direction: 'rtl', pages: [{ index: 0, imageUri: 'epub://page-0' }] })),
  loadEpubPage: jest.fn(async () => 'file:///cache/epub-page.png'),
  loadMobiComic: jest.fn(async () => ({ title: 'MOBI', author: 'Author', direction: 'ltr', pages: [{ index: 0, imageUri: 'mobi://page-0' }] })),
  loadMobiPage: jest.fn(async () => 'file:///cache/mobi-page.jpg'),
  loadPdfComic: jest.fn(async () => ({ title: 'PDF', author: 'Author', direction: 'ltr', pages: [{ index: 0, imageUri: 'pdf://page-0' }] })),
  loadPdfPage: jest.fn(async () => 'file:///cache/pdf-page.png'),
}));

jest.mock('../epub-native', () => ({
  clearEpubSession: jest.fn(async () => undefined),
}));

const mockOpenSession = jest.fn(async (input: { sessionId: string }) => input.sessionId);
const mockCloseSmbEpub = jest.fn();
const mockCloseSession = jest.fn(async () => undefined);

jest.mock('../platform/nativeContracts', () => ({
  getRemoteSource: () => ({ closeSmbEpub: mockCloseSmbEpub }),
  getDocumentReader: () => ({ openSession: mockOpenSession, closeSession: mockCloseSession }),
}));

import { contentLoader } from './content-loader';
import { loadEpubComic, loadMobiPage } from '../content';
import { smbChapterUri, waitForSmbIdle } from '../data/smb-reading';
import { isCacheLeased } from '../data/cache-leases';

const locator = (format: 'epub' | 'pdf' | 'mobi') => ({
  uri: `file:///books/sample.${format}`,
  format,
  title: 'Sample',
  author: 'Author',
});

describe('content loader boundary', () => {
  beforeEach(() => jest.clearAllMocks());

  const smb = { ...locator('epub'), uri: smbChapterUri('smb://example.test/share', '/book.epub', '10:20') };

  it.each([false, true])('releases SMB exactly once and resumes indexing even if native close fails: %s', async fail => {
    const session = await contentLoader.open(smb, { sessionId: 'reader-smb' });
    const resume = jest.fn();
    const idle = waitForSmbIdle().then(resume);
    await Promise.resolve();
    expect(resume).not.toHaveBeenCalled();
    if (fail) mockCloseSession.mockRejectedValueOnce(new Error('close failed'));
    const closing = session.close();
    expect(session.close()).toBe(closing);
    if (fail) await expect(closing).rejects.toThrow('close failed');
    else await closing;
    expect(mockCloseSmbEpub).toHaveBeenCalledTimes(1);
    expect(mockCloseSmbEpub).toHaveBeenCalledWith(smb.uri);
    expect(isCacheLeased(smb.uri)).toBe(false);
    await idle;
    expect(resume).toHaveBeenCalledTimes(1);
    await expect(waitForSmbIdle()).resolves.toBeUndefined();
  });

  it('releases the SMB lease when parsing fails during open', async () => {
    jest.mocked(loadEpubComic).mockRejectedValueOnce(new Error('bad index'));
    await expect(contentLoader.open(smb, { sessionId: 'reader-failed' })).rejects.toThrow('bad index');
    expect(mockCloseSession).toHaveBeenCalledWith('reader-failed');
    expect(mockCloseSmbEpub).toHaveBeenCalledTimes(1);
    expect(mockCloseSmbEpub).toHaveBeenCalledWith(smb.uri);
    expect(isCacheLeased(smb.uri)).toBe(false);
    await expect(waitForSmbIdle()).resolves.toBeUndefined();
  });

  it('accepts all supported formats and returns normalized metadata', async () => {
    for (const format of ['epub', 'pdf', 'mobi'] as const) {
      expect(contentLoader.canHandle(format)).toBe(true);
      await expect(contentLoader.scan(locator(format))).resolves.toMatchObject({ pageCount: 1 });
    }
  });

  it('releases distant pages while keeping the open source protected', async () => {
    const session = await contentLoader.open(locator('epub'), { sessionId: 'reader-window' });
    const page = await session.getPage(0, { targetWidth: 900 });
    expect(isCacheLeased(page.uri)).toBe(true);
    session.retainWindow?.(20, 6);
    expect(isCacheLeased(page.uri)).toBe(false);
    expect(isCacheLeased(locator('epub').uri)).toBe(true);
    await session.close();
  });

  it('shares a render already in progress when a prefetched page becomes visible', async () => {
    const session = await contentLoader.open(locator('mobi'), { sessionId: 'reader-handoff', targetWidth: 900 });
    await Promise.all([session.prefetch([0], { targetWidth: 900 }), session.getPage(0, { targetWidth: 900 })]);
    expect(loadMobiPage).toHaveBeenCalledTimes(1);
    await session.close();
  });

  it('opens a session, renders pages through the format adapter and closes it', async () => {
    const session = await contentLoader.open(locator('mobi'), { sessionId: 'reader-1', targetWidth: 1440 });
    expect(isCacheLeased(locator('mobi').uri)).toBe(true);

    await expect(session.getPage(0, { targetWidth: 900 })).resolves.toEqual({ index: 0, uri: 'file:///cache/mobi-page.jpg' });
    await session.prefetch([0], { targetWidth: 900 });
    await session.retry(0, { targetWidth: 900 });
    expect(isCacheLeased('file:///cache/mobi-page.jpg')).toBe(true);
    await session.close();
    await session.close();
    expect(isCacheLeased(locator('mobi').uri)).toBe(false);
    expect(isCacheLeased('file:///cache/mobi-page.jpg')).toBe(false);
    await expect(session.getPage(0, { targetWidth: 900 })).rejects.toThrow('已关闭');
    expect(mockCloseSession).toHaveBeenCalledTimes(1);

    expect(mockOpenSession).toHaveBeenCalledWith(expect.objectContaining({ format: 'mobi', sessionId: 'reader-1' }));
    expect(loadMobiPage).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'reader-1', 900);
    expect(mockCloseSession).toHaveBeenCalledWith('reader-1');
  });
});

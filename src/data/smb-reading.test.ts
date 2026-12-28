import { retainSmbChapter, smbChapterUri, waitForSmbIdle } from './smb-reading';

const mockClose = jest.fn();
jest.mock('../platform/nativeContracts', () => ({
  getRemoteSource: () => ({ closeSmbEpub: mockClose }),
}));

it('shares a remote handle until the last reader leaves, then resumes indexing', async () => {
  const uri = smbChapterUri('smb://example.test/share', '漫画/卷 1.pdf', '400:12', 'pdf');
  const first = retainSmbChapter(uri);
  const second = retainSmbChapter(uri);
  const resume = jest.fn();
  const idle = waitForSmbIdle().then(resume);
  first();
  first();
  await Promise.resolve();
  expect(resume).not.toHaveBeenCalled();
  expect(mockClose).not.toHaveBeenCalled();
  second();
  await idle;
  expect(mockClose).toHaveBeenCalledWith(uri);
  expect(resume).toHaveBeenCalledTimes(1);
});

it('separates each file revision and keeps the server path round-trippable', () => {
  const path = '漫画/a+b #1.epub';
  const uri = smbChapterUri('smb://example.test/share', path, '12:100');
  expect(decodeURIComponent(uri.split('&path=')[1]!.split('&version=')[0]!)).toEqual(path);
  expect(uri).not.toEqual(smbChapterUri('smb://example.test/share', path, '12:101'));
});

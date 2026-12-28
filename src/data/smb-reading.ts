import { Platform } from 'react-native';
import { getRemoteSource } from '../platform/nativeContracts';

// This address stays in memory. The native module resolves the saved credentials.
export function smbChapterUri(endpoint: string, path: string, version: string, format = 'epub') {
  const scheme = format === 'epub' ? 'smb-epub' : 'smb-document';
  return scheme + '://archive?endpoint=' + encodeURIComponent(endpoint)
    + '&path=' + encodeURIComponent(path) + '&version=' + encodeURIComponent(version);
}

export function supportsSmbReading(format = 'epub') {
  const native = getRemoteSource();
  if (Platform.OS !== 'android') return false;
  if (format === 'epub') return !!native?.readSmbEpub && !!native.extractSmbPages;
  return !!native?.indexSmbDocument && (format === 'mobi' || Number(Platform.Version) >= 26);
}

export function isSmbEpub(uri: string) {
  return uri.startsWith('smb-epub://');
}

const sessions = new Map<string, number>();
const waiting = new Set<() => void>();

// Finish the current metadata request, then leave the connection free for reading.
export async function waitForSmbIdle() {
  if (sessions.size) await new Promise<void>(resolve => waiting.add(resolve));
}

export function retainSmbChapter(uri: string) {
  if (!isSmbEpub(uri) && !uri.startsWith('smb-document://')) return () => undefined;
  sessions.set(uri, (sessions.get(uri) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const remaining = (sessions.get(uri) ?? 1) - 1;
    if (remaining > 0) sessions.set(uri, remaining);
    else {
      sessions.delete(uri);
      getRemoteSource()?.closeSmbEpub?.(uri);
      if (!sessions.size) {
        for (const resume of waiting) resume();
        waiting.clear();
      }
    }
  };
}

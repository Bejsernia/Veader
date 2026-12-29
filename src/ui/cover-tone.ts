import React from 'react';
import { getDocumentReader } from '../platform/nativeContracts';

export type Tone = { ratio: number; color: string; accent?: number };
const samples = new Map<string, Promise<Tone | null>>();
const ready = new Map<string, Tone>();

export function cachedTone(uri?: string | null) {
  return uri ? ready.get('v1:' + uri) : undefined;
}
export function sampleCover(uri: string) {
  const key = 'v1:' + uri;
  let pending = samples.get(key);
  if (!pending) {
    pending =
      getDocumentReader()
        ?.inspectCover?.(uri)
        .catch(() => null) ?? Promise.resolve(null);
    if (samples.size >= 128) {
      const oldest = samples.keys().next().value!;
      samples.delete(oldest);
      ready.delete(oldest);
    }
    samples.set(key, pending);
    pending.then((tone) => {
      if (samples.get(key) !== pending) return;
      if (tone) ready.set(key, tone);
      else samples.delete(key);
    });
  }
  return pending;
}

export function useCoverTone(uri?: string | null) {
  const [sample, set] = React.useState<{ uri: string; tone: Tone }>();
  React.useEffect(() => {
    if (!uri?.startsWith('file://')) return;
    let active = true;
    sampleCover(uri).then((tone) => {
      if (active && tone) set({ uri, tone });
    });
    return () => {
      active = false;
    };
  }, [uri]);
  return sample && sample.uri === uri ? sample.tone : undefined;
}

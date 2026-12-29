import React from 'react';
import { getDocumentReader } from '../platform/nativeContracts';

type Tone = { ratio: number; color: string };
const samples = new Map<string, Promise<Tone | null>>();
export function sampleCover(uri: string) {
  const key = 'v1:' + uri;
  let pending = samples.get(key);
  if (!pending) {
    pending = getDocumentReader()?.inspectCover?.(uri).catch(() => null) ?? Promise.resolve(null);
    if (samples.size >= 128) samples.delete(samples.keys().next().value!);
    samples.set(key, pending);
    pending.then(tone => { if (!tone && samples.get(key) === pending) samples.delete(key); });
  }
  return pending;
}

export function useCoverTone(uri?: string | null) {
  const [sample,set] = React.useState<{uri:string; tone:Tone}>();
  React.useEffect(() => {
    if (!uri?.startsWith('file://')) return;
    let active = true;
    sampleCover(uri).then(tone => { if (active && tone) set({uri,tone}); });
    return () => { active = false; };
  }, [uri]);
  return sample && sample.uri === uri ? sample.tone : undefined;
}

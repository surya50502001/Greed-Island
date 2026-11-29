import { useEffect, useState } from 'react';

export const VERCEL_SAFE_CHARACTER_MODEL_URL = '/models/anime_hero.glb';
export const SECONDARY_CHARACTER_MODEL_URL = '/models/adventurer_human.glb';

const GUARANTEED_TRACKED_MODELS = new Set<string>([
  '/models/anime_hero.glb',
  '/models/adventurer_human.glb',
  '/models/adventurer.glb',
  '/models/human.glb',
]);

const resolvedUrlCache = new Map<string, Promise<string>>();

async function probeGlbAvailable(url: string): Promise<boolean> {
  try {
    let res = await fetch(url, { method: 'HEAD' });
    if (res.status === 405) {
      res = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-15' },
      });
    }
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    // Vercel SPA rewrites serve index.html with 200 OK for missing public files
    if (contentType.includes('text/html')) return false;
    const lenHeader = res.headers.get('content-length');
    if (lenHeader !== null) {
      const len = Number(lenHeader);
      if (Number.isFinite(len) && len <= 1024) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a character .glb URL, probing gitignored local-only assets (e.g. hunter.glb)
 * and falling back automatically to tracked production assets on Vercel deployments.
 */
export function resolveCharacterModelUrl(preferredUrl: string): Promise<string> {
  if (GUARANTEED_TRACKED_MODELS.has(preferredUrl)) {
    return Promise.resolve(preferredUrl);
  }
  const existing = resolvedUrlCache.get(preferredUrl);
  if (existing) return existing;

  const promise = (async () => {
    if (await probeGlbAvailable(preferredUrl)) {
      return preferredUrl;
    }
    if (await probeGlbAvailable(VERCEL_SAFE_CHARACTER_MODEL_URL)) {
      return VERCEL_SAFE_CHARACTER_MODEL_URL;
    }
    return SECONDARY_CHARACTER_MODEL_URL;
  })();

  resolvedUrlCache.set(preferredUrl, promise);
  return promise;
}

export function useResolvedCharacterModelUrl(preferredUrl: string): string | null {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() =>
    GUARANTEED_TRACKED_MODELS.has(preferredUrl) ? preferredUrl : null
  );

  useEffect(() => {
    if (GUARANTEED_TRACKED_MODELS.has(preferredUrl)) {
      setResolvedUrl(preferredUrl);
      return;
    }
    let mounted = true;
    void resolveCharacterModelUrl(preferredUrl).then((url) => {
      if (mounted) {
        setResolvedUrl(url);
      }
    });
    return () => {
      mounted = false;
    };
  }, [preferredUrl]);

  return resolvedUrl;
}

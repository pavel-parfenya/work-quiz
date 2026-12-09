'use client';

import { useEffect, useState } from 'react';

export type ImageVariantSize = 'small' | 'large';

export type ImageSourceResolver = (url: string) => string | undefined;

interface PreparedImages {
  readonly key: string;
  readonly sources: ReadonlyMap<string, string | undefined>;
}

function imageVariant(url: string, size: ImageVariantSize): string {
  return url.startsWith('/api/game/media/') ? `${url}?size=${size}` : url;
}

export function useRoundImages(
  roundKey: string,
  images: readonly string[] | undefined,
  size: ImageVariantSize,
): ImageSourceResolver {
  const [prepared, setPrepared] = useState<PreparedImages | null>(null);

  useEffect(() => {
    if (!images?.length) return;
    const controller = new AbortController();
    const sources = new Map<string, string | undefined>(images.map(url => [url, undefined]));
    const objectUrls: string[] = [];
    let active = true;

    setPrepared({ key: roundKey, sources: new Map(sources) });
    const timeout = setTimeout(() => controller.abort(), 8_000);

    async function prepare(url: string): Promise<void> {
      const variant = imageVariant(url, size);
      let source: string;
      try {
        const response = await fetch(variant, { signal: controller.signal });
        if (!response.ok) throw new Error('Image unavailable');
        const bytes = await response.blob();
        if (!active) return;
        source = URL.createObjectURL(bytes);
        objectUrls.push(source);
        const image = new Image();
        image.src = source;
        await image.decode();
      } catch {
        source = variant;
      }
      if (active) {
        sources.set(url, source);
        setPrepared({ key: roundKey, sources: new Map(sources) });
      }
    }

    void Promise.all(images.map(prepare)).finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      for (const url of objectUrls) URL.revokeObjectURL(url);
    };
    // Keep prepared object URLs stable across question and reveal phases of the same round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, size]);

  return (url: string): string | undefined => {
    if (prepared?.key === roundKey && prepared.sources.has(url)) {
      return prepared.sources.get(url);
    }
    return imageVariant(url, size);
  };
}

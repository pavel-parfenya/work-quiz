'use client';

import { useEffect, useState } from 'react';

interface ObjectUrlEntry {
  readonly file: Blob;
  readonly url: string;
}

export function useObjectUrl(file: Blob | null | undefined): string | undefined {
  const [entry, setEntry] = useState<ObjectUrlEntry | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setEntry({ file, url });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return entry && entry.file === file ? entry.url : undefined;
}

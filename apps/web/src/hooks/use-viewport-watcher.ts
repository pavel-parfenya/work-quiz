'use client';

import { watchViewport } from '@work-quiz/shared';
import { useEffect } from 'react';

export function useViewportWatcher(bodyClassName: string, watch = true): void {
  useEffect(() => {
    document.body.className = bodyClassName;
    if (!watch) return;
    return watchViewport(window);
  }, [bodyClassName, watch]);
}

'use client';

import { useEffect, useEffectEvent, useLayoutEffect, type RefObject } from 'react';

const MEDIA_EVENTS = ['load', 'error', 'loadedmetadata', 'change'] as const;

export function useFit(
  ref: RefObject<HTMLElement | null>,
  version: string,
  fit: () => void,
): void {
  const measure = useEffectEvent(fit);

  useLayoutEffect(() => {
    measure();
  }, [version]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let frame = 0;

    function schedule(): void {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure());
    }

    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    window.addEventListener('quiz:viewport', schedule);
    for (const event of MEDIA_EVENTS) element.addEventListener(event, schedule, true);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('quiz:viewport', schedule);
      for (const event of MEDIA_EVENTS) element.removeEventListener(event, schedule, true);
    };
  }, [ref]);
}

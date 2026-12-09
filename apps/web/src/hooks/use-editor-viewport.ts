'use client';

import { mobileQuestionForm } from '@work-quiz/shared';
import { useSyncExternalStore } from 'react';

function subscribeViewport(listener: () => void): () => void {
  const media = window.matchMedia(mobileQuestionForm);
  media.addEventListener('change', listener);
  return () => {
    media.removeEventListener('change', listener);
  };
}

function getMobileSnapshot(): boolean {
  return window.matchMedia(mobileQuestionForm).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

export function useEditorViewport(): boolean {
  return useSyncExternalStore(subscribeViewport, getMobileSnapshot, getServerSnapshot);
}

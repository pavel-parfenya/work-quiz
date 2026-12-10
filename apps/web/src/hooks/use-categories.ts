'use client';

import { defaultQuestionCategory, type CategoriesResponse } from '@work-quiz/shared';
import { useCallback, useEffect, useState } from 'react';
import { parseJsonResponse } from '@/lib/api-client';

export interface CategoriesState {
  readonly categories: readonly string[];
  readonly refresh: () => void;
}

export function useCategories(): CategoriesState {
  const [categories, setCategories] = useState<string[]>([defaultQuestionCategory]);
  const [reloadCount, setReloadCount] = useState(0);

  const refresh = useCallback(() => {
    setReloadCount(count => count + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/question-categories', { signal: controller.signal })
      .then(async response =>
        response.ok ? (await parseJsonResponse<CategoriesResponse>(response)).categories : null,
      )
      .then(items => {
        if (!controller.signal.aborted && items && items.length > 0) {
          setCategories(items);
        }
      })
      .catch(() => {
        // Keep fallback default category if categories fail to load.
      });
    return () => controller.abort();
  }, [reloadCount]);

  return { categories, refresh };
}

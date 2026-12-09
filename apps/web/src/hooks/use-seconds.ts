'use client';

import { useEffect, useState } from 'react';
import { gameTime, type GameSnapshot } from '@/lib/game-clock';

export function useSeconds(snapshot: GameSnapshot): number {
  const [, tick] = useState(0);
  const { deadline, pausedAt } = snapshot.state;

  useEffect(() => {
    if (pausedAt != null || deadline == null) return;
    const targetDeadline = deadline;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function schedule(): void {
      const remaining = targetDeadline - gameTime(snapshot);
      if (remaining <= 0) return;
      timer = setTimeout(() => {
        tick(previous => previous + 1);
        schedule();
      }, remaining % 1000 || 1000);
    }

    schedule();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [deadline, pausedAt, snapshot]);

  if (deadline == null) return 0;
  return Math.max(0, Math.ceil((deadline - gameTime(snapshot)) / 1000));
}

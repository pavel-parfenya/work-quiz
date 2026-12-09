'use client';

import { leaderboardTimeMs } from '@work-quiz/shared';
import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useSeconds } from '@/hooks/use-seconds';
import { gameTime, type GameSnapshot } from '@/lib/game-clock';

export interface RaceCountdownProps {
  snapshot: GameSnapshot;
  reduceMotion: boolean;
}

export function RaceCountdown({ snapshot, reduceMotion }: RaceCountdownProps) {
  const seconds = useSeconds(snapshot);
  const { deadline, pausedAt } = snapshot.state;
  const bar = useRef<HTMLSpanElement | null>(null);
  const getRemaining = useEffectEvent(() => (deadline ?? 0) - gameTime(snapshot));

  useLayoutEffect(() => {
    if (reduceMotion || !bar.current || deadline == null) return;
    const fill = bar.current.animate(
      { transform: ['scaleX(1)', 'scaleX(0)'] },
      { duration: leaderboardTimeMs, fill: 'both' },
    );
    fill.currentTime = Math.min(leaderboardTimeMs, Math.max(0, leaderboardTimeMs - getRemaining()));
    if (pausedAt != null) fill.pause();
    return () => fill.cancel();
  }, [deadline, pausedAt, reduceMotion]);

  return (
    <div className="race-countdown">
      <span>
        Следующий вопрос через <b>{seconds} с</b>
      </span>
      <div className="race-countdown-track" aria-hidden="true">
        <span
          ref={bar}
          style={
            reduceMotion
              ? { transform: `scaleX(${Math.min(1, (seconds * 1000) / leaderboardTimeMs)})` }
              : undefined
          }
        />
      </div>
    </div>
  );
}

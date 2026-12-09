'use client';

import {
  centsPerPoint,
  finalRouletteTimeMs,
  rouletteColor,
  rouletteColors,
  roulettePocketCount,
  rouletteTimeMs,
  type RouletteColor,
  type RouletteView,
} from '@work-quiz/shared';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { formatScore } from '@/lib/format-score';
import { gameTime, type GameSnapshot } from '@/lib/game-clock';
import type { SoundCueName } from '@/lib/quiz-audio';

const SPIN_TIME_MS = rouletteTimeMs - 1_000;
const SECTOR_COLORS = ['#ffd582', '#d8c6fe', '#a6e5d6', '#ffb8cb', '#c4e3ff', '#fff2d6'] as const;
const POCKET_COLORS: Record<RouletteColor, string> = {
  red: '#bd3451',
  black: '#231b33',
  zero: '#167450',
};
const POCKETS = Array.from({ length: roulettePocketCount }, (_, index) => String(index));

interface RouletteWheelStyle extends CSSProperties {
  '--wheel-sectors': string;
  '--wheel-stop': string;
  '--wheel-duration': string;
}

interface RouletteSectorStyle extends CSSProperties {
  '--sector-angle': string;
}

export interface EventRouletteProps {
  snapshot: GameSnapshot;
  roulette: RouletteView;
  playSound?: (name: SoundCueName) => void;
}

export function EventRoulette({ snapshot, roulette, playSound }: EventRouletteProps) {
  const { state } = snapshot;
  const paused = state.pausedAt != null;
  const isFinal = state.phase === 'final-spin';
  const { title, description, candidates = POCKETS, winner, bet } = roulette;
  const duration = isFinal ? finalRouletteTimeMs : rouletteTimeMs;
  const winningColor = isFinal ? rouletteColor(winner) : null;
  const deadline = state.deadline ?? state.serverTime;
  const openedAt = deadline - duration;
  const settlesAt = openedAt + SPIN_TIME_MS;
  const [settled, setSettled] = useState(() => gameTime(snapshot) >= settlesAt);
  const wheel = useRef<HTMLDivElement | null>(null);
  const wasSettled = useRef(settled);
  const getElapsed = useEffectEvent(() => Math.max(0, gameTime(snapshot) - openedAt));
  const playStop = useEffectEvent(() => playSound?.('stop'));

  useEffect(() => {
    const remaining = settlesAt - gameTime(snapshot);
    setSettled(remaining <= 0);
    if (paused || remaining <= 0) return;
    const timer = setTimeout(() => setSettled(true), remaining);
    return () => clearTimeout(timer);
  }, [paused, settlesAt, snapshot]);

  useLayoutEffect(() => {
    const animation = wheel.current?.getAnimations()[0];
    if (animation) animation.currentTime = Math.min(SPIN_TIME_MS, getElapsed());
  }, [openedAt, paused, settled]);

  useEffect(() => {
    if (settled && !wasSettled.current) playStop();
    wasSettled.current = settled;
  }, [settled]);

  useEffect(() => {
    if (
      !playSound ||
      paused ||
      settled ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;

    function tick(): void {
      const progress = getElapsed() / SPIN_TIME_MS;
      if (progress >= 1) return;
      playSound?.('spin');
      timer = setTimeout(tick, 45 + 155 * progress ** 2);
    }

    tick();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [openedAt, paused, settled, playSound]);

  const sector = 360 / candidates.length;
  const divider = Math.min(0.7, sector / 10);
  const stops = candidates.map((_, index) => {
    const start = index * sector;
    const end = (index + 1) * sector;
    const color = isFinal
      ? POCKET_COLORS[rouletteColor(index)]
      : SECTOR_COLORS[index % SECTOR_COLORS.length];
    return `${color} ${start}deg ${end - divider}deg, #442960 ${end - divider}deg ${end}deg`;
  });

  const wheelStyle: RouletteWheelStyle = {
    '--wheel-sectors': `conic-gradient(from ${-sector / 2}deg, ${stops.join(', ')})`,
    '--wheel-stop': `${5 * 360 - winner * sector}deg`,
    '--wheel-duration': `${SPIN_TIME_MS}ms`,
  };

  return (
    <section className="game-event roulette" aria-labelledby="roulette-title">
      <header>
        <h1 id="roulette-title">{title}</h1>
        <p className="game-event-effect">{description}</p>
      </header>
      <div className="roulette-stage" aria-hidden="true">
        <div className="roulette-wheel" data-dense={candidates.length > 24}>
          <div
            className="roulette-rotor"
            ref={wheel}
            data-final={isFinal}
            data-settled={settled}
            data-paused={paused}
            style={wheelStyle}
          >
            {candidates.map((name, index) => {
              const sectorStyle: RouletteSectorStyle = {
                '--sector-angle': `${index * sector - 90}deg`,
              };
              return (
                <span
                  className="roulette-sector"
                  key={name}
                  data-winner={index === winner}
                  style={sectorStyle}
                >
                  <span>{name}</span>
                </span>
              );
            })}
          </div>
          <span className="roulette-hub">✦</span>
          <span className="roulette-pointer" />
        </div>
      </div>
      <p className="roulette-status" aria-live="polite" aria-atomic="true">
        {settled ? (
          <strong>{winningColor ? rouletteColors[winningColor] : candidates[winner]}</strong>
        ) : (
          'Рулетка крутится…'
        )}
        {settled && bet && (
          <>
            {' '}
            · {bet.color === winningColor ? '+' : '−'}
            {formatScore(bet.cents / centsPerPoint)}
          </>
        )}
      </p>
    </section>
  );
}

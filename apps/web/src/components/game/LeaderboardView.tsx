'use client';

import { VisuallyHidden } from '@radix-ui/themes';
import {
  leaderboardTimeMs,
  rouletteColors,
  type LeaderboardView as LeaderboardData,
} from '@work-quiz/shared';
import {
  memo,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PlayerAvatar } from '@/components/common/PlayerAvatar';
import { formatScore } from '@/lib/format-score';
import { gameTime, type GameSnapshot } from '@/lib/game-clock';
import { RaceCountdown } from './RaceCountdown';

const COUNT_DELAY_MS = 350;
const MOVE_DELAY_MS = 1350;
const MOVE_DURATION_MS = 780;
const ANIMATION_DURATION_MS = MOVE_DELAY_MS + MOVE_DURATION_MS;
const SCORE_INTERVAL_MS = 100;
const RaceAvatar = memo(PlayerAvatar);

export interface LeaderboardViewProps {
  snapshot: GameSnapshot;
  leaderboard: LeaderboardData;
  children?: ReactNode;
}

export function LeaderboardView({ snapshot, leaderboard, children }: LeaderboardViewProps) {
  const { state } = snapshot;
  const { roundIndex, total } = leaderboard;
  const openedAt =
    leaderboard.openedAt !== undefined
      ? leaderboard.openedAt
      : state.deadline != null
        ? state.deadline - leaderboardTimeMs
        : null;
  const finished = state.phase === 'finished';
  const paused = state.pausedAt != null;
  const [entries] = useState(() => leaderboard.entries);

  function elapsedSinceOpen(): number {
    return openedAt === null ? ANIMATION_DURATION_MS : Math.max(0, gameTime(snapshot) - openedAt);
  }

  const getElapsed = useEffectEvent(elapsedSinceOpen);
  const [elapsed, setElapsed] = useState(elapsedSinceOpen);
  const [reduceMotion, setReduceMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const list = useRef<HTMLOListElement | null>(null);
  const countProgress = reduceMotion
    ? 1
    : Math.min(1, Math.max(0, elapsed - COUNT_DELAY_MS) / (MOVE_DELAY_MS - COUNT_DELAY_MS));
  const moved = reduceMotion || elapsed >= MOVE_DELAY_MS;
  const leadingScore = Math.max(
    1,
    ...entries.map(entry => Math.max(entry.score, entry.previousScore)),
  );
  const ownEntry = entries.find(entry => entry.name === state.player?.name);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = (): void => setReduceMotion(preference.matches);
    preference.addEventListener('change', change);
    return () => preference.removeEventListener('change', change);
  }, []);

  useLayoutEffect(() => {
    if (reduceMotion) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function tick(): void {
      const current = getElapsed();
      setElapsed(Math.min(current, MOVE_DELAY_MS));
      if (!paused && current < MOVE_DELAY_MS) {
        const delay = current < COUNT_DELAY_MS ? COUNT_DELAY_MS - current : SCORE_INTERVAL_MS;
        timer = setTimeout(tick, Math.min(delay, MOVE_DELAY_MS - current));
      }
    }

    tick();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [openedAt, paused, reduceMotion]);

  useLayoutEffect(() => {
    const currentElapsed = getElapsed();
    const listElement = list.current;
    if (reduceMotion || currentElapsed >= ANIMATION_DURATION_MS || !listElement) return;
    const rows = Array.from(listElement.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement,
    );
    const slots = rows.map(row => row.getBoundingClientRect());
    const animations: Animation[] = [];

    function start(
      element: Element | null,
      transforms: string[],
      options: KeyframeAnimationOptions,
    ): void {
      if (!element) return;
      const animation = element.animate({ transform: transforms }, { ...options, fill: 'backwards' });
      animation.currentTime = currentElapsed;
      if (paused) animation.pause();
      animations.push(animation);
    }

    rows.forEach((row, index) => {
      const entry = entries[index];
      if (!entry) return;
      const { previousIndex, previousScore, score } = entry;
      if (previousIndex !== index) {
        const before = slots[previousIndex];
        const after = slots[index];
        if (before && after) {
          start(
            row,
            [
              `translate(${before.left - after.left}px, ${before.top - after.top}px)`,
              'translate(0, 0)',
            ],
            {
              delay: MOVE_DELAY_MS,
              duration: MOVE_DURATION_MS,
              easing: 'cubic-bezier(.22, 1, .36, 1)',
            },
          );
        }
      }
      if (currentElapsed < MOVE_DELAY_MS && previousScore !== score) {
        start(
          row.querySelector('.race-track > span'),
          [`scaleX(${previousScore / leadingScore})`, `scaleX(${score / leadingScore})`],
          {
            delay: COUNT_DELAY_MS,
            duration: MOVE_DELAY_MS - COUNT_DELAY_MS,
            easing: 'cubic-bezier(.333, 1, .667, 1)',
          },
        );
      }
    });

    return () => {
      for (const animation of animations) animation.cancel();
    };
  }, [entries, leadingScore, openedAt, paused, reduceMotion]);

  return (
    <section className="gift-race" aria-labelledby="race-title">
      <img className="race-scene" src="/gift-race.jpg" alt="" />
      <header className="race-heading">
        <h1 id="race-title">{finished ? 'Итоги квиза' : 'Гонка за подарками'}</h1>
        {!finished && (
          <p>
            После вопроса {roundIndex} из {total}
          </p>
        )}
        {finished && leaderboard.rouletteColor && (
          <p>Результат рулетки · {rouletteColors[leaderboard.rouletteColor]}</p>
        )}
      </header>
      <ol
        className="race-standings"
        role="list"
        aria-label="Места и счёт игроков"
        tabIndex={0}
        ref={list}
      >
        {entries.map(entry => {
          const place = moved ? entry.place : entry.previousPlace;
          const earned = entry.score - entry.previousScore;
          const score = entry.previousScore + earned * (1 - (1 - countProgress) ** 3);
          return (
            <li
              className="race-row"
              key={entry.name}
              data-place={place}
              aria-current={entry === ownEntry ? 'true' : undefined}
            >
              <span className="race-track" aria-hidden="true">
                <span style={{ transform: `scaleX(${entry.score / leadingScore})` }} />
              </span>
              <span className="race-place">
                {place}
                <VisuallyHidden>-е место</VisuallyHidden>
              </span>
              <RaceAvatar name={entry.name} photo={entry.photo} mascot={entry.mascot} />
              <strong className="race-name" title={entry.name}>
                {entry.name}
              </strong>
              <div className="race-points">
                <strong>{formatScore(score)}</strong>
                {earned !== 0 && (reduceMotion || elapsed >= COUNT_DELAY_MS) && (
                  <span className="race-earned" data-loss={earned < 0}>
                    {earned < 0 ? '−' : '+'}
                    {formatScore(Math.abs(earned))}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <footer className="race-footer">
        {ownEntry && (
          <span className="race-own-place">
            Твоё место <b>{moved ? ownEntry.place : ownEntry.previousPlace}</b>
          </span>
        )}
        {!finished && <RaceCountdown snapshot={snapshot} reduceMotion={reduceMotion} />}
        {children}
      </footer>
    </section>
  );
}

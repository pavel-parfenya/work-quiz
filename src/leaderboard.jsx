import { VisuallyHidden } from '@radix-ui/themes';
import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { leaderboardTimeMs, rouletteColors } from '../public/formats.js';
import { gameTime, useSeconds } from './game-state.js';
import { PlayerAvatar } from './ui.jsx';
import '../public/leaderboard.css';

const countDelay = 350;
const moveDelay = 1350;
const moveDuration = 780;
const animationDuration = moveDelay + moveDuration;
const scoreInterval = 100;
const RaceAvatar = memo(PlayerAvatar);

function RaceCountdown({ snapshot, reduceMotion }) {
  const seconds = useSeconds(snapshot);
  const { deadline, pausedAt } = snapshot.state;
  const bar = useRef(null);
  const getRemaining = useEffectEvent(() => deadline - gameTime(snapshot));

  useLayoutEffect(() => {
    if (reduceMotion) return;
    const fill = bar.current.animate({ transform: ['scaleX(1)', 'scaleX(0)'] }, { duration: leaderboardTimeMs, fill: 'both' });
    fill.currentTime = Math.min(leaderboardTimeMs, Math.max(0, leaderboardTimeMs - getRemaining()));
    if (pausedAt != null) fill.pause();
    return () => fill.cancel();
  }, [deadline, pausedAt, reduceMotion]);

  return (
    <div className="race-countdown">
      <span>Следующий вопрос через <b>{seconds} с</b></span>
      <div className="race-countdown-track" aria-hidden="true">
        <span ref={bar} style={reduceMotion ? { transform: `scaleX(${Math.min(1, seconds * 1000 / leaderboardTimeMs)})` } : undefined} />
      </div>
    </div>
  );
}

export function Leaderboard({ snapshot, leaderboard, formatScore, children }) {
  const { state } = snapshot;
  const { roundIndex, total, openedAt = state.deadline - leaderboardTimeMs } = leaderboard;
  const finished = state.phase === 'finished';
  const paused = state.pausedAt != null;
  const [entries] = useState(() => leaderboard.entries);
  const elapsedSinceOpen = () => openedAt === null ? animationDuration : Math.max(0, gameTime(snapshot) - openedAt);
  const getElapsed = useEffectEvent(elapsedSinceOpen);
  const [elapsed, setElapsed] = useState(elapsedSinceOpen);
  const [reduceMotion, setReduceMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const list = useRef(null);
  const countProgress = reduceMotion ? 1 : Math.min(1, Math.max(0, elapsed - countDelay) / (moveDelay - countDelay));
  const moved = reduceMotion || elapsed >= moveDelay;
  const leadingScore = Math.max(1, ...entries.map(entry => Math.max(entry.score, entry.previousScore)));
  const ownEntry = entries.find(entry => entry.name === state.player?.name);

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduceMotion(preference.matches);
    preference.addEventListener('change', change);
    return () => preference.removeEventListener('change', change);
  }, []);

  useLayoutEffect(() => {
    if (reduceMotion) return;
    let timer;
    function tick() {
      const current = getElapsed();
      setElapsed(Math.min(current, moveDelay));
      if (!paused && current < moveDelay) {
        const delay = current < countDelay ? countDelay - current : scoreInterval;
        timer = setTimeout(tick, Math.min(delay, moveDelay - current));
      }
    }
    tick();
    return () => clearTimeout(timer);
  }, [openedAt, paused, reduceMotion]);

  useLayoutEffect(() => {
    const elapsed = getElapsed();
    if (reduceMotion || elapsed >= animationDuration) return;
    const rows = [...list.current.children];
    const slots = rows.map(row => row.getBoundingClientRect());
    const animations = [];
    function start(element, transforms, options) {
      const animation = element.animate({ transform: transforms }, { ...options, fill: 'backwards' });
      animation.currentTime = elapsed;
      if (paused) animation.pause();
      animations.push(animation);
    }

    // The final DOM order stays readable while each card moves from its old slot.
    rows.forEach((row, index) => {
      const { previousIndex, previousScore, score } = entries[index];
      if (previousIndex !== index) {
        const before = slots[previousIndex];
        const after = slots[index];
        start(row, [
          `translate(${before.left - after.left}px, ${before.top - after.top}px)`,
          'translate(0, 0)',
        ], { delay: moveDelay, duration: moveDuration, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      }
      if (elapsed < moveDelay && previousScore !== score) {
        start(row.querySelector('.race-track > span'), [
          `scaleX(${previousScore / leadingScore})`, `scaleX(${score / leadingScore})`,
        ], { delay: countDelay, duration: moveDelay - countDelay, easing: 'cubic-bezier(.333, 1, .667, 1)' });
      }
    });
    return () => animations.forEach(move => move.cancel());
  }, [entries, leadingScore, openedAt, paused, reduceMotion]);

  return (
    <section className="gift-race" aria-labelledby="race-title">
      <img className="race-scene" src="/gift-race.jpg" alt="" />
      <header className="race-heading">
        <h1 id="race-title">{finished ? 'Итоги квиза' : 'Гонка за подарками'}</h1>
        {!finished && <p>После вопроса {roundIndex} из {total}</p>}
        {finished && leaderboard.rouletteColor && <p>Результат рулетки · {rouletteColors[leaderboard.rouletteColor]}</p>}
      </header>
      <ol className="race-standings" role="list" aria-label="Места и счёт игроков" tabIndex={0} ref={list}>
        {entries.map(entry => {
          const place = moved ? entry.place : entry.previousPlace;
          const earned = entry.score - entry.previousScore;
          const score = entry.previousScore + earned * (1 - (1 - countProgress) ** 3);
          return (
            <li className="race-row" key={entry.name} data-place={place} aria-current={entry === ownEntry ? 'true' : undefined}>
              <span className="race-track" aria-hidden="true"><span style={{ transform: `scaleX(${entry.score / leadingScore})` }} /></span>
              <span className="race-place">{place}<VisuallyHidden>-е место</VisuallyHidden></span>
              <RaceAvatar name={entry.name} photo={entry.photo} mascot={entry.mascot} />
              <strong className="race-name" title={entry.name}>{entry.name}</strong>
              <div className="race-points">
                <strong>{formatScore(score)}</strong>
                {earned !== 0 && (reduceMotion || elapsed >= countDelay) && (
                  <span className="race-earned" data-loss={earned < 0}>{earned < 0 ? '−' : '+'}{formatScore(Math.abs(earned))}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <footer className="race-footer">
        {ownEntry && <span className="race-own-place">Твоё место <b>{moved ? ownEntry.place : ownEntry.previousPlace}</b></span>}
        {!finished && <RaceCountdown snapshot={snapshot} reduceMotion={reduceMotion} />}
        {children}
      </footer>
    </section>
  );
}

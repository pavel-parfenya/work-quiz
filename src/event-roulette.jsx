import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { centsPerPoint, finalRouletteTimeMs, rouletteColor, rouletteColors, roulettePocketCount, rouletteTimeMs } from '../public/formats.js';
import { gameTime } from './game-state.js';
import '../public/roulette.css';

const spinTimeMs = rouletteTimeMs - 1_000;
const colors = ['#ffd582', '#d8c6fe', '#a6e5d6', '#ffb8cb', '#c4e3ff', '#fff2d6'];
const pocketColors = { red: '#bd3451', black: '#231b33', zero: '#167450' };
const pockets = Array.from({ length: roulettePocketCount }, (_, index) => index);

export function EventRoulette({ snapshot, playSound, formatScore }) {
  const { state } = snapshot;
  const paused = state.pausedAt != null;
  const final = state.phase === 'final-spin';
  const { title, description, candidates = pockets, winner, bet } = state.roulette;
  const duration = final ? finalRouletteTimeMs : rouletteTimeMs;
  const winningColor = final ? rouletteColor(winner) : null;
  const openedAt = state.deadline - duration;
  const settlesAt = openedAt + spinTimeMs;
  const [settled, setSettled] = useState(() => gameTime(snapshot) >= settlesAt);
  const wheel = useRef(null);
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
    const [animation] = wheel.current.getAnimations();
    if (animation) animation.currentTime = Math.min(spinTimeMs, getElapsed());
  }, [openedAt, paused, settled]);

  useEffect(() => {
    if (settled && !wasSettled.current) playStop();
    wasSettled.current = settled;
  }, [settled]);

  useEffect(() => {
    if (!playSound || paused || settled || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer;
    function tick() {
      const progress = getElapsed() / spinTimeMs;
      if (progress >= 1) return;
      playSound('spin');
      timer = setTimeout(tick, 45 + 155 * progress ** 2);
    }
    tick();
    return () => clearTimeout(timer);
  }, [openedAt, paused, settled, playSound]);
  const sector = 360 / candidates.length;
  const divider = Math.min(.7, sector / 10);
  const stops = candidates.map((_, index) => {
    const start = index * sector;
    const end = (index + 1) * sector;
    const color = final ? pocketColors[rouletteColor(index)] : colors[index % colors.length];
    return `${color} ${start}deg ${end - divider}deg, #442960 ${end - divider}deg ${end}deg`;
  });
  const wheelStyle = {
    '--wheel-sectors': `conic-gradient(from ${-sector / 2}deg, ${stops.join(', ')})`,
    '--wheel-stop': `${5 * 360 - winner * sector}deg`,
    '--wheel-duration': `${spinTimeMs}ms`,
  };

  return (
    <section className="game-event roulette" aria-labelledby="roulette-title">
      <header>
        <h1 id="roulette-title">{title}</h1>
        <p className="game-event-effect">{description}</p>
      </header>
      <div className="roulette-stage" aria-hidden="true">
        <div className="roulette-wheel" data-dense={candidates.length > 24}>
          <div className="roulette-rotor" ref={wheel} data-final={final} data-settled={settled} data-paused={paused} style={wheelStyle}>
            {candidates.map((name, index) => (
              <span className="roulette-sector" key={name} data-winner={index === winner}
                style={{ '--sector-angle': `${index * sector - 90}deg` }}>
                <span>{name}</span>
              </span>
            ))}
          </div>
          <span className="roulette-hub">✦</span>
          <span className="roulette-pointer" />
        </div>
      </div>
      <p className="roulette-status" aria-live="polite" aria-atomic="true">
        {settled ? <strong>{final ? rouletteColors[winningColor] : candidates[winner]}</strong> : 'Рулетка крутится…'}
        {settled && bet && <> · {bet.color === winningColor ? '+' : '−'}{formatScore(bet.cents / centsPerPoint)}</>}
      </p>
    </section>
  );
}

import { leaderboardInterval } from '../public/formats.js';
import { useSeconds } from './game-state.js';
import '../public/game-event.css';

export function GameEvent({ snapshot, result, formatScore }) {
  const { event, roundIndex, entries } = result;
  const seconds = useSeconds(snapshot);
  const nextScreen = roundIndex % leaderboardInterval === 0 ? 'Таблица лидеров' : 'Следующий вопрос';
  const player = event.playerName ? entries.find(entry => entry.name === event.playerName) : null;
  const change = player ? player.score - player.previousScore : 0;

  return (
    <section className="game-event event-result" aria-labelledby="event-title">
      <header className="game-event-heading">
        <p className="game-event-label">Событие</p>
        <h1 id="event-title">{event.title}</h1>
      </header>
      <div className="game-event-copy">
        <p className="game-event-effect">{event.description}</p>
        {event.playerName && (
          <p className="game-event-player">
            <strong>{event.playerName}</strong>
            {player && <b>{change < 0 ? '−' : change > 0 ? '+' : ''}{formatScore(Math.abs(change))}</b>}
          </p>
        )}
        <footer className="game-event-next">{nextScreen} через <b>{seconds} с</b></footer>
      </div>
      <img className="game-event-art" src="/quiz-event-gift-purple.jpg" width="1100" height="1100" alt="" />
    </section>
  );
}

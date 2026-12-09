import { Badge, Button, Card, Heading, Text } from '@radix-ui/themes';
import { useEffect, useRef, useState } from 'react';
import { useSeconds } from './game-state.js';
import { ErrorMessage, PlayerAvatar } from './ui.jsx';

export function PlayerVoting({ snapshot, screen, pending, submit }) {
  const { playerVote, players, sessionId, pausedAt } = snapshot.state;
  const paused = pausedAt != null;
  const { title, description, roundIndex, votedCount, selectedIndex, candidates } = playerVote;
  const canVote = !screen && selectedIndex === null;
  const seconds = useSeconds(snapshot);
  const [choice, setChoice] = useState(null);
  const [error, setError] = useState('');
  const heading = useRef(null);

  useEffect(() => heading.current?.focus(), [canVote]);

  async function send(event) {
    event.preventDefault();
    if (paused || pending || !seconds || choice === null) return;
    setError('');
    try {
      await submit('/player-vote', { sessionId, roundIndex, index: choice });
    } catch (reason) {
      setError(reason.message);
    }
  }

  const Panel = canVote ? 'form' : 'section';
  return (
    <Card asChild className="question-card">
      <Panel className="viewport-panel player-vote" aria-labelledby="player-vote-title" onSubmit={canVote ? send : undefined}>
        <div className="round-heading">
          <Badge variant="surface" color="gray" size="2">Голоса {votedCount} из {players.length}</Badge>
          <Badge className="timer" size="2" radius="large"><span>Осталось</span> <b>{seconds} с</b></Badge>
        </div>
        <Heading as="h1" size="5" ref={heading} id="player-vote-title" tabIndex={-1}>{title}</Heading>
        <Text as="p" size="2">{description}. При ничьей решит жребий.</Text>
        {canVote ? (
          <>
            <div className="round-content">
              <fieldset className="player-vote-options">
                <legend>Выбери другого игрока</legend>
                {candidates.map(candidate => (
                  <label key={candidate.index} className="player-vote-option">
                    <input type="radio" name="candidate" checked={choice === candidate.index} disabled={paused || pending || !seconds}
                      onChange={() => { setChoice(candidate.index); setError(''); }} />
                    <PlayerAvatar name={candidate.name} mascot={candidate.mascot} photo={candidate.photo} />
                    <span>{candidate.name}</span>
                  </label>
                ))}
              </fieldset>
            </div>
            <div>
              <ErrorMessage>{error}</ErrorMessage>
              <Button type="submit" className="game-submit" radius="large" disabled={paused || pending || !seconds || choice === null}>Проголосовать</Button>
            </div>
          </>
        ) : screen ? <Text as="p" size="2">Участники голосуют на телефонах.</Text>
          : <Text as="p" size="2" role="status">Голос принят. Ждём остальных.</Text>}
      </Panel>
    </Card>
  );
}

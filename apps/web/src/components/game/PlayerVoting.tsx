'use client';

import { Badge, Button, Card, Heading, Text } from '@radix-ui/themes';
import type { PlayerVoteView } from '@work-quiz/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { PlayerAvatar } from '@/components/common/PlayerAvatar';
import { useSeconds } from '@/hooks/use-seconds';
import type { GameSnapshot } from '@/lib/game-clock';

export interface PlayerVotingProps {
  snapshot: GameSnapshot;
  playerVote: PlayerVoteView;
  screen: boolean;
  pending: boolean;
  submit: (path: string, data?: unknown) => Promise<boolean>;
}

export function PlayerVoting({ snapshot, playerVote, screen, pending, submit }: PlayerVotingProps) {
  const { players, sessionId, pausedAt } = snapshot.state;
  const paused = pausedAt != null;
  const {
    title,
    description,
    roundIndex,
    votedCount,
    selectedIndex,
    candidates = [],
  } = playerVote;
  const canVote = !screen && selectedIndex === null;
  const seconds = useSeconds(snapshot);
  const [choice, setChoice] = useState<number | null>(null);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [canVote]);

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (paused || pending || !seconds || choice === null) return;
    setError('');
    try {
      await submit('/player-vote', { sessionId, roundIndex, index: choice });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось проголосовать.');
    }
  }

  const body = (
    <>
      <div className="round-heading">
        <Badge variant="surface" color="gray" size="2">
          Голоса {votedCount} из {players.length}
        </Badge>
        <Badge className="timer" size="2" radius="large">
          <span>Осталось</span> <b>{seconds} с</b>
        </Badge>
      </div>
      <Heading as="h1" size="5" ref={heading} id="player-vote-title" tabIndex={-1}>
        {title}
      </Heading>
      <Text as="p" size="2">
        {description}. При ничьей решит жребий.
      </Text>
      {canVote ? (
        <>
          <div className="round-content">
            <fieldset className="player-vote-options">
              <legend>Выбери другого игрока</legend>
              {candidates.map(candidate => (
                <label key={candidate.index} className="player-vote-option">
                  <input
                    type="radio"
                    name="candidate"
                    checked={choice === candidate.index}
                    disabled={paused || pending || !seconds}
                    onChange={() => {
                      setChoice(candidate.index);
                      setError('');
                    }}
                  />
                  <PlayerAvatar
                    name={candidate.name}
                    mascot={candidate.mascot}
                    photo={candidate.photo}
                  />
                  <span>{candidate.name}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <div>
            <ErrorMessage>{error}</ErrorMessage>
            <Button
              type="submit"
              className="game-submit"
              radius="large"
              disabled={paused || pending || !seconds || choice === null}
            >
              Проголосовать
            </Button>
          </div>
        </>
      ) : screen ? (
        <Text as="p" size="2">
          Участники голосуют на телефонах.
        </Text>
      ) : (
        <Text as="p" size="2" role="status">
          Голос принят. Ждём остальных.
        </Text>
      )}
    </>
  );

  if (canVote) {
    return (
      <Card asChild className="question-card">
        <form
          className="viewport-panel player-vote"
          aria-labelledby="player-vote-title"
          onSubmit={send}
        >
          {body}
        </form>
      </Card>
    );
  }

  return (
    <Card asChild className="question-card">
      <section className="viewport-panel player-vote" aria-labelledby="player-vote-title">
        {body}
      </section>
    </Card>
  );
}

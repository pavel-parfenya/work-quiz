'use client';

import { Button, Card, Flex, Heading, Text } from '@radix-ui/themes';
import { useLayoutEffect, useRef, useState } from 'react';
import { Header } from '@/components/common/Header';
import { PlayerAvatar } from '@/components/common/PlayerAvatar';
import { useGame } from '@/hooks/use-game';
import { usePreview } from '@/hooks/use-preview';
import { useRoundImages } from '@/hooks/use-round-images';
import { useScreenAudio } from '@/hooks/use-screen-audio';
import { useViewportWatcher } from '@/hooks/use-viewport-watcher';
import { formatScore } from '@/lib/format-score';
import { EventRoulette } from './EventRoulette';
import { FinalBet } from './FinalBet';
import { GameEvent } from './GameEvent';
import { JoinForm } from './JoinForm';
import { LeaderboardView } from './LeaderboardView';
import { LobbyView } from './LobbyView';
import { OrganizerDialog } from './OrganizerDialog';
import { PhotoAnswersDialog } from './PhotoAnswersDialog';
import { PhotoVoting } from './PhotoVoting';
import { PlayerVoting } from './PlayerVoting';
import { RoundView } from './RoundView';

export interface GamePageClientProps {
  screen: boolean;
  preview: boolean;
}

export function GamePageClient({ screen, preview }: GamePageClientProps) {
  useViewportWatcher(`${screen ? 'screen' : 'play'}-page question-surface`, true);
  const live = useGame(!preview);
  const demo = usePreview(preview);
  const { snapshot, connection } = preview ? demo : live;
  const { pending, submit } = live;
  const state = snapshot?.state;
  const paused = state?.pausedAt != null;
  const sound = useScreenAudio(screen ? state : null);
  const player = state?.player;
  const canPlay = screen || Boolean(player);
  const joining = state?.phase === 'lobby' && !canPlay;
  const round = canPlay ? state?.round : undefined;
  const preparing = canPlay ? state?.preparing : undefined;
  const isEvent = state?.phase === 'event';
  const event = canPlay && isEvent ? state.leaderboard : undefined;
  const leaderboard = canPlay && !isEvent ? state?.leaderboard ?? state?.finalLeaderboard : undefined;
  const roulette = canPlay ? state?.roulette : undefined;
  const finalBet = canPlay ? state?.finalBet : undefined;
  const background = round?.background ?? 'winter';
  const previousSession = useRef<string | null | undefined>(undefined);
  const [lobbyFocus, setLobbyFocus] = useState(false);
  const sessionId = state?.sessionId;
  const roundKey = `${sessionId ?? ''}:${round?.id ?? preparing?.id ?? ''}`;
  const imageSource = useRoundImages(roundKey, preparing?.images, screen ? 'large' : 'small');

  useLayoutEffect(() => {
    if (!state) return;
    if (previousSession.current && previousSession.current !== sessionId) setLobbyFocus(true);
    previousSession.current = sessionId;
  }, [sessionId, state]);

  useLayoutEffect(() => {
    document.body.dataset.background = background;
  }, [background]);

  return (
    <>
      <img className="site-scene" src="/gift-race.jpg" alt="" />
      {round?.backgroundPhoto && (
        <img
          className="question-background"
          alt=""
          src={imageSource(round.backgroundPhoto)}
        />
      )}
      <Header>
        {screen ? (
          <Flex align="center" justify="end" gap="2" wrap="wrap">
            {state?.deadline != null && (
              <OrganizerDialog
                key={sessionId}
                pause
                state={state}
                pending={pending}
                submit={submit}
              />
            )}
            <Button
              type="button"
              size="2"
              variant="surface"
              radius="large"
              disabled={sound.starting}
              onClick={() => {
                void sound.toggle();
              }}
            >
              {sound.enabled ? 'Выключить звук квиза' : 'Включить звук квиза'}
            </Button>
            <time dateTime="2026-12-26">26 декабря</time>
            {sound.error && (
              <Text size="1" role="status">
                {sound.error}
              </Text>
            )}
          </Flex>
        ) : (
          <div className="player-header-actions">
            {preview && (
              <Button
                type="button"
                variant="surface"
                color="gray"
                radius="large"
                id="close-preview"
                onClick={demo.close}
              >
                К форме
              </Button>
            )}
            {player && (
              <div className="game-account" id="account">
                <PlayerAvatar name={player.name} photo={player.photo} mascot={player.mascot} />
                <span>
                  {player.name} · {formatScore(player.score)}
                </span>
              </div>
            )}
          </div>
        )}
      </Header>
      <main className="game-main">
        {paused && (
          <Text as="p" className="game-pause-notice" role="status">
            Игра на паузе
          </Text>
        )}
        {!joining && !event && !leaderboard && !roulette && !finalBet && (
          <Text as="p" className="game-title" weight="bold" aria-hidden="true">
            Новогодний квиз
          </Text>
        )}
        {connection && (
          <Text as="p" size="2" className="connection" role="status">
            {connection}
          </Text>
        )}
        {state?.phase === 'lobby' &&
          (canPlay ? (
            <LobbyView
              key={sessionId}
              screen={screen}
              state={state}
              pending={pending}
              submit={submit}
              focusHeading={screen && lobbyFocus}
            />
          ) : (
            <JoinForm key={sessionId} pending={pending} submit={submit} />
          ))}
        {state && !canPlay && state.phase !== 'lobby' && (
          <Card asChild className="panel">
            <section className="player-status" id="closed">
              <Heading as="h1" size="6">
                Игра уже началась
              </Heading>
              <Text as="p" color="gray">
                Вернуться в игру можно с устройства, на котором ты вошёл в лобби.
              </Text>
            </section>
          </Card>
        )}
        {preparing && (
          <Card className="panel">
            <Text as="p" role="status">
              Готовим следующий вопрос…
            </Text>
          </Card>
        )}
        {snapshot && round?.photoVote ? (
          <PhotoVoting
            key={roundKey}
            snapshot={snapshot}
            round={round}
            photoVote={round.photoVote}
            screen={screen}
            pending={pending}
            imageSource={imageSource}
            submit={submit}
            onPreviewVote={preview ? demo.finishPhotoVote : undefined}
          />
        ) : (
          snapshot &&
          round && (
            <RoundView
              key={roundKey}
              snapshot={snapshot}
              round={round}
              screen={screen}
              preview={preview}
              pending={pending}
              imageSource={imageSource}
              submit={submit}
              onReveal={demo.reveal}
              connection={connection}
              soundEnabled={sound.enabled}
              playSound={sound.playSound}
            />
          )
        )}
        {snapshot && canPlay && state?.playerVote && (
          <PlayerVoting
            key={`${sessionId}:${state.playerVote.roundIndex}`}
            snapshot={snapshot}
            playerVote={state.playerVote}
            screen={screen}
            pending={pending}
            submit={submit}
          />
        )}
        {snapshot && finalBet && (
          <FinalBet
            key={sessionId}
            snapshot={snapshot}
            finalBet={finalBet}
            screen={screen}
            pending={pending}
            submit={submit}
          />
        )}
        {snapshot && roulette && (
          <EventRoulette
            key={`${sessionId}:${state?.phase}:${roulette.roundIndex}`}
            snapshot={snapshot}
            roulette={roulette}
            playSound={sound.playSound}
          />
        )}
        {snapshot && event && <GameEvent snapshot={snapshot} result={event} />}
        {snapshot && leaderboard && state && (
          <LeaderboardView
            key={`${sessionId}:${state.phase}:${leaderboard.roundIndex}`}
            snapshot={snapshot}
            leaderboard={leaderboard}
          >
            {screen && state.phase === 'finished' && (
              <div className="result-actions">
                {state.hasPhotoAnswers && <PhotoAnswersDialog />}
                <OrganizerDialog reset state={state} pending={pending} submit={submit} />
              </div>
            )}
          </LeaderboardView>
        )}
      </main>
    </>
  );
}

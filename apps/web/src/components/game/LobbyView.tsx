'use client';

import { Badge, Card, Heading, Link, Text } from '@radix-ui/themes';
import type { GameStateView } from '@work-quiz/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PagedList } from '@/components/common/PagedList';
import { gameRequest } from '@/lib/api-client';
import { OrganizerDialog } from './OrganizerDialog';
import { PlayerCard } from './PlayerCard';

interface JoinLinkResponse {
  readonly url: string;
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export interface LobbyViewProps {
  screen: boolean;
  state: GameStateView;
  pending: boolean;
  submit: (path: string, data?: unknown) => Promise<boolean>;
  focusHeading: boolean;
}

export function LobbyView({ screen, state, pending, submit, focusHeading }: LobbyViewProps) {
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (!screen) return;
    gameRequest<JoinLinkResponse>('/link')
      .then(({ url }) => setJoinUrl(url))
      .catch(() => {});
  }, [screen]);

  useLayoutEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  let isLocal = false;
  if (joinUrl) {
    try {
      isLocal = LOCAL_HOSTS.has(new URL(joinUrl).hostname);
    } catch {
      isLocal = false;
    }
  }

  const players = state.players.map((name, index) => ({
    name,
    photo: state.playerPhotos?.[index],
    mascot: state.playerMascots?.[index],
  }));

  return (
    <div className={screen ? 'screen-lobby' : 'player-lobby'} id="lobby">
      <PagedList
        id="roster"
        items={players}
        renderItem={player => <PlayerCard {...player} />}
        label="Игроки в лобби"
        navigationLabel="Страницы лобби"
        heading={
          <>
            <Heading as="h1" size="6" ref={heading} tabIndex={-1}>
              {screen ? 'Лобби' : 'Ты в игре'}
            </Heading>
            {!screen && (
              <Text as="p" color="gray" size="2" m="0">
                Ждём старта. Вопрос появится здесь автоматически.
              </Text>
            )}
            <Badge className="lobby-count" radius="full" id="lobby-count">
              В лобби: {players.length}
            </Badge>
          </>
        }
      />
      {screen && (
        <Card asChild className="panel">
          <section className="join-card" aria-labelledby="join-title">
            <Heading as="h2" size="4" id="join-title">
              Присоединяйся
            </Heading>
            <img src="/api/game/qr" width="260" height="260" alt="QR-код для входа в игру" />
            <Link size="2" href={joinUrl ?? '/play'} id="join-link">
              {joinUrl ?? 'Открыть игру'}
            </Link>
            {isLocal && (
              <p>Для входа с телефона открой общий экран по адресу компьютера в вашей Wi-Fi-сети.</p>
            )}
            <OrganizerDialog state={state} pending={pending} submit={submit} />
          </section>
        </Card>
      )}
    </div>
  );
}

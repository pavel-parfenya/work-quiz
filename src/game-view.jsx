import { Badge, Button, Card, Dialog, Flex, Heading, Link, RadioCards, Text, TextField } from '@radix-ui/themes';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defaultMascot, mascots, mascotUrl } from '../public/mascots.js';
import { EventRoulette } from './event-roulette.jsx';
import { FinalBet } from './final-bet.jsx';
import { GameEvent } from './game-event.jsx';
import { gameRequest, useGame, usePreview } from './game-state.js';
import { Leaderboard } from './leaderboard.jsx';
import { PhotoAnswers } from './photo-answers.jsx';
import { PhotoVoting } from './photo-voting.jsx';
import { PlayerVoting } from './player-voting.jsx';
import { maxAvatarSourceBytes } from './photo-crop.js';
import { PhotoCrop } from './photo-crop.jsx';
import { useScreenAudio } from './quiz-sound.js';
import { Round } from './round.jsx';
import { ErrorMessage, FileButton, Header, PlayerAvatar, useObjectUrl } from './ui.jsx';
import { PagedList } from './viewport.jsx';

const number = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
const formatScore = score => `$${number.format(score * 100)}`;
const featuredMascots = [defaultMascot, '02-dumpling', '21-penguin', '07-capybara', '12-robot', '28-walrus'];

function PlayerCard({ name, photo, mascot }) {
  return (
    <span className="player-card">
      <PlayerAvatar name={name} photo={photo} mascot={mascot} />
      <Text className="player-card-name" weight="medium">{name}</Text>
    </span>
  );
}

function Join({ pending, submit }) {
  const [name, setName] = useState('');
  const [mascot, setMascot] = useState(defaultMascot);
  const [photo, setPhoto] = useState(null);
  const [photoSource, setPhotoSource] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [error, setError] = useState('');
  const avatarInput = useRef(null);
  const photoUrl = useObjectUrl(photo);
  const choices = featuredMascots.includes(mascot) ? featuredMascots : [...featuredMascots.slice(0, -1), mascot];

  function pick(event) {
    const input = event.currentTarget;
    const [file] = input.files;
    input.value = '';
    if (!file) return;
    if (file.size > maxAvatarSourceBytes || !file.size) {
      setPhotoError('Выбери фото до 20 МБ.');
      return;
    }
    setPhotoError('');
    setPhotoSource({ file, input });
  }

  async function join(event) {
    event.preventDefault();
    if (pending || photoSource) return;
    const data = new FormData();
    data.set('name', name);
    data.set('mascot', mascot);
    if (photo) data.set('photo', photo, 'avatar.jpg');
    setError('');
    try {
      await submit('/join', data);
    } catch (reason) {
      setError(reason.message);
    }
  }

  return (
    <Card asChild className="panel">
      <section id="join-panel">
        <div className="join-heading">
          <span className="join-heading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 5a4.5 4.5 0 0 0-4.4 3.6L2 15.4a2.8 2.8 0 0 0 4.6 2.7l2.5-2.6h5.8l2.5 2.6a2.8 2.8 0 0 0 4.6-2.7l-1.6-6.8A4.5 4.5 0 0 0 16 5l-2 .8h-4L8 5ZM8.1 8.6v4.2m-2.1-2.1h4.2m6.6-2h.1m2 2h.1m-4.2 0h.1m1.9 2h.1" />
            </svg>
          </span>
          <div>
            <Heading as="h1" size="8">Вход в игру</Heading>
            <Text as="p" className="join-description">Создай свой профиль, чтобы играть в квиз</Text>
          </div>
          <img className="join-art" src="/quiz-join-holiday.webp" width="1200" height="489" alt="" />
        </div>
        <form id="join-form" onSubmit={join}>
          <div className="join-name">
            <svg className="join-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <circle cx="12" cy="7" r="4" />
              <path d="M4.5 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1z" />
            </svg>
            <div>
              <Text as="label" size="2" weight="medium" htmlFor="player-name">Никнейм</Text>
              <TextField.Root id="player-name" className="join-input" radius="large" autoComplete="nickname"
                placeholder="Как тебя показать на экране?" minLength={2} maxLength={32} required
                value={name} onChange={event => setName(event.target.value)} />
            </div>
          </div>
          <fieldset className="player-photo-field">
            <legend>Аватар</legend>
            <div className="player-photo-row">
              <div className="join-avatar">
                <div className="player-photo-preview"><PlayerAvatar name={name} photo={photoUrl} mascot={mascot} /></div>
                <FileButton ref={avatarInput} accept="image/*" className="player-photo-button"
                  aria-label={photo ? 'Заменить фото' : 'Добавить фото'} onChange={pick}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 6h3l2-2.5h6L17 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" />
                    <circle cx="12" cy="13" r="3.5" />
                  </svg>
                </FileButton>
              </div>
              <div className="join-choices">
                <RadioCards.Root className="join-mascots" aria-label="Образы" value={mascot} onValueChange={setMascot}>
                  {choices.map(id => (
                    <RadioCards.Item key={id} value={id} aria-label={mascots.get(id)} title={mascots.get(id)}>
                      <img src={mascotUrl(id)} width="96" height="96" alt="" />
                      <span className="join-check" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m5 12 4.5 4.5L19 7" />
                        </svg>
                      </span>
                    </RadioCards.Item>
                  ))}
                </RadioCards.Root>
                <Dialog.Root>
                  <Dialog.Trigger>
                    <Button type="button" variant="soft" radius="large" className="join-more" aria-label="Выбрать образ" title="Выбрать образ">
                      <svg viewBox="0 0 24 12" fill="currentColor" aria-hidden="true">
                        <circle cx="4" cy="6" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="20" cy="6" r="2" />
                      </svg>
                    </Button>
                  </Dialog.Trigger>
                  <Dialog.Content className="mascot-dialog" aria-describedby={undefined}>
                    <Dialog.Title size="5" mb="0">Выбери образ</Dialog.Title>
                    <RadioCards.Root className="mascot-picker" aria-label="Образы" value={mascot} onValueChange={setMascot}>
                      {Array.from(mascots, ([id, label]) => (
                        <RadioCards.Item key={id} value={id} aria-label={label} title={label}>
                          <img src={mascotUrl(id)} width="64" height="64" alt="" />
                        </RadioCards.Item>
                      ))}
                    </RadioCards.Root>
                    <Dialog.Close>
                      <Button type="button" radius="large">Готово</Button>
                    </Dialog.Close>
                  </Dialog.Content>
                </Dialog.Root>
              </div>
            </div>
            {photo && (
              <Button type="button" className="remove-player-photo" variant="ghost" color="gray" radius="large" onClick={() => {
                setPhoto(null);
                setPhotoError('');
                avatarInput.current?.focus();
              }}>Убрать фото</Button>
            )}
            <ErrorMessage>{photoError}</ErrorMessage>
          </fieldset>
          <ErrorMessage id="join-error">{error}</ErrorMessage>
          <Button type="submit" className="game-submit" radius="large" disabled={pending || Boolean(photoSource)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 4.5a1 1 0 0 1 1.5-.9l13 7.5a1 1 0 0 1 0 1.8l-13 7.5a1 1 0 0 1-1.5-.9z" />
            </svg>
            Войти в лобби
          </Button>
        </form>
        {photoSource && (
          <PhotoCrop source={photoSource} avatar onCancel={() => setPhotoSource(null)} onSave={photo => {
            setPhoto(photo);
            setPhotoSource(null);
          }} />
        )}
      </section>
    </Card>
  );
}

function Organizer({ reset = false, pause = false, state, pending, submit }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const action = pause ? 'pause' : reset ? 'reset' : 'start';
  const codeId = action === 'start' ? 'host-code' : `${action}-code`;
  const paused = state.pausedAt != null;
  const title = pause ? (paused ? 'Продолжить' : 'Пауза') : reset ? 'Начать заново' : 'Управление игрой';

  async function send(code) {
    setError('');
    try {
      const data = { code, sessionId: state.sessionId, ...(pause && { paused: !paused }) };
      if (await submit('/' + action, data)) setOpen(false);
    } catch (reason) {
      setError(reason.message);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!pending) send(new FormData(event.currentTarget).get('code'));
  }

  if (pause && state.canControl) {
    return (
      <>
        <Button type="button" size="2" variant="surface" radius="large" disabled={pending} onClick={() => send()}>{title}</Button>
        {error && <Text size="1" role="alert">{error}</Text>}
      </>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={next => { setOpen(next); setError(''); }}>
      <Dialog.Trigger>
        <Button type="button" className="organizer-trigger" variant="soft" radius="large">{title}</Button>
      </Dialog.Trigger>
      <Dialog.Content className="organizer-dialog" {...(!reset && { 'aria-describedby': undefined })}>
        <div className="organizer-heading">
          <Dialog.Title as="h2" size="5" mb="0">{title}</Dialog.Title>
          <Dialog.Close><Button type="button" variant="surface" color="gray" radius="large">Закрыть</Button></Dialog.Close>
        </div>
        <form id={action + '-form'} onSubmit={handleSubmit}>
          {reset && (
            <Dialog.Description size="2" color="gray">
              Откроется пустое лобби. Игроки, ответы и счёт сбросятся. В новой игре можно использовать сохранённые вопросы.
            </Dialog.Description>
          )}
          <Text as="label" size="2" weight="medium" htmlFor={codeId}>Код организатора</Text>
          <TextField.Root className="organizer-code" radius="large" id={codeId} name="code" type="password"
            maxLength={128} autoComplete="off" required />
          <ErrorMessage id={action + '-error'}>{error}</ErrorMessage>
          <Button type="submit" className="game-submit" radius="large" color={reset ? 'red' : undefined} disabled={pending || (action === 'start' && !state.players.length)}>
            {pause ? title : reset ? 'Сбросить и открыть лобби' : 'Начать игру'}
          </Button>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

function Lobby({ screen, state, pending, submit, focusHeading }) {
  const [joinUrl, setJoinUrl] = useState(null);
  const heading = useRef(null);
  useEffect(() => {
    if (screen) gameRequest('/link').then(({ url }) => setJoinUrl(url)).catch(() => {});
  }, [screen]);

  useLayoutEffect(() => {
    if (focusHeading) heading.current.focus();
  }, [focusHeading]);

  const local = joinUrl && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(joinUrl).hostname);
  const players = state.players.map((name, index) => ({
    name,
    photo: state.playerPhotos?.[index],
    mascot: state.playerMascots?.[index],
  }));
  return (
    <div className={screen ? 'screen-lobby' : 'player-lobby'} id="lobby">
      <PagedList id="roster" items={players} renderItem={player => <PlayerCard {...player} />}
        label="Игроки в лобби" navigationLabel="Страницы лобби" heading={
          <>
            <Heading as="h1" size="6" ref={heading} tabIndex={-1}>{screen ? 'Лобби' : 'Ты в игре'}</Heading>
            {!screen && <Text as="p" color="gray" size="2" m="0">Ждём старта. Вопрос появится здесь автоматически.</Text>}
            <Badge className="lobby-count" radius="full" id="lobby-count">В лобби: {players.length}</Badge>
          </>
        } />
      {screen && <Card asChild className="panel">
        <section className="join-card" aria-labelledby="join-title">
          <Heading as="h2" size="4" id="join-title">Присоединяйся</Heading>
          <img src="/api/game/qr" width="260" height="260" alt="QR-код для входа в игру" />
          <Link size="2" href={joinUrl ?? '/play'} id="join-link">{joinUrl ?? 'Открыть игру'}</Link>
          {local && <p>Для входа с телефона открой общий экран по адресу компьютера в вашей Wi-Fi-сети.</p>}
          <Organizer state={state} pending={pending} submit={submit} />
        </section>
      </Card>}
    </div>
  );
}

function imageVariant(url, size) {
  return url?.startsWith('/api/game/media/') ? `${url}?size=${size}` : url;
}

function useRoundImages(roundKey, images, size) {
  const [prepared, setPrepared] = useState(null);
  useEffect(() => {
    if (!images?.length) return;
    const controller = new AbortController();
    const sources = new Map(images.map(url => [url, undefined]));
    const objectUrls = [];
    let active = true;
    setPrepared({ key: roundKey, sources: new Map(sources) });
    const timeout = setTimeout(() => controller.abort(), 8_000);
    async function prepare(url, index) {
      const variant = imageVariant(url, size);
      let source;
      try {
        const response = await fetch(variant, { signal: controller.signal, priority: index ? 'low' : 'high' });
        if (!response.ok) throw new Error('Image unavailable');
        const bytes = await response.blob();
        if (!active) return;
        source = URL.createObjectURL(bytes);
        objectUrls.push(source);
        const image = new Image();
        image.src = source;
        await image.decode();
      } catch {
        source = variant;
      }
      if (active) {
        sources.set(url, source);
        setPrepared({ key: roundKey, sources: new Map(sources) });
      }
    }
    Promise.all(images.map(prepare)).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    };
    // Keep the prepared URLs through the question and its reveal.
  }, [roundKey, size]);
  return url => prepared?.key === roundKey && prepared.sources.has(url)
    ? prepared.sources.get(url) : imageVariant(url, size);
}

export function Game({ screen, preview }) {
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
  const round = canPlay ? state?.round : null;
  const preparing = canPlay ? state?.preparing : null;
  const isEvent = state?.phase === 'event';
  const event = canPlay && isEvent ? state.leaderboard : null;
  const leaderboard = canPlay && !isEvent ? state?.leaderboard ?? state?.finalLeaderboard : null;
  const roulette = canPlay ? state?.roulette : null;
  const finalBet = canPlay ? state?.finalBet : null;
  const background = round?.background ?? 'winter';
  const previousSession = useRef(null);
  const [lobbyFocus, setLobbyFocus] = useState(false);
  const sessionId = state?.sessionId;
  const roundKey = `${sessionId}:${round?.id ?? preparing?.id}`;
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
      {round?.backgroundPhoto && <img className="question-background" alt="" src={imageSource(round.backgroundPhoto)} />}
      <Header>
        {screen ? (
          <Flex align="center" justify="end" gap="2" wrap="wrap">
            {state?.deadline != null && <Organizer key={sessionId} pause state={state} pending={pending} submit={submit} />}
            <Button type="button" size="2" variant="surface" radius="large" disabled={sound.starting} onClick={sound.toggle}>
              {sound.enabled ? 'Выключить звук квиза' : 'Включить звук квиза'}
            </Button>
            <time dateTime="2026-12-26">26 декабря</time>
            {sound.error && <Text size="1" role="status">{sound.error}</Text>}
          </Flex>
        ) : (
          <div className="player-header-actions">
            {preview && <Button type="button" variant="surface" color="gray" radius="large" id="close-preview" onClick={demo.close}>К форме</Button>}
            {player && (
              <div className="game-account" id="account">
                <PlayerAvatar name={player.name} photo={player.photo} mascot={player.mascot} />
                <span>{player.name} · {formatScore(player.score)}</span>
              </div>
            )}
          </div>
        )}
      </Header>
      <main className="game-main">
        {paused && <Text as="p" className="game-pause-notice" role="status">Игра на паузе</Text>}
        {!joining && !event && !leaderboard && !roulette && !finalBet && <Text as="p" className="game-title" weight="bold" aria-hidden="true">Новогодний квиз</Text>}
        {connection && <Text as="p" size="2" className="connection" role="status">{connection}</Text>}
        {state?.phase === 'lobby' && (canPlay
          ? <Lobby key={sessionId} screen={screen} state={state} pending={pending} submit={submit} focusHeading={screen && lobbyFocus} />
          : <Join key={sessionId} pending={pending} submit={submit} />)}
        {state && !canPlay && state.phase !== 'lobby' && (
          <Card asChild className="panel">
            <section className="player-status" id="closed">
              <Heading as="h1" size="6">Игра уже началась</Heading>
              <Text as="p" color="gray">Вернуться в игру можно с устройства, на котором ты вошёл в лобби.</Text>
            </section>
          </Card>
        )}
        {preparing && <Card className="panel"><Text as="p" role="status">Готовим следующий вопрос…</Text></Card>}
        {round?.photoVote ? (
          <PhotoVoting key={roundKey} snapshot={snapshot} screen={screen} pending={pending}
            imageSource={imageSource} submit={submit} onPreviewVote={preview ? demo.finishPhotoVote : undefined} />
        ) : round && <Round key={roundKey} snapshot={snapshot} screen={screen} preview={preview}
          pending={pending} imageSource={imageSource} submit={submit} onReveal={demo.reveal} connection={connection} playSound={sound.playSound} />}
        {canPlay && state?.playerVote && (
          <PlayerVoting key={`${sessionId}:${state.playerVote.roundIndex}`} snapshot={snapshot} screen={screen} pending={pending} submit={submit} />
        )}
        {finalBet && <FinalBet key={sessionId} snapshot={snapshot} screen={screen} pending={pending} submit={submit} formatScore={formatScore} />}
        {roulette && <EventRoulette key={`${sessionId}:${state.phase}:${roulette.roundIndex}`}
          snapshot={snapshot} playSound={sound.playSound} formatScore={formatScore} />}
        {event && <GameEvent snapshot={snapshot} result={event} formatScore={formatScore} />}
        {leaderboard && (
          <Leaderboard key={`${sessionId}:${state.phase}:${leaderboard.roundIndex}`} snapshot={snapshot} leaderboard={leaderboard} formatScore={formatScore}>
            {screen && state.phase === 'finished' && (
              <div className="result-actions">
                {state.hasPhotoAnswers && <PhotoAnswers />}
                <Organizer reset state={state} pending={pending} submit={submit} />
              </div>
            )}
          </Leaderboard>
        )}
      </main>
    </>
  );
}

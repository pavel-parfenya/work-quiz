import { Badge, Button, Card, Heading, Text } from '@radix-ui/themes';
import { useEffect, useRef, useState } from 'react';
import { useSeconds } from './game-state.js';
import { ErrorMessage } from './ui.jsx';

const photoLabel = index => `Фото №${index + 1}`;

export function PhotoVoting({ snapshot, screen, pending, submit, onPreviewVote, imageSource }) {
  const { phase, round, players, sessionId, pausedAt } = snapshot.state;
  const paused = pausedAt != null;
  const { photos, selected, photoCount, votedCount, winners } = round.photoVote;
  const revealed = phase === 'reveal';
  const canVote = !screen && !revealed && selected === null;
  const seconds = useSeconds(snapshot);
  const [choice, setChoice] = useState(null);
  const [error, setError] = useState('');
  const heading = useRef(null);
  const displayedPhotos = revealed ? photos?.toSorted((first, second) => second.votes - first.votes) : photos;

  useEffect(() => heading.current?.focus(), [revealed]);
  useEffect(() => {
    if (!revealed && !seconds && onPreviewVote) onPreviewVote(null);
  }, [revealed, seconds, onPreviewVote]);

  async function send(event) {
    event.preventDefault();
    if (!canVote || paused || pending || !seconds || choice === null) return;
    setError('');
    if (onPreviewVote) return onPreviewVote(choice);
    try {
      await submit('/photo-vote', { sessionId, questionId: round.id, index: choice });
    } catch (reason) {
      setError(reason.message);
    }
  }

  const title = revealed ? (winners.length > 1 ? 'Лучшие фотоответы' : winners.length ? 'Лучший фотоответ' : 'Голосование завершено')
    : screen ? 'Голосование за фотоответы' : 'Выбери лучший фотоответ';
  const Root = screen ? 'section' : 'form';
  return (
    <Card asChild className="question-card">
      <Root className="viewport-panel photo-vote" aria-labelledby="photo-vote-title" onSubmit={canVote ? send : undefined}>
        <div className="round-heading">
          <Badge variant="surface" color="gray" size="2">Вопрос {round.index} из {round.total}</Badge>
          <Badge variant="surface" color="gray" size="2">Голоса {votedCount} из {onPreviewVote ? 1 : players.length}</Badge>
          <Badge className="timer" size="2" radius="large" hidden={Boolean(onPreviewVote && revealed && !seconds)}>
            <span>{revealed ? 'Дальше через' : 'Осталось'}</span> <b>{seconds} с</b>
          </Badge>
        </div>
        <Heading as="h1" size="5" ref={heading} id="photo-vote-title" tabIndex={-1}>{title}</Heading>
        {screen && <Text as="p" size="2">
          {revealed ? winners.map(photoLabel).join(', ') || 'Никто не проголосовал.' : `Участники выбирают из ${photoCount} фото.`}
        </Text>}
        {revealed && !screen && !winners.length && <Text as="p" size="2">Никто не проголосовал.</Text>}
        {!screen && (
          <div className="photo-vote-scroll">
            <fieldset className="photo-vote-grid" aria-labelledby="photo-vote-title">
              {displayedPhotos.map(photo => {
                const winner = winners?.includes(photo.index);
                const url = onPreviewVote ? photo.url : `${photo.url}?size=thumb`;
                return (
                  <label key={photo.index} className="photo-vote-option" data-winner={winner || undefined}>
                    <img src={url} alt="" loading="lazy" decoding="async" />
                    <span className="photo-vote-caption">
                      <input type="radio" name="photo-vote" value={photo.index} hidden={revealed}
                        checked={(selected ?? choice) === photo.index} disabled={!canVote || paused || pending || !seconds}
                        onChange={() => { setChoice(photo.index); setError(''); }} />
                      <Text size="2" weight="medium">{photoLabel(photo.index)}</Text>
                      {revealed && <Badge color={winner ? 'amber' : 'gray'}>Голоса · {photo.votes}</Badge>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>
        )}
        {revealed && round.referencePhoto && <figure className="open-answer photo-vote-reference">
          <img src={imageSource(round.referencePhoto)} decoding="async" alt="" />
          <Text asChild size="2"><figcaption>Фото правильного ответа</figcaption></Text>
        </figure>}
        {canVote && <div>
          <ErrorMessage>{error}</ErrorMessage>
          <Button type="submit" className="game-submit" radius="large" disabled={paused || pending || !seconds || choice === null}>Проголосовать</Button>
        </div>}
        {!screen && !revealed && !canVote && <Text as="p" size="2" role="status">Голос принят. Ждём остальных.</Text>}
      </Root>
    </Card>
  );
}

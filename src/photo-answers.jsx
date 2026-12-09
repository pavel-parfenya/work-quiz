import { Button, Dialog, Text, TextField } from '@radix-ui/themes';
import { useRef, useState } from 'react';
import { gameRequest } from './game-state.js';
import { ErrorMessage, useObjectUrl } from './ui.jsx';

function PhotoAnswersForm() {
  const [answers, setAnswers] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const code = useRef('');
  const url = useObjectUrl(photo);

  async function load(event) {
    event.preventDefault();
    if (busy) return;
    const entered = new FormData(event.currentTarget).get('code');
    setBusy(true);
    setError('');
    try {
      setAnswers(await gameRequest('/photo-answers', { code: entered }));
      code.current = entered;
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  async function choose(index) {
    setSelected(index);
    setPhoto(null);
    setError('');
    if (index === '') return;
    const { questionId, playerId } = answers[Number(index)];
    setBusy(true);
    try {
      const response = await fetch('/api/game/photo-answer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.current, questionId, playerId }),
      });
      if (!response.ok) throw new Error();
      setPhoto(await response.blob());
    } catch {
      setError('Не удалось загрузить фото. Выбери ответ ещё раз.');
      setSelected('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {answers === null ? (
        <form onSubmit={load}>
          <Text as="label" size="2" weight="medium" htmlFor="photo-answers-code">Код организатора</Text>
          <TextField.Root className="organizer-code" id="photo-answers-code" name="code" type="password"
            autoComplete="off" maxLength={128} radius="large" required />
          <Button type="submit" className="game-submit" radius="large" disabled={busy}>Показать фотоответы</Button>
        </form>
      ) : answers.length ? (
        <div className="photo-answers-content">
          <Text as="label" size="2" weight="medium" htmlFor="photo-answer-select">Игрок и вопрос</Text>
          <select id="photo-answer-select" value={selected} disabled={busy} onChange={event => choose(event.target.value)}>
            <option value="">Выбери фотоответ</option>
            {answers.map(({ questionId, playerId, playerName, question }, index) => (
              <option key={questionId + playerId} value={index}>{playerName} · {question}</option>
            ))}
          </select>
          {busy && <Text role="status" size="2">Загружаем фото…</Text>}
          {url && <img src={url} alt="Фотоответ игрока" />}
        </div>
      ) : <Text size="2">Фотоответов пока нет.</Text>}
      <ErrorMessage>{error}</ErrorMessage>
    </>
  );
}

export function PhotoAnswers() {
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <Button type="button" className="organizer-trigger" variant="soft" radius="large">Фотоответы</Button>
      </Dialog.Trigger>
      <Dialog.Content className="organizer-dialog" aria-describedby={undefined}>
        <div className="organizer-heading">
          <Dialog.Title as="h2" size="5" mb="0">Фотоответы</Dialog.Title>
          <Dialog.Close><Button type="button" variant="surface" color="gray" radius="large">Закрыть</Button></Dialog.Close>
        </div>
        <PhotoAnswersForm />
      </Dialog.Content>
    </Dialog.Root>
  );
}

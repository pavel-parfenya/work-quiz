'use client';

import { Button, Text, TextField } from '@radix-ui/themes';
import type { PhotoAnswerArchiveItem } from '@work-quiz/shared';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { useObjectUrl } from '@/hooks/use-object-url';
import { gameRequest } from '@/lib/api-client';

export function PhotoAnswersForm() {
  const [answers, setAnswers] = useState<PhotoAnswerArchiveItem[] | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const code = useRef('');
  const url = useObjectUrl(photo);

  async function load(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const rawCode = new FormData(event.currentTarget).get('code');
    const entered = typeof rawCode === 'string' ? rawCode : '';
    setBusy(true);
    setError('');
    try {
      setAnswers(await gameRequest<PhotoAnswerArchiveItem[]>('/photo-answers', { code: entered }));
      code.current = entered;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить фотоответы.');
    } finally {
      setBusy(false);
    }
  }

  async function choose(index: string): Promise<void> {
    setSelected(index);
    setPhoto(null);
    setError('');
    if (index === '' || !answers) return;
    const entry = answers[Number(index)];
    if (!entry) return;
    setBusy(true);
    try {
      const response = await fetch('/api/game/photo-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.current,
          questionId: entry.questionId,
          playerId: entry.playerId,
        }),
      });
      if (!response.ok) throw new Error('Photo answer unavailable');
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
          <Text as="label" size="2" weight="medium" htmlFor="photo-answers-code">
            Код организатора
          </Text>
          <TextField.Root
            className="organizer-code"
            id="photo-answers-code"
            name="code"
            type="password"
            autoComplete="off"
            maxLength={128}
            radius="large"
            required
          />
          <Button type="submit" className="game-submit" radius="large" disabled={busy}>
            Показать фотоответы
          </Button>
        </form>
      ) : answers.length ? (
        <div className="photo-answers-content">
          <Text as="label" size="2" weight="medium" htmlFor="photo-answer-select">
            Игрок и вопрос
          </Text>
          <select
            id="photo-answer-select"
            value={selected}
            disabled={busy}
            onChange={event => {
              void choose(event.target.value);
            }}
          >
            <option value="">Выбери фотоответ</option>
            {answers.map(({ questionId, playerId, playerName, question }, index) => (
              <option key={questionId + playerId} value={index}>
                {playerName} · {question}
              </option>
            ))}
          </select>
          {busy && (
            <Text role="status" size="2">
              Загружаем фото…
            </Text>
          )}
          {url && <img src={url} alt="Фотоответ игрока" />}
        </div>
      ) : (
        <Text size="2">Фотоответов пока нет.</Text>
      )}
      <ErrorMessage>{error}</ErrorMessage>
    </>
  );
}

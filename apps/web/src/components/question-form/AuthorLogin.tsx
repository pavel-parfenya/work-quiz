'use client';

import { Button, Card, Heading, Text, TextField } from '@radix-ui/themes';
import { maxAuthorNameLength, type AuthorSessionResponse } from '@work-quiz/shared';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { ApiError, parseJsonResponse } from '@/lib/api-client';

export interface AuthorLoginProps {
  author: string | null;
  mobile: boolean;
  onSignedIn: (name: string) => void;
  onCancel: () => void;
}

export function AuthorLogin({ author, mobile, onSignedIn, onCancel }: AuthorLoginProps) {
  const [name, setName] = useState(author ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > maxAuthorNameLength) {
      setError(`Введи никнейм длиной от 1 до ${maxAuthorNameLength} символов.`);
      return;
    }

    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/question-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const result = await parseJsonResponse<AuthorSessionResponse>(
        response,
        'Не удалось войти. Попробуй ещё раз.',
      );
      if (result.author) {
        onSignedIn(result.author);
        return;
      }
      setError('Не удалось войти. Попробуй ещё раз.');
    } catch (reason) {
      if (reason instanceof ApiError) {
        setError(reason.message);
        return;
      }
      setError('Не удалось войти. Проверь связь и попробуй ещё раз.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Card asChild className="panel author-login">
      <form onSubmit={signIn} noValidate>
        <img
          className="login-ornament"
          src="/quiz-landing-ornament.webp"
          width="224"
          height="150"
          alt=""
        />
        <Heading as="h2" size="6" id="author-login-title">
          {author ? 'Сменить никнейм' : 'Вход для автора'}
        </Heading>
        <Text as="p" size="2" color="gray">
          Никнейм будет виден рядом с твоими вопросами.
        </Text>
        <label htmlFor="author-name">Никнейм</label>
        <TextField.Root
          id="author-name"
          radius="large"
          autoComplete="nickname"
          autoFocus={Boolean(author) && !mobile}
          placeholder="Как тебя зовут?"
          enterKeyHint="go"
          required
          value={name}
          onChange={event => setName(event.target.value)}
        />
        <ErrorMessage>{error}</ErrorMessage>
        <div className="author-login-actions">
          {author && (
            <Button
              type="button"
              variant="surface"
              color="gray"
              radius="large"
              disabled={pending}
              onClick={onCancel}
            >
              Отмена
            </Button>
          )}
          <Button type="submit" radius="large" disabled={pending}>
            {pending ? 'Входим…' : 'Продолжить'}
            {!pending && <span className="login-arrow" aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </Card>
  );
}

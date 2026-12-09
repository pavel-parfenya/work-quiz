'use client';

import { Button, Card, Text, TextField } from '@radix-ui/themes';
import type { AdminOrganizerCodeResponse } from '@work-quiz/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { adminRequest, ApiError } from '@/lib/api-client';

export interface OrganizerCodeSettingProps {
  onSessionExpired: () => void;
}

export function OrganizerCodeSetting({ onSessionExpired }: OrganizerCodeSettingProps) {
  const [custom, setCustom] = useState<boolean | null>(null);
  const [code, setCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError('');
      try {
        const result = await adminRequest<AdminOrganizerCodeResponse>('/organizer-code', {
          signal,
        });
        if (!signal?.aborted) setCustom(result.custom);
      } catch (reason) {
        if (signal?.aborted) return;
        if (reason instanceof ApiError && reason.status === 401) {
          onSessionExpired();
          return;
        }
        setError(
          reason instanceof Error && reason.message
            ? reason.message
            : 'Не удалось проверить настройки кода организатора.',
        );
      }
    },
    [onSessionExpired],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = code.trim();
    if (busy || !trimmed) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await adminRequest<AdminOrganizerCodeResponse>('/organizer-code', {
        method: 'PUT',
        body: { code: trimmed },
      });
      setCustom(result.custom);
      setCode('');
      setNotice('Код организатора обновлён.');
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        onSessionExpired();
        return;
      }
      setError(
        reason instanceof Error && reason.message
          ? reason.message
          : 'Не удалось сохранить код организатора.',
      );
    } finally {
      setBusy(false);
    }
  }

  let description = custom
    ? 'Задан в админке. Новый код сразу заменит текущий.'
    : 'Используется код из настроек сервера.';
  if (custom === null) description = error ? '' : 'Проверяем настройки кода…';
  if (busy) description = 'Сохраняем…';

  return (
    <Card className="panel admin-organizer-code">
      <div className="admin-organizer-code-header">
        <div>
          <Text as="label" htmlFor="admin-organizer-code" size="3" weight="bold">
            Код организатора
          </Text>
          <Text
            as="span"
            id="admin-organizer-code-status"
            className="admin-activation-status"
            size="2"
            color="gray"
            role="status"
          >
            {description}
          </Text>
        </div>
        <form
          className="admin-organizer-code-form"
          onSubmit={event => {
            void save(event);
          }}
        >
          <TextField.Root
            id="admin-organizer-code"
            className="admin-organizer-code-input"
            aria-describedby="admin-organizer-code-status"
            radius="large"
            size="2"
            type={visible ? 'text' : 'password'}
            value={code}
            onChange={event => {
              setCode(event.target.value);
              if (notice) setNotice('');
              if (error) setError('');
            }}
            placeholder="Новый код"
            maxLength={128}
            autoComplete="new-password"
            disabled={busy}
          />
          <Button
            type="button"
            size="2"
            variant="soft"
            color="gray"
            radius="large"
            disabled={busy}
            onClick={() => {
              setVisible(prev => !prev);
            }}
          >
            {visible ? 'Скрыть' : 'Показать'}
          </Button>
          <Button
            type="submit"
            size="2"
            radius="large"
            disabled={busy || !code.trim()}
          >
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </form>
      </div>
      {notice && (
        <Text as="p" size="2" m="0" className="admin-reset-notice" role="status">
          {notice}
        </Text>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      {custom === null && error && (
        <Button
          type="button"
          size="2"
          variant="soft"
          onClick={() => {
            void load();
          }}
        >
          Повторить
        </Button>
      )}
    </Card>
  );
}

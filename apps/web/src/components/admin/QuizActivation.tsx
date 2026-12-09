'use client';

import { Button, Card, Switch, Text } from '@radix-ui/themes';
import type { AdminActivationResponse } from '@work-quiz/shared';
import { useCallback, useEffect, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { adminRequest, ApiError } from '@/lib/api-client';

export interface QuizActivationProps {
  onSessionExpired: () => void;
}

export function QuizActivation({ onSessionExpired }: QuizActivationProps) {
  const [active, setActive] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError('');
      try {
        const result = await adminRequest<AdminActivationResponse>('/activation', { signal });
        if (!signal?.aborted) setActive(result.active);
      } catch (reason) {
        if (signal?.aborted) return;
        if (reason instanceof ApiError && reason.status === 401) {
          onSessionExpired();
          return;
        }
        setError(
          reason instanceof Error && reason.message
            ? reason.message
            : 'Не удалось проверить доступность игры.',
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

  async function change(next: boolean): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await adminRequest<AdminActivationResponse>('/activation', {
        method: 'PUT',
        body: { active: next },
      });
      setActive(result.active);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        onSessionExpired();
        return;
      }
      setError(
        reason instanceof Error && reason.message
          ? reason.message
          : 'Не удалось изменить доступность игры.',
      );
    } finally {
      setBusy(false);
    }
  }

  let description = active ? 'Открыты лобби и общий экран.' : 'Открыт сбор вопросов.';
  if (active === null) description = error ? '' : 'Проверяем доступность игры…';
  if (busy) description = 'Сохраняем…';

  return (
    <Card className="panel admin-activation">
      <label className="admin-activation-control" htmlFor="admin-activation">
        <span>
          <Text as="span" id="admin-activation-label" size="3" weight="bold">
            Активировать игру
          </Text>
          <Text
            as="span"
            id="admin-activation-status"
            className="admin-activation-status"
            size="2"
            color="gray"
            role="status"
          >
            {description}
          </Text>
        </span>
        <Switch
          id="admin-activation"
          aria-labelledby="admin-activation-label"
          aria-describedby="admin-activation-status"
          size="3"
          checked={active === true}
          onCheckedChange={next => {
            void change(next);
          }}
          disabled={active === null || busy}
        />
      </label>
      <ErrorMessage>{error}</ErrorMessage>
      {active === null && error && (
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

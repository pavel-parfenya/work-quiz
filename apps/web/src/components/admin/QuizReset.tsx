'use client';

import { AlertDialog, Button, Flex, RadioCards, Text } from '@radix-ui/themes';
import type { AdminActivationResponse, AdminResetMode } from '@work-quiz/shared';
import { useEffect, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { adminRequest } from '@/lib/api-client';

function isResetMode(value: string): value is AdminResetMode {
  return value === 'restart' || value === 'clear';
}

export interface ResetRequestPayload {
  readonly sessionId: string;
  readonly mode: AdminResetMode;
}

export interface QuizResetProps {
  reset: (body: ResetRequestPayload) => Promise<void>;
}

export function QuizReset({ reset }: QuizResetProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AdminResetMode>('restart');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    adminRequest<AdminActivationResponse>('/activation')
      .then(result => {
        if (active) setSessionId(result.sessionId);
      })
      .catch(() => {
        if (active) setError('Не удалось проверить состояние игры. Открой сброс ещё раз.');
      });
    return () => {
      active = false;
    };
  }, [open]);

  async function confirm(): Promise<void> {
    if (!sessionId || busy) return;
    setBusy(true);
    setError('');
    try {
      await reset({ sessionId, mode });
      setNotice(
        mode === 'clear' ? 'Квиз сброшен, вопросы удалены.' : 'Квиз сброшен. Лобби очищено.',
      );
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сбросить квиз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AlertDialog.Root
        open={open}
        onOpenChange={next => {
          if (busy) return;
          if (next) {
            setMode('restart');
            setSessionId(null);
            setError('');
            setNotice('');
          }
          setOpen(next);
        }}
      >
        <AlertDialog.Trigger>
          <Button type="button" variant="surface" color="gray" radius="large">
            Сбросить квиз
          </Button>
        </AlertDialog.Trigger>
        <AlertDialog.Content className="admin-reset">
          <AlertDialog.Title>Сбросить квиз?</AlertDialog.Title>
          <AlertDialog.Description size="2">Игроки, ответы и счёт сбросятся.</AlertDialog.Description>
          <RadioCards.Root
            columns="1"
            gap="2"
            my="3"
            value={mode}
            onValueChange={next => {
              if (isResetMode(next)) setMode(next);
            }}
            disabled={busy}
            aria-label="Вариант сброса"
          >
            <RadioCards.Item value="restart">
              <Flex direction="column" gap="1">
                <Text weight="bold">Начать заново</Text>
                <Text size="2" color="gray">
                  Использовать текущие вопросы в новой игре.
                </Text>
              </Flex>
            </RadioCards.Item>
            <RadioCards.Item value="clear">
              <Flex direction="column" gap="1">
                <Text weight="bold">Полный сброс</Text>
                <Text size="2" color="gray">
                  Удалить все вопросы вместе с вложениями.
                </Text>
              </Flex>
            </RadioCards.Item>
          </RadioCards.Root>
          <ErrorMessage>{error}</ErrorMessage>
          {!sessionId && !error && (
            <Text as="p" size="2" color="gray" role="status">
              Проверяем состояние игры…
            </Text>
          )}
          <Flex gap="2" mt="4" justify="end" wrap="wrap">
            <AlertDialog.Cancel>
              <Button type="button" variant="soft" color="gray" disabled={busy}>
                Отмена
              </Button>
            </AlertDialog.Cancel>
            <Button
              type="button"
              color={mode === 'clear' ? 'red' : undefined}
              onClick={() => {
                void confirm();
              }}
              disabled={!sessionId || busy}
            >
              {busy ? 'Сбрасываем…' : mode === 'clear' ? 'Удалить и начать заново' : 'Начать заново'}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
      {notice && (
        <Text as="p" className="admin-reset-notice" m="0" size="2" color="green" role="status">
          {notice}
        </Text>
      )}
    </>
  );
}

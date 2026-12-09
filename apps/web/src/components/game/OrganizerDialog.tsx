'use client';

import { Button, Dialog, Text, TextField } from '@radix-ui/themes';
import type { GameStateView } from '@work-quiz/shared';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';

export interface OrganizerDialogProps {
  reset?: boolean;
  pause?: boolean;
  state: GameStateView;
  pending: boolean;
  submit: (path: string, data?: unknown) => Promise<boolean>;
}

export function OrganizerDialog({
  reset = false,
  pause = false,
  state,
  pending,
  submit,
}: OrganizerDialogProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const action = pause ? 'pause' : reset ? 'reset' : 'start';
  const codeId = action === 'start' ? 'host-code' : `${action}-code`;
  const paused = state.pausedAt != null;
  const title = pause ? (paused ? 'Продолжить' : 'Пауза') : reset ? 'Начать заново' : 'Управление игрой';

  async function send(code?: string): Promise<void> {
    setError('');
    try {
      const data = {
        ...(code !== undefined && { code }),
        sessionId: state.sessionId,
        ...(pause && { paused: !paused }),
      };
      if (await submit(`/${action}`, data)) setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось выполнить действие.');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending) return;
    const rawCode = new FormData(event.currentTarget).get('code');
    void send(typeof rawCode === 'string' ? rawCode : '');
  }

  if (pause && state.canControl) {
    return (
      <>
        <Button
          type="button"
          size="2"
          variant="surface"
          radius="large"
          disabled={pending}
          onClick={() => {
            void send();
          }}
        >
          {title}
        </Button>
        {error && (
          <Text size="1" role="alert">
            {error}
          </Text>
        )}
      </>
    );
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={next => {
        setOpen(next);
        setError('');
      }}
    >
      <Dialog.Trigger>
        <Button type="button" className="organizer-trigger" variant="soft" radius="large">
          {title}
        </Button>
      </Dialog.Trigger>
      <Dialog.Content className="organizer-dialog" {...(!reset && { 'aria-describedby': undefined })}>
        <div className="organizer-heading">
          <Dialog.Title as="h2" size="5" mb="0">
            {title}
          </Dialog.Title>
          <Dialog.Close>
            <Button type="button" variant="surface" color="gray" radius="large">
              Закрыть
            </Button>
          </Dialog.Close>
        </div>
        <form id={`${action}-form`} onSubmit={handleSubmit}>
          {reset && (
            <Dialog.Description size="2" color="gray">
              Откроется пустое лобби. Игроки, ответы и счёт сбросятся. В новой игре можно использовать
              сохранённые вопросы.
            </Dialog.Description>
          )}
          <Text as="label" size="2" weight="medium" htmlFor={codeId}>
            Код организатора
          </Text>
          <TextField.Root
            className="organizer-code"
            radius="large"
            id={codeId}
            name="code"
            type="password"
            maxLength={128}
            autoComplete="off"
            required
          />
          <ErrorMessage id={`${action}-error`}>{error}</ErrorMessage>
          <Button
            type="submit"
            className="game-submit"
            radius="large"
            color={reset ? 'red' : undefined}
            disabled={pending || (action === 'start' && !state.players.length)}
          >
            {pause ? title : reset ? 'Сбросить и открыть лобби' : 'Начать игру'}
          </Button>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

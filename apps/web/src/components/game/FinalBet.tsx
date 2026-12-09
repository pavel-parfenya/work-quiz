'use client';

import { Badge, Button, Card, Flex, Heading, RadioCards, Text, TextField } from '@radix-ui/themes';
import {
  centsPerPoint,
  isRouletteColor,
  rouletteColors,
  type FinalBetChoice,
  type FinalBetView,
  type RouletteColor,
} from '@work-quiz/shared';
import { useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { useSeconds } from '@/hooks/use-seconds';
import { formatScore } from '@/lib/format-score';
import type { GameSnapshot } from '@/lib/game-clock';

const ROULETTE_COLOR_OPTIONS: ReadonlyArray<readonly [RouletteColor, string]> = [
  ['red', rouletteColors.red],
  ['black', rouletteColors.black],
  ['zero', rouletteColors.zero],
];

export interface FinalBetProps {
  snapshot: GameSnapshot;
  finalBet: FinalBetView;
  screen: boolean;
  pending: boolean;
  submit: (path: string, data?: unknown) => Promise<boolean>;
}

export function FinalBet({ snapshot, finalBet, screen, pending, submit }: FinalBetProps) {
  const { player, sessionId, pausedAt } = snapshot.state;
  const { choice, responded, eligible } = finalBet;
  const balance = screen || !player ? 0 : Math.round(player.score * centsPerPoint);
  const canBet = !screen && balance > 0 && choice === undefined;
  const seconds = useSeconds(snapshot);
  const disabled = pending || pausedAt != null || !seconds;
  const [color, setColor] = useState<RouletteColor | ''>('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const cents = Math.round(Number(amount) * 100);

  async function send(bet: FinalBetChoice | null): Promise<void> {
    if (disabled) return;
    setError('');
    try {
      await submit('/final-bet', { sessionId, bet });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сделать ставку.');
    }
  }

  return (
    <Card asChild className="question-card">
      <section className="viewport-panel final-bet" aria-labelledby="final-bet-title">
        <div className="round-heading">
          <Badge variant="surface" color="gray" size="2">
            Сделали выбор {responded} из {eligible}
          </Badge>
          <Badge className="timer" size="2" radius="large">
            Осталось <b>{seconds} с</b>
          </Badge>
        </div>
        <Heading as="h1" id="final-bet-title">
          Финальная рулетка
        </Heading>
        <Text as="p" size="2">
          Угадаешь цвет — получишь двойную ставку. При промахе ставка сгорает.
        </Text>
        {canBet && player ? (
          <form
            onSubmit={event => {
              event.preventDefault();
              if (!color) return;
              void send({ color, cents });
            }}
          >
            <fieldset disabled={disabled}>
              <legend>Выбери цвет</legend>
              <RadioCards.Root
                className="final-bet-colors"
                columns="3"
                gap="2"
                size="1"
                aria-label="Цвет ставки"
                value={color}
                onValueChange={next => {
                  if (isRouletteColor(next)) setColor(next);
                }}
                disabled={disabled}
              >
                {ROULETTE_COLOR_OPTIONS.map(([value, name]) => (
                  <RadioCards.Item key={value} value={value} data-roulette-color={value}>
                    {name}
                  </RadioCards.Item>
                ))}
              </RadioCards.Root>
              <Text as="label" size="2" weight="medium" htmlFor="final-bet-amount">
                Ставка ($)
              </Text>
              <TextField.Root
                id="final-bet-amount"
                type="number"
                inputMode="decimal"
                min="0.01"
                max={balance / 100}
                step="0.01"
                required
                value={amount}
                onChange={event => setAmount(event.target.value)}
              />
              <Text as="p" size="2" color="gray">
                Доступно {formatScore(player.score)}
              </Text>
              <ErrorMessage>{error}</ErrorMessage>
              <Flex gap="2" wrap="wrap">
                <Button type="submit" disabled={disabled || !color || cents <= 0 || cents > balance}>
                  Сделать ставку
                </Button>
                <Button
                  type="button"
                  variant="soft"
                  onClick={() => {
                    void send(null);
                  }}
                  disabled={disabled}
                >
                  Пропустить
                </Button>
              </Flex>
            </fieldset>
          </form>
        ) : (
          <Text as="p" size="2" role="status">
            {screen
              ? 'Игроки делают ставки на своих устройствах.'
              : choice
                ? `Ставка принята · ${rouletteColors[choice.color]} · ${formatScore(choice.cents / centsPerPoint)}`
                : choice === null
                  ? 'Ты пропустил этот раунд.'
                  : 'У тебя нет баланса для ставки.'}
          </Text>
        )}
      </section>
    </Card>
  );
}

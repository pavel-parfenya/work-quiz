import { leaderboardTimeMs, playerVoteTimeMs, rouletteTimeMs } from '@work-quiz/shared';
import type { GameState } from '../game.types';
import { balanceInCents, centsToScoreUnits } from './scoring.rules';

interface RaceEventDefinition {
  readonly title: string;
  readonly description: string;
  readonly discountPercent?: number;
  readonly cents?: number;
  readonly target?: 'random' | 'last';
}

export type RaceEventId =
  | 'bitcoin'
  | 'layoff'
  | 'bonus'
  | 'santa'
  | 'comeback'
  | 'gifts'
  | 'fanFavorite';

export const RACE_EVENTS: Record<RaceEventId, RaceEventDefinition> = {
  bitcoin: { title: 'Биткоин упал', description: 'У всех игроков −10% от баланса', discountPercent: 10 },
  layoff: { title: 'Сокращение', description: 'Случайный игрок теряет до $100', cents: -10_000, target: 'random' },
  bonus: { title: 'Новогодняя премия', description: '+$50 каждому игроку', cents: 5_000 },
  santa: { title: 'Тайный Санта', description: '+$150 случайному игроку', cents: 15_000, target: 'random' },
  comeback: { title: 'Второе дыхание', description: '+$100 игрокам на последнем месте', cents: 10_000, target: 'last' },
  gifts: { title: 'Подарки подорожали', description: 'Каждый игрок теряет до $25', cents: -2_500 },
  fanFavorite: { title: 'Приз зрительских симпатий', description: 'Победитель получает +$50', cents: 5_000 },
};

const ALL_EVENT_IDS: readonly RaceEventId[] = [
  'bitcoin',
  'layoff',
  'bonus',
  'santa',
  'comeback',
  'gifts',
  'fanFavorite',
];

function isRaceEventId(value: string): value is RaceEventId {
  return ALL_EVENT_IDS.some(id => id === value);
}

export function showEventResult(game: GameState, time: number): void {
  game.phase = 'event';
  game.deadline = time + leaderboardTimeMs;
}

export function finishRoulette(game: GameState, time: number): void {
  const roulette = game.event?.roulette;
  if (!game.event || !roulette) return;
  const player = game.players[roulette.candidates[roulette.winner]];
  if (player) {
    player.score = Math.max(0, player.score + centsToScoreUnits(roulette.cents));
    game.event.playerName = player.name;
  }
  delete game.event.roulette;
  showEventResult(game, time);
}

export function openRoulette(
  game: GameState,
  time: number,
  candidates: number[],
  winner: number,
  cents: number,
): void {
  if (!game.event) return;
  game.event.roulette = { candidates, winner, cents };
  if (candidates.length === 1) {
    finishRoulette(game, time);
    return;
  }
  game.phase = 'roulette';
  game.deadline = time + rouletteTimeMs;
}

export function openEvent(
  game: GameState,
  roundNumber: number,
  randomIndex: (limit: number) => number,
): void {
  const remaining = game.remainingEvents?.length
    ? game.remainingEvents
    : ALL_EVENT_IDS.filter(id => id !== 'fanFavorite' || game.players.length > 1);
  const [picked] = remaining.splice(randomIndex(remaining.length), 1);
  const eventId: RaceEventId = picked && isRaceEventId(picked) ? picked : 'bonus';
  const { title, description, discountPercent, cents, target } = RACE_EVENTS[eventId];
  const previousBalances = game.players.map(player => balanceInCents(player.score));
  const randomPlayerIndex = target === 'random' ? randomIndex(game.players.length) : null;
  const currentDeadline = game.deadline ?? 0;

  game.event = { title, description, playerName: null, previousBalances };
  game.remainingEvents = remaining;
  game.nextEventRound = roundNumber + 2 + randomIndex(2);

  if (eventId === 'fanFavorite') {
    game.event.votes = {};
    game.phase = 'player-vote';
    game.deadline = currentDeadline + playerVoteTimeMs;
    return;
  }

  if (randomPlayerIndex !== null && cents !== undefined) {
    openRoulette(
      game,
      currentDeadline,
      game.players.map((_, index) => index),
      randomPlayerIndex,
      cents,
    );
    return;
  }

  const lowestBalance = Math.min(...previousBalances);
  game.players.forEach((player, index) => {
    const balance = previousBalances[index];
    if (target === 'last' && balance !== lowestBalance) return;
    const change = cents ?? -Math.round((balance * (discountPercent ?? 0)) / 100);
    player.score = Math.max(0, player.score + centsToScoreUnits(change));
  });
  showEventResult(game, currentDeadline);
}

export function finishPlayerVote(
  game: GameState,
  time: number,
  randomIndex: (limit: number) => number,
): void {
  if (!game.event) return;
  const totals = game.players.map(() => 0);
  for (const index of Object.values(game.event.votes ?? {})) {
    if (totals[index] !== undefined) totals[index] += 1;
  }
  const mostVotes = totals.length ? Math.max(...totals) : 0;
  if (mostVotes > 0) {
    const finalists = totals.flatMap((total, index) => (total === mostVotes ? [index] : []));
    const winner = finalists.length === 1 ? 0 : randomIndex(finalists.length);
    openRoulette(game, time, finalists, winner, RACE_EVENTS.fanFavorite.cents ?? 5_000);
    return;
  }
  game.event.description = 'Никто не проголосовал';
  showEventResult(game, time);
}

import { Injectable } from '@nestjs/common';
import { isRouletteColor, type FinalBetChoice, type GameStateView } from '@work-quiz/shared';
import { QuizHttpError } from '../common/http-error';
import {
  findPlayerByToken,
  getRoundPhotos,
  isCurrentPhotoVote,
  type GameState,
} from './game.types';
import { GameStoreService } from './game-store.service';
import { finishPlayerVote } from './rules/events.rules';
import { balanceInCents, canPlayerBet } from './rules/scoring.rules';
import { closeFinalBets, revealRound } from './rules/state-machine.rules';
import { buildGameView } from './rules/view.mapper';

export interface PhotoVoteInput {
  sessionId: unknown;
  questionId: unknown;
  index: unknown;
}

export interface PlayerVoteInput {
  sessionId?: string | null;
  roundIndex: unknown;
  index: unknown;
}

export interface FinalBetInput {
  sessionId?: string | null;
  bet: { color?: unknown; cents?: unknown } | null;
}

function requireRunningGame(game: GameState): void {
  if (game.pausedAt != null) {
    throw new QuizHttpError('Игра на паузе. Дождись продолжения.', 409);
  }
}

@Injectable()
export class GameVotingService {
  constructor(private readonly store: GameStoreService) {}

  voteForPhoto({ sessionId, questionId, index }: PhotoVoteInput, token: string): Promise<GameStateView> {
    return this.store.runWhenActive(async (game, time) => {
      const player = findPlayerByToken(game, token);
      if (!player) throw new QuizHttpError('Голосовать могут участники игры.', 403);
      if (
        typeof sessionId !== 'string' ||
        typeof questionId !== 'string' ||
        !isCurrentPhotoVote(game, sessionId, questionId)
      ) {
        throw new QuizHttpError('Голосование уже закрыто.', 409);
      }
      if (
        typeof index !== 'number' ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= getRoundPhotos(game).length
      ) {
        throw new QuizHttpError('Выбери один из фотоответов.');
      }
      const votes = game.photoVotes ?? {};
      if (votes[player.id] === index) return buildGameView(game, time, token);
      if (game.phase !== 'photo-vote') throw new QuizHttpError('Голосование уже закрыто.', 409);
      if (Object.hasOwn(votes, player.id)) throw new QuizHttpError('Твой голос уже принят.', 409);
      requireRunningGame(game);

      const next = structuredClone(game);
      next.photoVotes ??= {};
      next.photoVotes[player.id] = index;
      if (Object.keys(next.photoVotes).length === next.players.length) revealRound(next, time);
      await this.store.save(next);
      return buildGameView(next, time, token);
    });
  }

  voteForPlayer({ sessionId, roundIndex, index }: PlayerVoteInput, token: string): Promise<GameStateView> {
    return this.store.runWhenActive(async (game, time) => {
      const player = findPlayerByToken(game, token);
      if (!player) throw new QuizHttpError('Голосовать могут участники игры.', 403);
      const votes = game.event?.votes;
      if (
        !votes ||
        (game.sessionId ?? null) !== (sessionId ?? null) ||
        game.questionIndex + 1 !== roundIndex
      ) {
        throw new QuizHttpError('Голосование уже закрыто.', 409);
      }
      if (
        typeof index !== 'number' ||
        !Number.isInteger(index) ||
        !game.players[index] ||
        game.players[index] === player
      ) {
        throw new QuizHttpError('Выбери другого игрока.');
      }
      if (votes[player.id] === index) return buildGameView(game, time, token);
      if (game.phase !== 'player-vote') throw new QuizHttpError('Голосование уже закрыто.', 409);
      if (Object.hasOwn(votes, player.id)) throw new QuizHttpError('Твой голос уже принят.', 409);
      requireRunningGame(game);

      const next = structuredClone(game);
      if (next.event?.votes) {
        next.event.votes[player.id] = index;
        if (Object.keys(next.event.votes).length === next.players.length) {
          finishPlayerVote(next, time, limit => this.store.randomIndex(limit));
        }
      }
      await this.store.save(next);
      return buildGameView(next, time, token);
    });
  }

  placeFinalBet({ sessionId, bet }: FinalBetInput, token: string): Promise<GameStateView> {
    return this.store.runWhenActive(async (game, time) => {
      const player = findPlayerByToken(game, token);
      if (!player) throw new QuizHttpError('Ставки доступны участникам игры.', 403);
      if ((sessionId ?? null) !== (game.sessionId ?? null) || !game.finalBets) {
        throw new QuizHttpError('Приём ставок закрыт.', 409);
      }
      if (Object.hasOwn(game.finalBets, player.id)) {
        const previous = game.finalBets[player.id];
        const sameChoice =
          previous === null
            ? bet === null
            : bet !== null && previous.color === bet.color && previous.cents === bet.cents;
        if (sameChoice) return buildGameView(game, time, token);
        throw new QuizHttpError('Твой выбор уже принят.', 409);
      }
      if (game.phase !== 'final-bet') throw new QuizHttpError('Приём ставок закрыт.', 409);
      requireRunningGame(game);
      if (!canPlayerBet(player)) throw new QuizHttpError('У тебя нет баланса для ставки.', 409);

      let validatedBet: FinalBetChoice | null = null;
      if (bet !== null) {
        if (
          !isRouletteColor(bet.color) ||
          typeof bet.cents !== 'number' ||
          !Number.isSafeInteger(bet.cents) ||
          bet.cents <= 0 ||
          bet.cents > balanceInCents(player.score)
        ) {
          throw new QuizHttpError('Выбери цвет и укажи ставку в пределах своего баланса.');
        }
        validatedBet = { color: bet.color, cents: bet.cents };
      }

      const next = structuredClone(game);
      next.finalBets ??= {};
      next.finalBets[player.id] = validatedBet;
      if (Object.keys(next.finalBets).length === next.players.filter(canPlayerBet).length) {
        closeFinalBets(next, time, limit => this.store.randomIndex(limit));
      }
      await this.store.save(next);
      return buildGameView(next, time, token);
    });
  }
}

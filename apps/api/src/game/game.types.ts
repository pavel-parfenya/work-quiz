import { randomUUID } from 'node:crypto';
import type {
  AdminResetMode,
  FinalBetChoice,
  GamePhase,
  PublicQuestion,
} from '@work-quiz/shared';

export interface PlayerRecord {
  id: string;
  token: string;
  name: string;
  score: number;
  reportedScore?: number;
  hasPhoto?: boolean;
  mascot?: string;
}

export interface RouletteEventState {
  candidates: number[];
  winner: number;
  cents: number;
}

export interface ActiveEventState {
  title: string;
  description: string;
  playerName: string | null;
  previousBalances: number[];
  votes?: Record<string, number>;
  roulette?: RouletteEventState;
}

export type StoredPlayerAnswer = number[] | string | true;

export interface GameState {
  sessionId?: string | null;
  revision?: number;
  active?: boolean;
  phase: GamePhase;
  players: PlayerRecord[];
  questions: PublicQuestion[];
  questionIndex: number;
  deadline: number | null;
  openedAt?: number;
  revealedAt?: number;
  finishedAt?: number;
  pausedAt?: number;
  pausedForInactivity?: boolean;
  resetPending?: AdminResetMode;
  answers: Record<string, StoredPlayerAnswer>;
  photoAnswers?: Record<string, Record<string, string>>;
  photoVotes?: Record<string, number>;
  event?: ActiveEventState;
  remainingEvents?: string[];
  nextEventRound?: number;
  finalBets?: Record<string, FinalBetChoice | null>;
  finalPocket?: number;
}

export function createEmptyLobby(): GameState {
  return {
    sessionId: randomUUID(),
    phase: 'lobby',
    players: [],
    questions: [],
    questionIndex: -1,
    deadline: null,
    answers: {},
  };
}

export function getRoundPhotos(game: GameState): string[] {
  const questionId = game.questions[game.questionIndex]?.id;
  if (!questionId) return [];
  return Object.values(game.photoAnswers?.[questionId] ?? {});
}

export function isCurrentPhotoVote(game: GameState, sessionId: string, questionId: string): boolean {
  return Boolean(
    game.photoVotes &&
      game.sessionId === sessionId &&
      game.questions[game.questionIndex]?.id === questionId,
  );
}

export function findPlayerByToken(game: GameState, token?: string): PlayerRecord | undefined {
  if (!token) return undefined;
  return game.players.find(player => player.token === token);
}

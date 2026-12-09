import { centsPerPoint, type PublicQuestion } from '@work-quiz/shared';
import type { PlayerRecord, StoredPlayerAnswer } from '../game.types';

export const MAX_PLAYERS = 50;
export const UNITS_PER_POINT = 60; // All possible answer counts from 1 to 6 divide 60.

export function balanceInCents(score: number): number {
  return Math.round((score * centsPerPoint) / UNITS_PER_POINT);
}

export function centsToScoreUnits(cents: number): number {
  return (cents * UNITS_PER_POINT) / centsPerPoint;
}

export function canPlayerBet(player: PlayerRecord): boolean {
  return balanceInCents(player.score) > 0;
}

export function normalizeTextAnswer(text: string): string {
  return text.normalize().trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ru');
}

export function scoreAnswer(question: PublicQuestion, response: StoredPlayerAnswer | undefined): number {
  if (question.openAnswer?.type === 'text') {
    const reference = question.openAnswer.text ?? '';
    return typeof response === 'string' && normalizeTextAnswer(response) === normalizeTextAnswer(reference)
      ? UNITS_PER_POINT
      : 0;
  }
  if (question.openAnswer?.type === 'photo') return 0;

  const selected = Array.isArray(response) ? response : [];
  const correctCount = question.answers.filter(answer => answer.correct).length;
  if (correctCount === 0) return 0;
  const incorrectCount = question.answers.length - correctCount;
  const hits = selected.filter(index => question.answers[index]?.correct).length;
  const penalty = incorrectCount ? (selected.length - hits) * (UNITS_PER_POINT / incorrectCount) : 0;
  return Math.max(0, hits * (UNITS_PER_POINT / correctCount) - penalty);
}

export function questionImages(question: PublicQuestion): string[] {
  const candidates: Array<string | null | undefined> = [
    question.format === 'photo' ? question.media : null,
    ...question.answers.map(answer => answer.photo),
    question.backgroundPhoto,
  ];
  return candidates.filter((item): item is string => Boolean(item));
}

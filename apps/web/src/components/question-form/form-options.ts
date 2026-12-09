import type { AnswerMode, QuestionBackground, QuestionFormat } from '@work-quiz/shared';
import type { AnswerOptionType } from '@/lib/question-draft';

export const BACKGROUND_OPTIONS: ReadonlyArray<readonly [QuestionBackground, string]> = [
  ['grid', 'Клетка'],
  ['lilac', 'Лиловый'],
  ['graphite', 'Графит'],
  ['photo', 'Своё фото'],
];

export const ANSWER_TYPE_OPTIONS: ReadonlyArray<readonly [AnswerOptionType, string]> = [
  ['text', 'Текст'],
  ['photo', 'Фото'],
];

export const ANSWER_MODE_OPTIONS: ReadonlyArray<readonly [AnswerMode, string]> = [
  ['choices', 'С вариантами'],
  ['text', 'Текстом'],
  ['photo', 'Фотографией'],
];

export const QUESTION_FORMAT_OPTIONS: ReadonlyArray<readonly [QuestionFormat, string]> = [
  ['text', 'Текст'],
  ['photo', 'Фото'],
  ['video', 'Видео'],
];

export const STEP_OPTIONS: ReadonlyArray<readonly ['question' | 'answers', string]> = [
  ['question', 'Вопрос'],
  ['answers', 'Ответы'],
];

export const ANSWER_PLACEHOLDERS = ['Перенесли на январь', 'Выкатили под куранты'] as const;

export interface FieldValidation {
  readonly id: string;
  readonly message: string;
}

export function invalidFieldProps(
  id: string,
  message: string,
): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  return message ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
}

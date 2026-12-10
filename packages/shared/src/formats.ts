export interface MediaFormatConstraints {
  readonly label: string;
  readonly accept: string;
  readonly description: string;
  readonly maxBytes: number;
  readonly sourceMaxBytes?: number;
}

export type MediaFormatKey = 'photo' | 'video';
export type QuestionFormat = 'text' | 'photo' | 'video';
export type QuestionBackground = 'grid' | 'lilac' | 'graphite' | 'photo';
export type AnswerMode = 'choices' | 'text' | 'photo';
export type OpenAnswerType = 'text' | 'photo';
export type RouletteColor = 'red' | 'black' | 'zero';

export const maxPhotoSourceBytes = 30 * 1024 ** 2;

export const formats: Record<MediaFormatKey, MediaFormatConstraints> = {
  photo: {
    label: 'Фото',
    accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif',
    description: 'JPG, PNG, WebP или HEIC до 30 МБ',
    maxBytes: 5 * 1024 ** 2,
    sourceMaxBytes: maxPhotoSourceBytes,
  },
  video: {
    label: 'Видео',
    accept: 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov',
    description: 'MP4, MOV или WebM до 20 МБ',
    maxBytes: 20 * 1024 ** 2,
  },
};

export const questionFormatLabels: Record<QuestionFormat, string> = {
  text: 'Текст',
  photo: 'Фото',
  video: 'Видео',
};

export const backgroundLabels: Record<QuestionBackground, string> = {
  grid: 'Клетка',
  lilac: 'Лиловый',
  graphite: 'Графит',
  photo: 'Своё фото',
};

export const answerModeLabels: Record<AnswerMode, string> = {
  choices: 'С вариантами',
  text: 'Текстом',
  photo: 'Фотографией',
};

export const maxUploadBytes = 25 * 1024 ** 2;
export const maxAnswers = 6;
export const maxOpenAnswerLength = 160;
export const maxAuthorNameLength = 120;
export const defaultQuestionCategory = 'foundevs';
export const maxCategoryLength = 60;

export function normalizeCategoryName(value: string): string {
  return value.normalize().trim().replace(/\s+/gu, ' ');
}

export const questionBackgrounds: readonly QuestionBackground[] = ['grid', 'lilac', 'graphite', 'photo'];
export const questionFormatsList: readonly QuestionFormat[] = ['text', 'photo', 'video'];
export const answerModesList: readonly AnswerMode[] = ['choices', 'text', 'photo'];
export const maxPlayerPhotoBytes = 96 * 1024;
export const questionTimeMs = 30_000;
export const questionPrepareTimeMs = 2_500;
export const photoVoteTimeMs = 45_000;
export const playerVoteTimeMs = 25_000;
export const rouletteTimeMs = 4_800;
export const finalBetTimeMs = 30_000;
export const finalRouletteTimeMs = 8_000;
export const roulettePocketCount = 37;
export const centsPerPoint = 10_000;
export const rouletteColors: Record<RouletteColor, string> = {
  red: 'Красное',
  black: 'Чёрное',
  zero: 'Зеро',
};
export const revealTimeMs = 6_000;
export const leaderboardInterval = 3;
export const leaderboardTimeMs = 8_000;

export function rouletteColor(pocket: number): RouletteColor {
  if (pocket === 0) return 'zero';
  return pocket % 2 === 1 ? 'red' : 'black';
}

export function isQuestionFormat(value: unknown): value is QuestionFormat {
  return typeof value === 'string' && questionFormatsList.some(item => item === value);
}

export function isQuestionBackground(value: unknown): value is QuestionBackground {
  return typeof value === 'string' && questionBackgrounds.some(item => item === value);
}

export function isAnswerMode(value: unknown): value is AnswerMode {
  return typeof value === 'string' && answerModesList.some(item => item === value);
}

export function isRouletteColor(value: unknown): value is RouletteColor {
  return value === 'red' || value === 'black' || value === 'zero';
}

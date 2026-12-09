export const formats = {
  photo: {
    label: 'Фото',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    description: 'JPG, PNG или WebP до 5 МБ',
    maxBytes: 5 * 1024 ** 2,
  },
  video: {
    label: 'Видео',
    accept: 'video/mp4,video/webm,.mp4,.webm',
    description: 'MP4 или WebM до 20 МБ',
    maxBytes: 20 * 1024 ** 2,
  },
};

export const maxUploadBytes = 25 * 1024 ** 2;
export const maxAnswers = 6;
export const maxOpenAnswerLength = 160;
export const maxAuthorNameLength = 120;
export const questionBackgrounds = ['grid', 'lilac', 'graphite', 'photo'];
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
export const rouletteColors = { red: 'Красное', black: 'Чёрное', zero: 'Зеро' };
export const rouletteColor = pocket => pocket === 0 ? 'zero' : pocket % 2 === 1 ? 'red' : 'black';
export const revealTimeMs = 6_000;
export const leaderboardInterval = 3;
export const leaderboardTimeMs = 8_000;

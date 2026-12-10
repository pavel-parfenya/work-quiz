import {
  defaultQuestionCategory,
  formatVideoTimestamp,
  isQuestionBackground,
  isQuestionFormat,
  normalizeCategoryName,
  validateVideoPauseInput,
  type AnswerMode,
  type OpenAnswerType,
  type PublicQuestion,
  type QuestionBackground,
  type QuestionFormat,
} from '@work-quiz/shared';

export type AnswerOptionType = 'text' | 'photo';

export interface AnswerDraft {
  id: string;
  type: AnswerOptionType;
  value: string;
  photo: File | null;
  correct: boolean;
}

export interface QuestionDraft {
  format: QuestionFormat;
  category: string;
  text: string;
  media: File | null;
  separateAnswerMedia: boolean;
  answerMedia: File | null;
  videoDurationMs: number;
  videoPauseAt: string;
  background: QuestionBackground;
  backgroundPhoto: File | null;
  answers: AnswerDraft[];
  answerMode: AnswerMode;
  referenceText: string;
  referencePhoto: File | null;
}

export interface PreviewDraftPayload {
  format: QuestionFormat;
  text: string;
  author: string;
  media: string | null;
  answerMedia?: string | null;
  videoDurationMs: number;
  videoPauseAtMs?: number;
  background: QuestionBackground;
  backgroundPhoto: string | null;
  answers: string[];
  answerPhotos: Array<string | null>;
  multiple: boolean;
  correct: number[];
  answerMode?: OpenAnswerType;
  referenceText?: string;
  referencePhoto?: string | null;
}

export function newAnswer(id: number | string): AnswerDraft {
  return { id: String(id), type: 'text', value: '', photo: null, correct: false };
}

export function createInitialDraft(): QuestionDraft {
  return {
    format: 'text',
    category: defaultQuestionCategory,
    text: '',
    media: null,
    separateAnswerMedia: false,
    answerMedia: null,
    videoDurationMs: 0,
    videoPauseAt: '',
    background: 'grid',
    backgroundPhoto: null,
    answers: [newAnswer(1), newAnswer(2)],
    answerMode: 'choices',
    referenceText: '',
    referencePhoto: null,
  };
}

export async function savedQuestionDraft(
  question: PublicQuestion,
  loadFile: (filename: string) => Promise<File>,
): Promise<QuestionDraft> {
  const {
    format,
    category,
    text,
    media,
    answerMedia,
    background = 'grid',
    backgroundPhoto,
    videoDurationMs = 0,
    videoPauseAtMs,
    openAnswer,
  } = question;
  const load = (filename: string | null | undefined): Promise<File | null> =>
    filename ? loadFile(filename) : Promise.resolve(null);

  const [mediaFile, answerMediaFile, backgroundFile, referencePhoto, answers] = await Promise.all([
    load(media),
    format === 'photo' ? load(answerMedia) : Promise.resolve(null),
    load(backgroundPhoto),
    load(openAnswer?.photo),
    Promise.all(
      question.answers.map(async (answer, index): Promise<AnswerDraft> => ({
        id: String(index + 1),
        type: answer.photo ? 'photo' : 'text',
        value: answer.text ?? '',
        photo: await load(answer.photo),
        correct: answer.correct,
      })),
    ),
  ]);

  return {
    format,
    category: category ? normalizeCategoryName(category) || defaultQuestionCategory : defaultQuestionCategory,
    text,
    media: mediaFile,
    separateAnswerMedia: Boolean(answerMediaFile),
    answerMedia: answerMediaFile,
    background,
    backgroundPhoto: backgroundFile,
    videoDurationMs,
    videoPauseAt: videoPauseAtMs != null ? formatVideoTimestamp(videoPauseAtMs) : '',
    answers: answers.length ? answers : [newAnswer(1), newAnswer(2)],
    answerMode: openAnswer?.type ?? 'choices',
    referenceText: openAnswer?.text ?? '',
    referencePhoto,
  };
}

export function questionFormData(draft: QuestionDraft, author: string): FormData {
  const {
    format,
    category,
    text,
    media,
    separateAnswerMedia,
    answerMedia,
    videoPauseAt,
    background,
    backgroundPhoto,
    answers,
    answerMode,
    referenceText,
    referencePhoto,
  } = draft;
  const data = new FormData();
  data.set('author', author);
  data.set('format', format);
  data.set('category', normalizeCategoryName(category));
  data.set('question', text);
  data.set('background', background);
  if (format !== 'text' && media) data.set('question-media', media);
  if (format === 'photo' && separateAnswerMedia) {
    data.set('separate-answer-media', 'true');
    if (answerMedia) data.set('question-answer-media', answerMedia);
  }
  if (format === 'video' && videoPauseAt.trim()) data.set('video-pause-at', videoPauseAt.trim());
  if (background === 'photo' && backgroundPhoto) data.set('question-background', backgroundPhoto);
  if (answerMode === 'text' || answerMode === 'photo') {
    data.set('answer-mode', answerMode);
    if (answerMode === 'text') data.set('reference-text', referenceText);
    if (answerMode === 'photo' && referencePhoto) data.set('reference-photo', referencePhoto);
    return data;
  }
  for (const { id, type, value, photo, correct } of answers) {
    data.append('answer', id);
    data.set(`answer-type-${id}`, type);
    if (correct) data.append('correct', id);
    if (type === 'text') {
      data.set(`answer-text-${id}`, value);
      continue;
    }
    if (photo) data.set(`answer-photo-${id}`, photo);
  }
  return data;
}

function readStringValue(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value : '';
}

export function previewDraft(
  data: FormData,
  videoDurationMs: number,
  mediaUrl: (file: FormDataEntryValue) => string,
): PreviewDraftPayload {
  const source = (name: string): string | null => {
    const entry = data.get(name);
    return entry !== null ? mediaUrl(entry) : null;
  };
  const ids = data.getAll('answer').filter((entry): entry is string => typeof entry === 'string');
  const correct = new Set(data.getAll('correct').filter((entry): entry is string => typeof entry === 'string'));
  const rawFormat = data.get('format');
  const format: QuestionFormat = isQuestionFormat(rawFormat) ? rawFormat : 'text';
  const rawBackground = data.get('background');
  const background: QuestionBackground = isQuestionBackground(rawBackground) ? rawBackground : 'grid';
  const answerMode = data.get('answer-mode');
  const answerMedia = format === 'photo' ? source('question-answer-media') : null;
  const parsedPause =
    format === 'video'
      ? validateVideoPauseInput(readStringValue(data, 'video-pause-at'), videoDurationMs || undefined)
      : null;
  const videoPauseAtMs = parsedPause?.ok ? parsedPause.ms : undefined;

  return {
    format,
    text: readStringValue(data, 'question').trim(),
    author: readStringValue(data, 'author'),
    media: source('question-media'),
    ...(answerMedia !== null && { answerMedia }),
    videoDurationMs,
    ...(videoPauseAtMs !== undefined && { videoPauseAtMs }),
    background,
    backgroundPhoto: source('question-background'),
    answers: ids.map((id, index) => readStringValue(data, `answer-text-${id}`).trim() || `Вариант ${index + 1}`),
    answerPhotos: ids.map(id => source(`answer-photo-${id}`)),
    multiple: correct.size > 1,
    correct: ids.flatMap((id, index) => (correct.has(id) ? [index] : [])),
    ...(answerMode === 'text' && {
      answerMode,
      referenceText: readStringValue(data, 'reference-text').trim(),
    }),
    ...(answerMode === 'photo' && {
      answerMode,
      referencePhoto: source('reference-photo'),
    }),
  };
}

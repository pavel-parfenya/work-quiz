import { Injectable } from '@nestjs/common';
import {
  defaultQuestionCategory,
  formats,
  isAnswerMode,
  isQuestionBackground,
  isQuestionFormat,
  maxAnswers,
  maxCategoryLength,
  maxOpenAnswerLength,
  normalizeCategoryName,
  validateVideoPauseInput,
  type MediaFormatKey,
  type QuestionAnswerOption,
} from '@work-quiz/shared';
import { QuizHttpError } from '../common/http-error';
import { MediaService } from '../media/media.service';
import type { AttachmentFile, ParsedQuestionPayload } from './questions.repository';

function readTextField(form: FormData, name: string, maxLength: number): string {
  const value = form.get(name) ?? '';
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new QuizHttpError(`Сократите текст до ${maxLength} символов.`);
  }
  return value.trim();
}

function readCategoryField(form: FormData): string {
  const raw = form.get('category');
  if (typeof raw !== 'string') {
    throw new QuizHttpError('Укажите категорию вопроса.');
  }
  const normalized = normalizeCategoryName(raw);
  if (!normalized) {
    throw new QuizHttpError('Укажите категорию вопроса.');
  }
  if (normalized.length > maxCategoryLength) {
    throw new QuizHttpError(`Сократите название категории до ${maxCategoryLength} символов.`);
  }
  if (normalized.toLocaleLowerCase('ru') === defaultQuestionCategory.toLocaleLowerCase('ru')) {
    return defaultQuestionCategory;
  }
  return normalized;
}

function readAnswerIds(form: FormData): string[] {
  const raw = form.getAll('answer');
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !/^\d{1,5}$/.test(item)) {
      throw new QuizHttpError(`Добавьте от 2 до ${maxAnswers} вариантов ответа.`);
    }
    ids.push(item);
  }
  if (ids.length < 2 || ids.length > maxAnswers || new Set(ids).size !== ids.length) {
    throw new QuizHttpError(`Добавьте от 2 до ${maxAnswers} вариантов ответа.`);
  }
  return ids;
}

function readVideoPauseAtMs(form: FormData, videoDurationMs: number | undefined): number | undefined {
  const raw = form.get('video-pause-at');
  if (raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new QuizHttpError('Укажи время в формате ММ:СС, например 00:15.');
  }
  const parsed = validateVideoPauseInput(raw, videoDurationMs);
  if (!parsed.ok) {
    throw new QuizHttpError(parsed.error);
  }
  return parsed.ms;
}

@Injectable()
export class QuestionParserService {
  constructor(private readonly mediaService: MediaService) {}

  async parseQuestionForm(form: FormData, fileSuffix = ''): Promise<ParsedQuestionPayload> {
    const files: AttachmentFile[] = [];
    let videoDurationMs: number | undefined;

    const readAttachment = async (field: string, format: MediaFormatKey, label: string): Promise<string> => {
      const file = form.get(field);
      const { maxBytes, sourceMaxBytes, description } = formats[format];
      const acceptedMaxBytes = sourceMaxBytes ?? maxBytes;
      if (!(file instanceof File) || !file.size || file.size > acceptedMaxBytes) {
        throw new QuizHttpError(`${label}. Добавьте файл подходящего размера. ${description}.`);
      }
      const rawBytes = Buffer.from(await file.arrayBuffer());
      if (format === 'video') {
        const video = await this.mediaService.prepareVideo(rawBytes);
        const filename = `${field}${fileSuffix}.${video.extension}`;
        files.push({ filename, bytes: video.bytes });
        videoDurationMs = video.durationMs;
        return filename;
      }
      const photo = await this.mediaService.preparePhoto(
        rawBytes,
        maxBytes,
        `${label}. Проверьте формат файла. ${description}.`,
      );
      const filename = `${field}${fileSuffix}.${photo.extension}`;
      files.push({ filename, bytes: photo.bytes });
      return filename;
    };

    const rawFormat = form.get('format');
    if (!isQuestionFormat(rawFormat)) {
      throw new QuizHttpError('Выберите формат вопроса.');
    }
    const category = readCategoryField(form);
    const text = readTextField(form, 'question', 500);
    if (rawFormat === 'text' && !text) {
      throw new QuizHttpError('Напишите текст вопроса.');
    }
    const rawBackground = form.get('background') ?? 'grid';
    if (!isQuestionBackground(rawBackground)) {
      throw new QuizHttpError('Выберите фон вопроса.');
    }
    const rawAnswerMode = form.get('answer-mode') ?? 'choices';
    if (!isAnswerMode(rawAnswerMode)) {
      throw new QuizHttpError('Выберите способ ответа.');
    }

    const media = rawFormat === 'text' ? null : await readAttachment('question-media', rawFormat, 'Вопрос');
    const wantsAnswerMedia =
      rawFormat === 'photo' &&
      (form.get('separate-answer-media') === 'true' || form.has('question-answer-media'));
    const answerMedia = wantsAnswerMedia
      ? await readAttachment('question-answer-media', 'photo', 'Фото ответа')
      : undefined;
    const videoPauseAtMs = rawFormat === 'video' ? readVideoPauseAtMs(form, videoDurationMs) : undefined;
    const backgroundPhoto = rawBackground === 'photo'
      ? await readAttachment('question-background', 'photo', 'Фон вопроса')
      : null;

    const emptyAnswers: QuestionAnswerOption[] = [];
    const baseQuestion = {
      format: rawFormat,
      category,
      text,
      media,
      ...(answerMedia !== undefined && { answerMedia }),
      background: rawBackground,
      backgroundPhoto,
      answers: emptyAnswers,
      videoDurationMs,
      videoPauseAtMs,
    };

    if (rawAnswerMode === 'text') {
      const referenceText = readTextField(form, 'reference-text', maxOpenAnswerLength);
      if (!referenceText) throw new QuizHttpError('Укажите правильный ответ.');
      return {
        question: { ...baseQuestion, openAnswer: { type: 'text', text: referenceText } },
        files,
      };
    }

    if (rawAnswerMode === 'photo') {
      const photo = form.has('reference-photo')
        ? await readAttachment('reference-photo', 'photo', 'Правильный ответ')
        : null;
      return {
        question: { ...baseQuestion, openAnswer: { type: 'photo', photo } },
        files,
      };
    }

    const answerIds = readAnswerIds(form);
    const correctIds = new Set(
      form.getAll('correct').filter((value): value is string => typeof value === 'string'),
    );
    if (!correctIds.size || [...correctIds].some(id => !answerIds.includes(id))) {
      throw new QuizHttpError('Отметьте хотя бы один правильный вариант.');
    }

    const answers: QuestionAnswerOption[] = [];
    for (const [index, id] of answerIds.entries()) {
      const type = form.get(`answer-type-${id}`);
      const label = `Вариант ${index + 1}`;
      const correct = correctIds.has(id);
      if (type === 'text') {
        const answerText = readTextField(form, `answer-text-${id}`, 160);
        if (!answerText) throw new QuizHttpError(`${label}. Напишите текст ответа.`);
        answers.push({ text: answerText, correct });
        continue;
      }
      if (type === 'photo') {
        const photo = await readAttachment(`answer-photo-${id}`, 'photo', label);
        answers.push({ photo, correct });
        continue;
      }
      throw new QuizHttpError(`${label}. Выберите формат ответа.`);
    }

    return { question: { ...baseQuestion, answers }, files };
  }
}

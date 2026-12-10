import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  defaultQuestionCategory,
  normalizeCategoryName,
  type PublicQuestion,
} from '@work-quiz/shared';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { QuizHttpError } from '../common/http-error';
import { assertSafePathInside, isSafeAttachmentFilename, isUuid } from '../common/utils/validation.util';

export interface StoredQuestion extends PublicQuestion {
  ownerKey?: string;
}

export interface AttachmentFile {
  readonly filename: string;
  readonly bytes: Buffer;
}

export interface ParsedQuestionPayload {
  readonly question: Omit<StoredQuestion, 'id' | 'submittedAt'>;
  readonly files: AttachmentFile[];
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export function extractQuestionAttachments(question: PublicQuestion): string[] {
  const candidates: Array<string | null | undefined> = [
    question.media,
    question.answerMedia,
    question.backgroundPhoto,
    question.openAnswer?.photo,
    ...question.answers.map(answer => answer.photo),
  ];
  return candidates.filter(isSafeAttachmentFilename);
}

export function stripOwnerKey(question: StoredQuestion): PublicQuestion {
  const { ownerKey: _omitted, ...publicQuestion } = question;
  return publicQuestion;
}

function isStoredQuestion(value: unknown): value is StoredQuestion {
  if (typeof value !== 'object' || value === null) return false;
  return 'id' in value && typeof value.id === 'string' && 'answers' in value && Array.isArray(value.answers);
}

function resolveCategory(value: unknown): string {
  if (typeof value !== 'string') return defaultQuestionCategory;
  return normalizeCategoryName(value) || defaultQuestionCategory;
}

@Injectable()
export class QuestionsRepository implements OnModuleInit {
  private readonly logger = new Logger(QuestionsRepository.name);

  constructor(@Inject(QUIZ_CONFIG) private readonly config: QuizConfig) {}

  async onModuleInit(): Promise<void> {
    await this.backfillMissingCategories();
  }

  private get dataDirectory(): string {
    return this.config.dataDirectory;
  }

  attachmentPath(questionId: string, filename: string): string {
    return assertSafePathInside(this.dataDirectory, questionId, filename);
  }

  private async backfillMissingCategories(): Promise<void> {
    for (const entry of await this.questionDirectories()) {
      const directory = assertSafePathInside(this.dataDirectory, entry.name);
      const questionPath = join(directory, 'question.json');
      const contents = await readFile(questionPath, 'utf8').catch(error => {
        if (isEnoent(error)) return null;
        this.logger.warn(`Failed to read ${entry.name}/question.json for category migration: ${String(error)}`);
        return null;
      });
      if (contents === null) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(contents);
      } catch (error) {
        this.logger.warn(`Skipping invalid JSON in ${entry.name}/question.json: ${String(error)}`);
        continue;
      }
      if (!isStoredQuestion(parsed)) continue;
      const existingCategory = typeof parsed.category === 'string' ? normalizeCategoryName(parsed.category) : '';
      if (existingCategory) continue;
      const pending = join(directory, `.question-${randomUUID()}.json`);
      try {
        const updated: StoredQuestion = { ...parsed, category: defaultQuestionCategory };
        await writeFile(pending, JSON.stringify(updated, null, 2));
        await rename(pending, questionPath);
      } catch (error) {
        await rm(pending, { force: true }).catch(() => undefined);
        this.logger.warn(`Failed to backfill category for question ${entry.name}: ${String(error)}`);
      }
    }
  }

  async readQuestion(id: string): Promise<StoredQuestion | null> {
    if (!isUuid(id)) return null;
    const questionPath = assertSafePathInside(this.dataDirectory, id, 'question.json');
    const contents = await readFile(questionPath, 'utf8').catch(error => {
      if (isEnoent(error)) return null;
      throw error;
    });
    if (contents === null) return null;
    const parsed: unknown = JSON.parse(contents);
    if (!isStoredQuestion(parsed)) return null;
    return { ...parsed, category: resolveCategory(parsed.category) };
  }

  private async questionDirectories(): Promise<Dirent[]> {
    const entries = await readdir(this.dataDirectory, { withFileTypes: true }).catch(error => {
      if (isEnoent(error)) return [];
      throw error;
    });
    return entries.filter(entry => entry.isDirectory() && isUuid(entry.name));
  }

  async listQuestions(): Promise<StoredQuestion[]> {
    const questions: StoredQuestion[] = [];
    for (const entry of await this.questionDirectories()) {
      const question = await this.readQuestion(entry.name);
      if (question) questions.push(question);
    }
    return questions.sort((first, second) =>
      first.submittedAt.localeCompare(second.submittedAt) || first.id.localeCompare(second.id));
  }

  async saveQuestion(
    submission: ParsedQuestionPayload,
    author: string,
    ownerKey: string,
  ): Promise<string> {
    const id = randomUUID();
    await mkdir(this.dataDirectory, { recursive: true });
    const pending = await mkdtemp(join(this.dataDirectory, '.pending-'));
    try {
      for (const { filename, bytes } of submission.files) {
        await writeFile(assertSafePathInside(pending, filename), bytes);
      }
      const record: StoredQuestion = {
        id,
        submittedAt: new Date().toISOString(),
        ...submission.question,
        author,
        ownerKey,
      };
      await writeFile(join(pending, 'question.json'), JSON.stringify(record, null, 2));
      await rename(pending, assertSafePathInside(this.dataDirectory, id));
    } catch (error) {
      await rm(pending, { recursive: true, force: true });
      throw error;
    }
    return id;
  }

  async updateQuestion(previous: StoredQuestion, submission: ParsedQuestionPayload): Promise<void> {
    const { id, submittedAt, author, ownerKey } = previous;
    const directory = assertSafePathInside(this.dataDirectory, id);
    const pending = join(directory, `.question-${randomUUID()}.json`);
    const removeFiles = (filenames: string[]): Promise<void[]> =>
      Promise.all(
        filenames.map(filename =>
          rm(assertSafePathInside(directory, filename), { force: true }).catch(error => {
            this.logger.error(`Failed to remove old attachment ${filename}: ${String(error)}`);
          }),
        ),
      );

    try {
      for (const { filename, bytes } of submission.files) {
        await writeFile(assertSafePathInside(directory, filename), bytes);
      }
      const record: StoredQuestion = {
        id,
        submittedAt,
        author,
        ownerKey,
        ...submission.question,
      };
      await writeFile(pending, JSON.stringify(record, null, 2));
      // Unique filenames keep the previous version intact until its metadata is replaced.
      await rename(pending, join(directory, 'question.json'));
    } catch (error) {
      await rm(pending, { force: true }).catch(err => {
        this.logger.error(`Failed to clean up pending metadata: ${String(err)}`);
      });
      await removeFiles(submission.files.map(file => file.filename));
      throw error;
    }
    await removeFiles(extractQuestionAttachments(previous));
  }

  async deleteQuestionDirectory(id: string): Promise<void> {
    const target = assertSafePathInside(this.dataDirectory, id);
    const removed = join(this.dataDirectory, `.deleted-${randomUUID()}`);
    await rename(target, removed).catch(error => {
      if (isEnoent(error)) throw new QuizHttpError('Вопрос не найден.', 404);
      throw error;
    });
    await rm(removed, { recursive: true, force: true }).catch(error => {
      this.logger.error(`Failed to remove deleted question directory: ${String(error)}`);
    });
  }

  async clearQuestions(): Promise<void> {
    for (const entry of await this.questionDirectories()) {
      await rm(assertSafePathInside(this.dataDirectory, entry.name), { recursive: true, force: true });
    }
  }
}

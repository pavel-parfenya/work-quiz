import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  defaultQuestionCategory,
  maxCategoryLength,
  normalizeCategoryName,
} from '@work-quiz/shared';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { QuizHttpError } from '../common/http-error';

interface StoredCategories {
  categories: string[];
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function categoryKey(name: string): string {
  return name.toLocaleLowerCase('ru');
}

function isStoredCategories(value: unknown): value is StoredCategories {
  if (typeof value !== 'object' || value === null || !('categories' in value)) return false;
  return Array.isArray(value.categories) && value.categories.every(item => typeof item === 'string');
}

function mergeCategories(raw: readonly string[]): string[] {
  const result: string[] = [defaultQuestionCategory];
  const seen = new Set<string>([categoryKey(defaultQuestionCategory)]);
  for (const item of raw) {
    const normalized = normalizeCategoryName(item);
    if (!normalized || normalized.length > maxCategoryLength) continue;
    const key = categoryKey(normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

@Injectable()
export class CategoriesRepository {
  private readonly logger = new Logger(CategoriesRepository.name);
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(@Inject(QUIZ_CONFIG) private readonly config: QuizConfig) {}

  private get storagePath(): string {
    return join(this.config.dataDirectory, 'categories.json');
  }

  validateCategoryName(raw: unknown): string {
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
    if (categoryKey(normalized) === categoryKey(defaultQuestionCategory)) {
      return defaultQuestionCategory;
    }
    return normalized;
  }

  private async readStored(): Promise<string[]> {
    const contents = await readFile(this.storagePath, 'utf8').catch(error => {
      if (isEnoent(error)) return null;
      throw error;
    });
    if (contents === null) return [defaultQuestionCategory];
    try {
      const parsed: unknown = JSON.parse(contents);
      return isStoredCategories(parsed) ? mergeCategories(parsed.categories) : [defaultQuestionCategory];
    } catch (error) {
      this.logger.warn(`Ignoring corrupted categories.json: ${String(error)}`);
      return [defaultQuestionCategory];
    }
  }

  private async persist(categories: string[]): Promise<void> {
    await mkdir(this.config.dataDirectory, { recursive: true });
    const tempPath = join(this.config.dataDirectory, `.categories-${randomUUID()}.json`);
    try {
      await writeFile(tempPath, JSON.stringify({ categories }, null, 2));
      await rename(tempPath, this.storagePath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  listCategories(): Promise<string[]> {
    return this.enqueue(() => this.readStored());
  }

  ensureCategory(rawName: unknown): Promise<string> {
    const validated = this.validateCategoryName(rawName);
    return this.enqueue(async () => {
      const categories = await this.readStored();
      const targetKey = categoryKey(validated);
      const existing = categories.find(item => categoryKey(item) === targetKey);
      if (existing) return existing;
      const updated = [...categories, validated];
      await this.persist(updated);
      return validated;
    });
  }

  addCategory(rawName: unknown): Promise<{ category: string; categories: string[] }> {
    const validated = this.validateCategoryName(rawName);
    return this.enqueue(async () => {
      const categories = await this.readStored();
      const targetKey = categoryKey(validated);
      if (categories.some(item => categoryKey(item) === targetKey)) {
        throw new QuizHttpError('Такая категория уже существует.', 409);
      }
      const updated = [...categories, validated];
      await this.persist(updated);
      return { category: validated, categories: updated };
    });
  }
}

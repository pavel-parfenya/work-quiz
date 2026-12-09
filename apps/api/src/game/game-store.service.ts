import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AdminActivationResponse, AdminResetMode, GameChangeEvent, GameStateView } from '@work-quiz/shared';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { QuizHttpError } from '../common/http-error';
import { QuestionsRepository } from '../questions/questions.repository';
import { createEmptyLobby, type GameState } from './game.types';
import { advanceGame } from './rules/state-machine.rules';
import { buildGameView } from './rules/view.mapper';

export type GameChangeListener = (change: GameChangeEvent) => void;

export interface GameAvailability extends AdminActivationResponse {
  readonly open: boolean;
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function isGameState(value: unknown): value is GameState {
  if (typeof value !== 'object' || value === null) return false;
  return 'phase' in value && typeof value.phase === 'string' && 'players' in value && Array.isArray(value.players);
}

@Injectable()
export class GameStoreService implements OnModuleDestroy {
  private readonly logger = new Logger(GameStoreService.name);
  private readonly subscribers = new Set<GameChangeListener>();
  private current: GameState | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private liveClock = false;
  private advanceTimer: NodeJS.Timeout | undefined;
  private changeTimer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(QUIZ_CONFIG) private readonly config: QuizConfig,
    private readonly questionsRepository: QuestionsRepository,
  ) {}

  get dataDirectory(): string {
    return this.config.dataDirectory;
  }

  get gameFilename(): string {
    return join(this.config.dataDirectory, 'game.json');
  }

  get photosDirectory(): string {
    return join(this.config.dataDirectory, 'player-photos');
  }

  get photoAnswersDirectory(): string {
    return join(this.config.dataDirectory, 'photo-answers');
  }

  now(): number {
    return this.config.now();
  }

  randomIndex(limit: number): number {
    return this.config.randomIndex(limit);
  }

  isActive(game: GameState): boolean {
    return game.active ?? this.config.initiallyActive;
  }

  canCollect(game: GameState): boolean {
    return !this.isActive(game) || game.phase === 'lobby';
  }

  availabilityOf(game: GameState): GameAvailability {
    return {
      active: this.isActive(game),
      open: this.canCollect(game),
      sessionId: game.sessionId ?? null,
    };
  }

  useLiveClock(enabled: boolean): void {
    this.liveClock = enabled && this.config.now === Date.now;
    if (!enabled) {
      clearTimeout(this.changeTimer);
      this.changeTimer = undefined;
    }
    this.scheduleAdvance();
  }

  onModuleDestroy(): void {
    this.useLiveClock(false);
    clearTimeout(this.advanceTimer);
    this.advanceTimer = undefined;
    this.subscribers.clear();
  }

  async save(next: GameState): Promise<void> {
    const previous = this.current ?? createEmptyLobby();
    next.revision = (previous.revision ?? 0) + 1;
    const urgent =
      next.sessionId !== previous.sessionId ||
      next.phase !== previous.phase ||
      next.deadline !== previous.deadline ||
      next.pausedAt !== previous.pausedAt ||
      this.isActive(next) !== this.isActive(previous);

    await mkdir(this.config.dataDirectory, { recursive: true });
    await writeFile(`${this.gameFilename}.pending`, JSON.stringify(next), { mode: 0o600 });
    await rename(`${this.gameFilename}.pending`, this.gameFilename);
    this.current = next;

    if (urgent) {
      this.scheduleAdvance();
      this.publish(true);
      return;
    }
    if (this.subscribers.size && !this.changeTimer) {
      this.changeTimer = setTimeout(() => this.publish(false), 250);
      this.changeTimer.unref();
    }
  }

  private publish(urgent: boolean): void {
    clearTimeout(this.changeTimer);
    this.changeTimer = undefined;
    if (!this.current) return;
    const change: GameChangeEvent = this.isActive(this.current)
      ? { revision: this.current.revision ?? 0, urgent }
      : { revision: this.current.revision ?? 0, urgent, active: false };
    for (const listener of this.subscribers) {
      listener(change);
    }
  }

  private scheduleAdvance(minimumDelay = 0): void {
    clearTimeout(this.advanceTimer);
    if (
      !this.liveClock ||
      !this.current ||
      this.current.deadline == null ||
      !this.isActive(this.current) ||
      this.current.pausedAt != null
    ) {
      return;
    }
    const delay = Math.min(2 ** 31 - 1, Math.max(minimumDelay, this.current.deadline - this.config.now()));
    this.advanceTimer = setTimeout(async () => {
      try {
        await this.run(() => {});
        this.scheduleAdvance();
      } catch (error) {
        this.logger.error(`Scheduled advance failed: ${String(error)}`);
        this.scheduleAdvance(1_000);
      }
    }, delay);
    this.advanceTimer.unref();
  }

  private async finishReset(): Promise<void> {
    if (!this.current) return;
    if (this.current.resetPending === 'clear') {
      await this.questionsRepository.clearQuestions();
    }
    await rm(this.photosDirectory, { recursive: true, force: true });
    await rm(this.photoAnswersDirectory, { recursive: true, force: true });
    const next: GameState = { ...this.current };
    delete next.resetPending;
    await this.save(next);
  }

  async resetLobby(time: number, mode: AdminResetMode): Promise<GameStateView> {
    if (!this.current) throw new QuizHttpError('Состояние игры не инициализировано.', 500);
    // Persist the reset before deleting files so an interrupted cleanup can resume.
    await this.save({ ...createEmptyLobby(), active: this.isActive(this.current), resetPending: mode });
    await this.finishReset();
    return buildGameView(this.current, time);
  }

  run<T>(action: (game: GameState, time: number) => T | Promise<T>): Promise<T> {
    // Serialize state transitions in one process; switch to DB transactions before multi-replica scaling.
    const result = this.queue.then(async () => {
      if (!this.current) {
        const loaded = await readFile(this.gameFilename, 'utf8')
          .then((raw): unknown => JSON.parse(raw))
          .catch(error => {
            if (isEnoent(error)) return createEmptyLobby();
            throw error;
          });
        this.current = isGameState(loaded) ? loaded : createEmptyLobby();
        this.scheduleAdvance();
      }
      if (this.current.resetPending) {
        await this.finishReset();
      }
      const time = this.config.now();
      if (!this.isActive(this.current) && this.current.pausedAt == null && this.current.deadline != null) {
        await this.save({ ...this.current, pausedAt: time, pausedForInactivity: true });
      }
      if (
        this.isActive(this.current) &&
        this.current.pausedAt == null &&
        this.current.deadline !== null &&
        time >= this.current.deadline
      ) {
        const next = structuredClone(this.current);
        advanceGame(next, time, this.config.randomIndex);
        await this.save(next);
      }
      return action(this.current, time);
    });
    this.queue = result.catch(() => {});
    return result;
  }

  runWhenActive<T>(action: (game: GameState, time: number) => T | Promise<T>): Promise<T> {
    return this.run((game, time) => {
      if (!this.isActive(game)) throw new QuizHttpError('Игра пока недоступна.', 423);
      return action(game, time);
    });
  }

  subscribe(listener: GameChangeListener): Promise<{ revision: number; unsubscribe: () => void }> {
    return this.runWhenActive(game => {
      this.subscribers.add(listener);
      return {
        revision: game.revision ?? 0,
        unsubscribe: () => {
          this.subscribers.delete(listener);
        },
      };
    });
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  mascots,
  maxOpenAnswerLength,
  type AdminResetMode,
  type GameStateView,
  type PublicQuestion,
} from '@work-quiz/shared';
import { OrganizerAuthService } from '../auth/organizer-auth.service';
import { QuizHttpError } from '../common/http-error';
import { assertSafePathInside } from '../common/utils/validation.util';
import { MediaService } from '../media/media.service';
import { QuestionsRepository, stripOwnerKey } from '../questions/questions.repository';
import { findPlayerByToken, type GameState, type PlayerRecord } from './game.types';
import { type GameAvailability, type GameChangeListener, GameStoreService } from './game-store.service';
import { MAX_PLAYERS } from './rules/scoring.rules';
import { closeAnswers, openRound, resumeGame } from './rules/state-machine.rules';
import { buildGameView } from './rules/view.mapper';

export interface JoinInput {
  name: unknown;
  mascot?: unknown;
  photo?: Buffer;
}

export interface AnswerInput {
  questionId: unknown;
  selected?: unknown;
  responseText?: unknown;
  responsePhoto?: { bytes: Buffer; extension: string };
}

export interface PauseInput {
  code?: unknown;
  sessionId?: string | null;
  paused: unknown;
}

export interface ResetInput {
  code?: unknown;
  sessionId?: string | null;
}

function requireRunningGame(game: GameState): void {
  if (game.pausedAt != null) {
    throw new QuizHttpError('Игра на паузе. Дождись продолжения.', 409);
  }
}

@Injectable()
export class GameService {
  private readonly logger = new Logger(GameService.name);

  constructor(
    private readonly store: GameStoreService,
    private readonly questionsRepository: QuestionsRepository,
    private readonly mediaService: MediaService,
    private readonly organizerAuth: OrganizerAuthService,
  ) {}

  private playerPhotoPath(playerId: string): string {
    return assertSafePathInside(this.store.photosDirectory, `${playerId}.jpg`);
  }

  private async loadQuestionsForGame(): Promise<PublicQuestion[]> {
    const questions = (await this.questionsRepository.listQuestions()).map(stripOwnerKey);
    for (const saved of questions) {
      if (saved.format === 'video' && !saved.videoDurationMs && saved.media) {
        try {
          const mediaPath = this.questionsRepository.attachmentPath(saved.id, saved.media);
          const bytes = await readFile(mediaPath);
          saved.videoDurationMs = (await this.mediaService.inspectVideo(bytes)).durationMs;
        } catch {
          throw new QuizHttpError(`У сохранённого видеовопроса ${saved.id} не удалось прочитать ролик.`, 409);
        }
      }
    }
    return questions;
  }

  useLiveClock(enabled: boolean): void {
    this.store.useLiveClock(enabled);
  }

  availability(): Promise<GameAvailability> {
    return this.store.run(game => this.store.availabilityOf(game));
  }

  setActive(active: unknown): Promise<GameAvailability> {
    return this.store.run(async (game, time) => {
      if (typeof active !== 'boolean') throw new QuizHttpError('Выбери режим игры.');
      if (active === this.store.isActive(game)) return this.store.availabilityOf(game);
      const next: GameState = { ...game, active };
      if (!active && next.deadline != null && next.pausedAt == null) {
        next.pausedAt = time;
        next.pausedForInactivity = true;
      }
      if (active && next.pausedForInactivity) {
        resumeGame(next, time);
        delete next.pausedForInactivity;
      }
      await this.store.save(next);
      return this.store.availabilityOf(next);
    });
  }

  assertActive(): Promise<void> {
    return this.store.runWhenActive(() => {});
  }

  state(token?: string): Promise<GameStateView> {
    return this.store.runWhenActive((game, time) => buildGameView(game, time, token));
  }

  subscribe(listener: GameChangeListener): Promise<{ revision: number; unsubscribe: () => void }> {
    return this.store.subscribe(listener);
  }

  join({ name, photo, mascot }: JoinInput, token?: string): Promise<{ token: string; state: GameStateView }> {
    return this.store.runWhenActive(async (game, time) => {
      const existing = findPlayerByToken(game, token);
      if (existing && token) return { token, state: buildGameView(game, time, token) };
      if (game.phase !== 'lobby') {
        throw new QuizHttpError('Игра уже началась. Вход для новых игроков закрыт.', 409);
      }
      if (typeof name !== 'string' || name.trim().length < 2 || name.length > 32) {
        throw new QuizHttpError('Введи имя длиной от 2 до 32 символов.');
      }
      if (mascot !== undefined && (typeof mascot !== 'string' || !mascots.has(mascot))) {
        throw new QuizHttpError('Выбери маскота из списка.');
      }
      const nickname = name.trim();
      if (game.players.some(player => player.name.toLowerCase() === nickname.toLowerCase())) {
        throw new QuizHttpError('Это имя уже занято. Добавь к нему фамилию или прозвище.', 409);
      }
      if (game.players.length >= MAX_PLAYERS) {
        throw new QuizHttpError('Лобби заполнено.', 409);
      }

      const next = structuredClone(game);
      const newToken = randomBytes(32).toString('base64url');
      const newPlayer: PlayerRecord = { id: randomUUID(), token: newToken, name: nickname, score: 0 };
      if (typeof mascot === 'string') newPlayer.mascot = mascot;
      next.players.push(newPlayer);
      try {
        if (photo) {
          await mkdir(this.store.photosDirectory, { recursive: true, mode: 0o700 });
          await writeFile(this.playerPhotoPath(newPlayer.id), photo, { mode: 0o600 });
          newPlayer.hasPhoto = true;
        }
        await this.store.save(next);
      } catch (error) {
        if (photo) {
          await rm(this.playerPhotoPath(newPlayer.id), { force: true }).catch(err => {
            this.logger.error(`Failed to clean up player photo: ${String(err)}`);
          });
        }
        throw error;
      }
      return { token: newToken, state: buildGameView(next, time, newToken) };
    });
  }

  start(code: unknown): Promise<GameStateView> {
    return this.store.runWhenActive(async game => {
      this.organizerAuth.verifyHostCode(code);
      if (game.phase !== 'lobby') throw new QuizHttpError('Игра уже началась.', 409);
      if (!game.players.length) throw new QuizHttpError('Дождись хотя бы одного игрока.', 409);
      const questions = await this.loadQuestionsForGame();
      if (!questions.length) throw new QuizHttpError('Добавь хотя бы один вопрос.', 409);

      const started = this.store.now();
      const next: GameState = {
        ...game,
        questions,
        questionIndex: 0,
        nextEventRound: 2 + this.store.randomIndex(2),
      };
      openRound(next, started);
      await this.store.save(next);
      return buildGameView(next, started);
    });
  }

  setPaused({ code, sessionId, paused }: PauseInput, organizerSession: string | null | undefined): Promise<GameStateView> {
    return this.store.runWhenActive(async (game, time) => {
      if (organizerSession === undefined || organizerSession !== (game.sessionId ?? null)) {
        this.organizerAuth.verifyHostCode(code);
      }
      if (typeof paused !== 'boolean') throw new QuizHttpError('Выбери действие с игрой.');
      if ((sessionId ?? null) !== (game.sessionId ?? null) || game.deadline === null) {
        throw new QuizHttpError('Управлять паузой можно только в текущей игре.', 409);
      }
      if (paused === (game.pausedAt != null)) return buildGameView(game, time);

      const next: GameState = { ...game };
      if (paused) next.pausedAt = time;
      else resumeGame(next, time);
      await this.store.save(next);
      return buildGameView(next, time);
    });
  }

  reset({ code, sessionId }: ResetInput): Promise<GameStateView> {
    return this.store.runWhenActive(async (game, time) => {
      this.organizerAuth.verifyHostCode(code);
      if (game.phase !== 'finished' || (sessionId ?? null) !== (game.sessionId ?? null)) {
        throw new QuizHttpError('Начать заново можно с экрана итогов текущей игры.', 409);
      }
      return this.store.resetLobby(time, 'restart');
    });
  }

  adminReset(sessionId: string | null, mode: AdminResetMode): Promise<GameStateView> {
    return this.store.run((game, time) => {
      if (sessionId !== (game.sessionId ?? null)) {
        throw new QuizHttpError('Игра уже изменилась. Открой сброс ещё раз.', 409);
      }
      return this.store.resetLobby(time, mode);
    });
  }

  private applyPlayerAnswer(
    next: GameState,
    question: PublicQuestion,
    playerId: string,
    input: AnswerInput,
  ): string | undefined {
    if (question.openAnswer?.type === 'text') {
      const { responseText } = input;
      if (typeof responseText !== 'string' || responseText.length > maxOpenAnswerLength || !responseText.trim()) {
        throw new QuizHttpError(`Введи ответ длиной от 1 до ${maxOpenAnswerLength} символов.`);
      }
      next.answers[playerId] = responseText.trim().toWellFormed();
      return undefined;
    }

    if (question.openAnswer?.type === 'photo') {
      if (!input.responsePhoto) throw new QuizHttpError('Прикрепи фото в качестве ответа.');
      const filename = `${question.id}-${playerId}.${input.responsePhoto.extension}`;
      next.photoAnswers ??= {};
      next.photoAnswers[question.id] ??= {};
      next.photoAnswers[question.id][playerId] = filename;
      next.answers[playerId] = true;
      return filename;
    }

    const { selected } = input;
    const multiple = question.answers.filter(entry => entry.correct).length > 1;
    const validSelection =
      Array.isArray(selected) &&
      selected.length > 0 &&
      (multiple || selected.length === 1) &&
      selected.length <= question.answers.length &&
      new Set(selected).size === selected.length &&
      selected.every((index): index is number =>
        typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < question.answers.length,
      );
    if (!validSelection) {
      throw new QuizHttpError('Выбери подходящий вариант ответа.');
    }
    next.answers[playerId] = selected;
    return undefined;
  }

  answer(input: AnswerInput, token: string): Promise<GameStateView> {
    return this.store.runWhenActive(async (game, time) => {
      const player = findPlayerByToken(game, token);
      if (!player) throw new QuizHttpError('Для ответа нужно войти в лобби до начала игры.', 403);
      const question = game.questions[game.questionIndex];
      if (!question || question.id !== input.questionId) throw new QuizHttpError('Этот вопрос уже закрыт.', 409);
      if (Object.hasOwn(game.answers, player.id)) return buildGameView(game, time, token);
      if (game.phase !== 'question') throw new QuizHttpError('Время на ответ вышло.', 409);
      requireRunningGame(game);

      const next = structuredClone(game);
      const filename = this.applyPlayerAnswer(next, question, player.id, input);

      try {
        if (filename && input.responsePhoto) {
          await mkdir(this.store.photoAnswersDirectory, { recursive: true, mode: 0o700 });
          await writeFile(join(this.store.photoAnswersDirectory, filename), input.responsePhoto.bytes, { mode: 0o600 });
        }
        if (Object.keys(next.answers).length === next.players.length) closeAnswers(next, time);
        await this.store.save(next);
      } catch (error) {
        if (filename) {
          await rm(join(this.store.photoAnswersDirectory, filename), { force: true }).catch(err => {
            this.logger.error(`Failed to remove failed photo answer: ${String(err)}`);
          });
        }
        throw error;
      }
      return buildGameView(next, time, token);
    });
  }
}

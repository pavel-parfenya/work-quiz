import { Injectable } from '@nestjs/common';
import type { PhotoAnswerArchiveItem, PublicQuestion } from '@work-quiz/shared';
import { OrganizerAuthService } from '../auth/organizer-auth.service';
import { QuizHttpError } from '../common/http-error';
import { assertSafePathInside } from '../common/utils/validation.util';
import {
  QuestionsRepository,
  stripOwnerKey,
  type StoredQuestion,
} from '../questions/questions.repository';
import {
  findPlayerByToken,
  getRoundPhotos,
  isCurrentPhotoVote,
  type GameState,
} from './game.types';
import { GameStoreService } from './game-store.service';
import { questionImages } from './rules/scoring.rules';

export interface PhotoAnswerLookupInput {
  code?: unknown;
  questionId: unknown;
  playerId: unknown;
}

function requireEditableQuestion(game: GameState, id: string): void {
  if (game.phase !== 'lobby' && game.phase !== 'finished' && game.questions.some(question => question.id === id)) {
    throw new QuizHttpError('Этот вопрос используется в текущей игре. Изменения доступны после итогов.', 409);
  }
}

@Injectable()
export class GameAssetsService {
  constructor(
    private readonly store: GameStoreService,
    private readonly questionsRepository: QuestionsRepository,
    private readonly organizerAuth: OrganizerAuthService,
  ) {}

  private async findOwnedQuestion(id: string, ownerKey?: string): Promise<StoredQuestion | null> {
    const question = await this.questionsRepository.readQuestion(id);
    if (ownerKey !== undefined && question?.ownerKey !== ownerKey) {
      throw new QuizHttpError('Вопрос не найден.', 404);
    }
    return question;
  }

  listQuestions(ownerKey?: string): Promise<StoredQuestion[]> {
    return this.store.run(async () => {
      const questions = await this.questionsRepository.listQuestions();
      return ownerKey === undefined
        ? questions
        : questions.filter(question => question.ownerKey === ownerKey);
    });
  }

  readQuestion(id: string, ownerKey?: string): Promise<PublicQuestion | null> {
    return this.store.run(async () => {
      const saved = await this.findOwnedQuestion(id, ownerKey);
      return saved ? stripOwnerKey(saved) : null;
    });
  }

  collect<T>(saveQuestion: () => Promise<T>): Promise<T> {
    return this.store.run(game => {
      if (!this.store.canCollect(game)) {
        throw new QuizHttpError('Игра уже началась. Приём вопросов закрыт.', 409);
      }
      return saveQuestion();
    });
  }

  updateQuestion(
    id: string,
    ownerKey: string | undefined,
    update: (previous: StoredQuestion) => Promise<void>,
  ): Promise<void> {
    return this.store.run(async game => {
      const question = await this.findOwnedQuestion(id, ownerKey);
      if (!question) throw new QuizHttpError('Вопрос не найден.', 404);
      requireEditableQuestion(game, id);
      await update(question);
    });
  }

  removeQuestion(id: string, ownerKey?: string): Promise<void> {
    return this.store.run(async game => {
      if (ownerKey !== undefined) await this.findOwnedQuestion(id, ownerKey);
      requireEditableQuestion(game, id);
      await this.questionsRepository.deleteQuestionDirectory(id);
    });
  }

  media(id: string, filename: string): Promise<string> {
    return this.store.runWhenActive(game => {
      const question = game.questions[game.questionIndex];
      if (game.phase === 'prepare') {
        if (question?.id !== id || !questionImages(question).includes(filename)) {
          throw new QuizHttpError('Вложение не найдено.', 404);
        }
        return this.questionsRepository.attachmentPath(id, filename);
      }
      const revealedReference =
        game.phase === 'reveal' &&
        (question?.openAnswer?.photo === filename ||
          (question?.format === 'photo' && question.answerMedia === filename));
      const isRoundAttachment =
        revealedReference ||
        question?.media === filename ||
        question?.backgroundPhoto === filename ||
        question?.answers.some(answer => answer.photo === filename);
      if (!question || question.id !== id || !isRoundAttachment) {
        throw new QuizHttpError('Вложение не найдено.', 404);
      }
      return this.questionsRepository.attachmentPath(id, filename);
    });
  }

  playerPhoto(playerId: string): Promise<string> {
    return this.store.runWhenActive(game => {
      if (!game.players.some(player => player.id === playerId && player.hasPhoto)) {
        throw new QuizHttpError('Фото игрока не найдено.', 404);
      }
      return assertSafePathInside(this.store.photosDirectory, `${playerId}.jpg`);
    });
  }

  photoAnswers(code: unknown): Promise<PhotoAnswerArchiveItem[]> {
    return this.store.runWhenActive(game => {
      this.organizerAuth.verifyHostCode(code);
      if (game.phase !== 'finished') throw new QuizHttpError('Фотоответы доступны после игры.', 409);
      return game.questions.flatMap((question, index) =>
        game.players.flatMap(player =>
          game.photoAnswers?.[question.id]?.[player.id]
            ? [{
                questionId: question.id,
                playerId: player.id,
                playerName: player.name,
                question: question.text || `Вопрос ${index + 1}`,
              }]
            : [],
        ),
      );
    });
  }

  photoAnswer({ code, questionId, playerId }: PhotoAnswerLookupInput): Promise<string> {
    return this.store.runWhenActive(game => {
      this.organizerAuth.verifyHostCode(code);
      if (game.phase !== 'finished') throw new QuizHttpError('Фотоответы доступны после игры.', 409);
      const question = game.questions.find(entry => entry.id === questionId);
      const player = game.players.find(entry => entry.id === playerId);
      const filename = question && player ? game.photoAnswers?.[question.id]?.[player.id] : undefined;
      if (!filename) throw new QuizHttpError('Фотоответ не найден.', 404);
      return assertSafePathInside(this.store.photoAnswersDirectory, filename);
    });
  }

  votingPhoto(sessionId: string, questionId: string, index: number, token: string): Promise<string> {
    return this.store.runWhenActive(game => {
      if (!findPlayerByToken(game, token)) {
        throw new QuizHttpError('Фото доступны участникам игры.', 403);
      }
      const filename = isCurrentPhotoVote(game, sessionId, questionId)
        ? getRoundPhotos(game)[index]
        : undefined;
      if (!filename) throw new QuizHttpError('Фотоответ не найден.', 404);
      return assertSafePathInside(this.store.photoAnswersDirectory, filename);
    });
  }
}

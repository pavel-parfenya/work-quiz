import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthorQuestionSummary, PublicQuestion } from '@work-quiz/shared';
import type { AuthenticatedAuthor } from '../auth/author-auth.service';
import { CurrentAuthor, RateLimit, RequireAuthor } from '../common/decorators/auth.decorators';
import { QuizHttpError } from '../common/http-error';
import { readQuestionMultipartForm } from '../common/utils/multipart.util';
import { assertAttachmentFilename, assertUuidParam } from '../common/utils/validation.util';
import { GameAssetsService } from '../game/game-assets.service';
import { GameService } from '../game/game.service';
import { MediaService } from '../media/media.service';
import { CategoriesRepository } from './categories.repository';
import { QuestionParserService } from './question-parser.service';
import { extractQuestionAttachments, QuestionsRepository } from './questions.repository';

const AUTHOR_SIGN_IN_ERROR = 'Войди по никнейму, чтобы работать с вопросами.';
const QUESTION_SPAM_LIMIT_PER_MINUTE = 8;
const QUESTION_SPAM_WINDOW_MS = 60_000;

@RequireAuthor()
@Controller('api/questions')
export class QuestionsController {
  constructor(
    private readonly gameService: GameService,
    private readonly gameAssets: GameAssetsService,
    private readonly questionsRepository: QuestionsRepository,
    private readonly categoriesRepository: CategoriesRepository,
    private readonly parser: QuestionParserService,
    private readonly mediaService: MediaService,
  ) {}

  @Get()
  async listOwnQuestions(@CurrentAuthor() author: AuthenticatedAuthor): Promise<AuthorQuestionSummary[]> {
    const questions = await this.gameAssets.listQuestions(author.ownerKey);
    return questions.toReversed().map(({ id, text, format, category, submittedAt }) => ({
      id,
      text,
      format,
      category,
      submittedAt,
    }));
  }

  @Get(':id')
  async readOwnQuestion(
    @Param('id') id: string,
    @CurrentAuthor() author: AuthenticatedAuthor,
  ): Promise<PublicQuestion> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    const question = await this.gameAssets.readQuestion(validId, author.ownerKey);
    if (!question) throw new QuizHttpError('Вопрос не найден.', 404);
    return question;
  }

  @Get(':id/media/:filename')
  async getOwnQuestionMedia(
    @Param('id') id: string,
    @Param('filename') filename: string,
    @CurrentAuthor() author: AuthenticatedAuthor,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    const validFilename = assertAttachmentFilename(filename);
    const question = await this.gameAssets.readQuestion(validId, author.ownerKey);
    if (!question || !extractQuestionAttachments(question).includes(validFilename)) {
      throw new QuizHttpError('Вложение не найдено.', 404);
    }
    const filepath = this.questionsRepository.attachmentPath(validId, validFilename);
    await this.mediaService.sendMedia(request, response, filepath);
  }

  @RateLimit({
    keyPrefix: 'question-create',
    limit: QUESTION_SPAM_LIMIT_PER_MINUTE,
    windowMs: QUESTION_SPAM_WINDOW_MS,
    scope: 'author',
    message: 'Слишком много вопросов подряд. Можно отправлять максимум 8 вопросов в минуту.',
  })
  @Post()
  @HttpCode(201)
  async createQuestion(
    @CurrentAuthor() author: AuthenticatedAuthor,
    @Req() request: Request,
  ): Promise<{ id: string }> {
    const availability = await this.gameService.availability();
    if (!availability.open) {
      throw new QuizHttpError('Игра уже началась. Приём вопросов закрыт.', 409);
    }
    const form = await readQuestionMultipartForm(request);
    if (form.get('author') !== author.name) {
      throw new QuizHttpError(AUTHOR_SIGN_IN_ERROR, 401);
    }
    const submission = await this.parser.parseQuestionForm(form);
    const id = await this.gameAssets.collect(async () => {
      const category = await this.categoriesRepository.ensureCategory(submission.question.category);
      return this.questionsRepository.saveQuestion(
        { ...submission, question: { ...submission.question, category } },
        author.name,
        author.ownerKey,
      );
    });
    return { id };
  }

  @Put(':id')
  async updateOwnQuestion(
    @Param('id') id: string,
    @CurrentAuthor() author: AuthenticatedAuthor,
    @Req() request: Request,
  ): Promise<{ id: string }> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    const form = await readQuestionMultipartForm(request);
    if (form.get('author') !== author.name) {
      throw new QuizHttpError(AUTHOR_SIGN_IN_ERROR, 401);
    }
    const submission = await this.parser.parseQuestionForm(form, `-${randomUUID()}`);
    await this.gameAssets.updateQuestion(validId, author.ownerKey, async previous => {
      const category = await this.categoriesRepository.ensureCategory(submission.question.category);
      await this.questionsRepository.updateQuestion(previous, {
        ...submission,
        question: { ...submission.question, category },
      });
    });
    return { id: validId };
  }

  @Delete(':id')
  async deleteOwnQuestion(
    @Param('id') id: string,
    @CurrentAuthor() author: AuthenticatedAuthor,
  ): Promise<{ id: string }> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    await this.gameAssets.removeQuestion(validId, author.ownerKey);
    return { id: validId };
  }
}

import {
  Body,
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
import type {
  AdminActivationResponse,
  AdminCategoryCreateResponse,
  AdminOrganizerCodeResponse,
  AdminQuestionSummary,
  CategoriesResponse,
  PublicQuestion,
} from '@work-quiz/shared';
import { AdminAuthService } from '../auth/admin-auth.service';
import { OrganizerAuthService } from '../auth/organizer-auth.service';
import { Public, RateLimit, RequireAdmin } from '../common/decorators/auth.decorators';
import { QuizHttpError } from '../common/http-error';
import { readQuestionMultipartForm } from '../common/utils/multipart.util';
import { assertAttachmentFilename, assertUuidParam } from '../common/utils/validation.util';
import { GameAssetsService } from '../game/game-assets.service';
import { GameService } from '../game/game.service';
import { MediaService } from '../media/media.service';
import { CategoriesRepository } from '../questions/categories.repository';
import { QuestionParserService } from '../questions/question-parser.service';
import { extractQuestionAttachments, QuestionsRepository } from '../questions/questions.repository';
import { ActivationDto } from './dto/activation.dto';
import { AdminLoginDto } from './dto/admin-login.dto';
import { AdminResetDto } from './dto/admin-reset.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { OrganizerCodeSettingDto } from './dto/organizer-code-setting.dto';

@RequireAdmin()
@Controller('admin/api')
export class AdminController {
  constructor(
    private readonly adminAuth: AdminAuthService,
    private readonly organizerAuth: OrganizerAuthService,
    private readonly gameService: GameService,
    private readonly gameAssets: GameAssetsService,
    private readonly questionsRepository: QuestionsRepository,
    private readonly categoriesRepository: CategoriesRepository,
    private readonly parser: QuestionParserService,
    private readonly mediaService: MediaService,
  ) {}

  @Public()
  @RateLimit({ keyPrefix: 'admin-login', limit: 15 })
  @Post('session')
  @HttpCode(200)
  login(
    @Body() dto: AdminLoginDto,
    @Res({ passthrough: true }) response: Response,
  ): { authenticated: true } {
    const cookie = this.adminAuth.verifyCredentialsAndIssueCookie(dto.username, dto.password);
    response.setHeader('Set-Cookie', cookie);
    return { authenticated: true };
  }

  @Delete('session')
  logout(@Res({ passthrough: true }) response: Response): { authenticated: false } {
    response.setHeader('Set-Cookie', this.adminAuth.buildLogoutCookie());
    return { authenticated: false };
  }

  @Get('activation')
  async getActivation(): Promise<AdminActivationResponse> {
    const { active, sessionId } = await this.gameService.availability();
    return { active, sessionId };
  }

  @Put('activation')
  async setActivation(@Body() dto: ActivationDto): Promise<AdminActivationResponse> {
    const { active, sessionId } = await this.gameService.setActive(dto.active);
    return { active, sessionId };
  }

  @Get('organizer-code')
  getOrganizerCode(): AdminOrganizerCodeResponse {
    return { custom: this.organizerAuth.hasCustomHostCode() };
  }

  @Put('organizer-code')
  async setOrganizerCode(@Body() dto: OrganizerCodeSettingDto): Promise<AdminOrganizerCodeResponse> {
    await this.organizerAuth.updateHostCode(dto.code);
    return { custom: this.organizerAuth.hasCustomHostCode() };
  }

  @Get('categories')
  async listCategories(): Promise<CategoriesResponse> {
    const categories = await this.categoriesRepository.listCategories();
    return { categories };
  }

  @Post('categories')
  @HttpCode(201)
  createCategory(@Body() dto: CreateCategoryDto): Promise<AdminCategoryCreateResponse> {
    return this.categoriesRepository.addCategory(dto.name);
  }

  @Post('game/reset')
  @HttpCode(200)
  async resetGame(@Body() dto: AdminResetDto): Promise<{ sessionId: string | null }> {
    const { sessionId } = await this.gameService.adminReset(dto.sessionId ?? null, dto.mode);
    return { sessionId };
  }

  @Get('questions')
  async listQuestions(): Promise<AdminQuestionSummary[]> {
    const questions = await this.gameAssets.listQuestions();
    return questions.toReversed().map(({ id, text, author, format, category, submittedAt }) => ({
      id,
      text,
      author,
      format,
      category,
      submittedAt,
    }));
  }

  @Get('questions/:id')
  async readQuestion(@Param('id') id: string): Promise<PublicQuestion> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    const question = await this.gameAssets.readQuestion(validId);
    if (!question) throw new QuizHttpError('Вопрос не найден.', 404);
    return question;
  }

  @Put('questions/:id')
  async updateQuestion(@Param('id') id: string, @Req() request: Request): Promise<{ id: string }> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    const form = await readQuestionMultipartForm(request);
    const submission = await this.parser.parseQuestionForm(form, `-${randomUUID()}`);
    await this.gameAssets.updateQuestion(validId, undefined, async previous => {
      const category = await this.categoriesRepository.ensureCategory(submission.question.category);
      await this.questionsRepository.updateQuestion(previous, {
        ...submission,
        question: { ...submission.question, category },
      });
    });
    return { id: validId };
  }

  @Delete('questions/:id')
  async removeQuestion(@Param('id') id: string): Promise<{ id: string }> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    await this.gameAssets.removeQuestion(validId);
    return { id: validId };
  }

  @Get('questions/:id/media/:filename')
  async readQuestionMedia(
    @Param('id') id: string,
    @Param('filename') filename: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const validId = assertUuidParam(id, 'Вопрос не найден.');
    const validFilename = assertAttachmentFilename(filename);
    const question = await this.gameAssets.readQuestion(validId);
    if (!question) throw new QuizHttpError('Вопрос не найден.', 404);
    if (!extractQuestionAttachments(question).includes(validFilename)) {
      throw new QuizHttpError('Вложение не найдено.', 404);
    }
    const filepath = this.questionsRepository.attachmentPath(validId, validFilename);
    await this.mediaService.sendMedia(request, response, filepath);
  }
}

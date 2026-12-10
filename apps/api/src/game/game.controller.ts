import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import createQrCode from 'qrcode-generator';
import {
  formats,
  maxPlayerPhotoBytes,
  type GameChangeEvent,
  type GameStateView,
  type PhotoAnswerArchiveItem,
} from '@work-quiz/shared';
import { OrganizerAuthService } from '../auth/organizer-auth.service';
import {
  CurrentPlayerToken,
  OptionalOrganizerSession,
  OptionalPlayerToken,
  Public,
  RateLimit,
  RequirePlayer,
} from '../common/decorators/auth.decorators';
import { QuizHttpError } from '../common/http-error';
import { isMultipartRequest, readMultipartFormData } from '../common/utils/multipart.util';
import {
  assertAttachmentFilename,
  assertUuidParam,
  photoExtensionFromMagicBytes,
  resolveSafeBaseOrigin,
} from '../common/utils/validation.util';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { MediaService } from '../media/media.service';
import { FinalBetDto } from './dto/final-bet.dto';
import { OrganizerCodeDto } from './dto/organizer-code.dto';
import { PauseGameDto } from './dto/pause-game.dto';
import { PhotoAnswerLookupDto } from './dto/photo-answer-lookup.dto';
import { PhotoVoteDto } from './dto/photo-vote.dto';
import { PlayerVoteDto } from './dto/player-vote.dto';
import { ResetGameDto } from './dto/reset-game.dto';
import { GameAssetsService } from './game-assets.service';
import { type AnswerInput, GameService, type JoinInput } from './game.service';
import { GameVotingService } from './game-voting.service';

const PLAYER_COOKIE_MAX_AGE_SECONDS = 604_800;

function readJsonRecord(request: Request): Record<string, unknown> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new QuizHttpError('Отправь действие через страницу игры.');
  }
  const body: unknown = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new QuizHttpError('Не удалось прочитать запрос. Попробуй ещё раз.');
  }
  return Object.fromEntries(Object.entries(body));
}

async function parseJoinRequest(request: Request): Promise<JoinInput> {
  if (!isMultipartRequest(request)) {
    const body = readJsonRecord(request);
    return { name: body.name, mascot: body.mascot };
  }
  const sizeError = 'Фото игрока слишком большое. Попробуй другое фото.';
  const form = await readMultipartFormData(request, maxPlayerPhotoBytes + 4096, sizeError);
  const player: JoinInput = {
    name: form.get('name'),
    mascot: form.get('mascot') ?? undefined,
  };
  const file = form.get('photo');
  if (file === null) return player;
  if (!(file instanceof File) || !file.size) throw new QuizHttpError('Выбери фото ещё раз.');
  if (file.size > maxPlayerPhotoBytes) throw new QuizHttpError(sizeError, 413);
  const photo = Buffer.from(await file.arrayBuffer());
  if (photoExtensionFromMagicBytes(photo) !== 'jpg') {
    throw new QuizHttpError('Не удалось прочитать фото. Попробуй JPG или PNG.');
  }
  return { ...player, photo };
}

async function parseAnswerRequest(request: Request, mediaService: MediaService): Promise<AnswerInput> {
  if (!isMultipartRequest(request)) {
    const body = readJsonRecord(request);
    return {
      questionId: body.questionId,
      selected: body.selected,
      responseText: body.responseText,
    };
  }
  const { maxBytes, sourceMaxBytes, description } = formats.photo;
  const acceptedMaxBytes = sourceMaxBytes ?? maxBytes;
  const message = `Прикрепи фото в подходящем формате. ${description}.`;
  const form = await readMultipartFormData(request, acceptedMaxBytes + 4096, message);
  const file = form.get('photo');
  if (!(file instanceof File) || !file.size) throw new QuizHttpError(message);
  if (file.size > acceptedMaxBytes) throw new QuizHttpError(message, 413);
  const rawBytes = Buffer.from(await file.arrayBuffer());
  const { bytes, extension } = await mediaService.preparePhoto(rawBytes, maxBytes, message);
  return {
    questionId: form.get('question-id'),
    responsePhoto: { bytes, extension },
  };
}

@Controller('api/game')
export class GameController {
  constructor(
    @Inject(QUIZ_CONFIG) private readonly config: QuizConfig,
    private readonly gameService: GameService,
    private readonly gameVoting: GameVotingService,
    private readonly gameAssets: GameAssetsService,
    private readonly mediaService: MediaService,
    private readonly organizerAuth: OrganizerAuthService,
  ) {}

  private withServerTime(state: GameStateView): GameStateView {
    return { ...state, serverTime: this.config.now() };
  }

  private withOrganizerSession(response: Response, state: GameStateView): GameStateView {
    response.setHeader('Set-Cookie', this.organizerAuth.buildOrganizerCookie(state.sessionId));
    return this.withServerTime({ ...state, canControl: true });
  }

  @Public()
  @Get()
  async getState(
    @OptionalPlayerToken() token: string | undefined,
    @OptionalOrganizerSession() organizerSession: string | null | undefined,
  ): Promise<GameStateView> {
    const serverReceivedAt = this.config.now();
    const state = await this.gameService.state(token);
    const canControl = organizerSession === state.sessionId;
    return this.withServerTime({
      ...state,
      serverReceivedAt,
      ...(canControl && { canControl }),
    });
  }

  @Public()
  @Get('events')
  async streamEvents(@Res() response: Response): Promise<void> {
    const write = (frame: string): void => {
      if (response.destroyed || response.writableEnded) return;
      if (!response.write(frame)) response.destroy();
    };
    const notify = (change: GameChangeEvent): void => {
      write(`event: change\ndata: ${JSON.stringify(change)}\n\n`);
      if (change.active === false && !response.destroyed) response.end();
    };

    const { revision, unsubscribe } = await this.gameService.subscribe(notify);
    if (response.destroyed) {
      unsubscribe();
      return;
    }

    const heartbeat = setInterval(() => write(': keep-alive\n\n'), 15_000);
    heartbeat.unref();
    response.once('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });

    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    notify({ revision, urgent: true });
  }

  @Public()
  @Get('media/:id/:filename')
  async getRoundMedia(
    @Param('id') id: string,
    @Param('filename') filename: string,
    @Query('size') size: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const validId = assertUuidParam(id, 'Вложение не найдено.');
    const validFilename = assertAttachmentFilename(filename);
    const filepath = await this.gameAssets.media(validId, validFilename);
    await this.mediaService.sendMedia(request, response, filepath, size);
  }

  @Public()
  @Get('player-photo/:file')
  async getPlayerPhoto(
    @Param('file') file: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const match = /^([\da-f-]{36})\.jpg$/.exec(file);
    if (!match) throw new QuizHttpError('Фото игрока не найдено.', 404);
    const filepath = await this.gameAssets.playerPhoto(match[1]);
    await this.mediaService.sendMedia(request, response, filepath);
  }

  @RequirePlayer('Фото доступны участникам игры.')
  @Get('photo-vote/:sessionId/:questionId/:index')
  async getVotingPhoto(
    @Param('sessionId') sessionId: string,
    @Param('questionId') questionId: string,
    @Param('index') rawIndex: string,
    @Query('size') rawSize: string | undefined,
    @CurrentPlayerToken() token: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const validSessionId = assertUuidParam(sessionId, 'Фотоответ не найден.');
    const validQuestionId = assertUuidParam(questionId, 'Фотоответ не найден.');
    if (!/^\d{1,2}$/.test(rawIndex)) throw new QuizHttpError('Фотоответ не найден.', 404);
    const size = rawSize === 'thumb' ? 'thumb' : undefined;
    const filepath = await this.gameAssets.votingPhoto(validSessionId, validQuestionId, Number(rawIndex), token);
    await this.mediaService.sendMedia(request, response, filepath, size);
  }

  @Public()
  @Get('link')
  async getJoinLink(@Req() request: Request): Promise<{ url: string }> {
    await this.gameService.assertActive();
    const baseUrl = resolveSafeBaseOrigin(this.config.publicOrigin, request.headers.host);
    return { url: new URL('/play', baseUrl).href };
  }

  @Public()
  @Get('qr')
  async getJoinQr(@Req() request: Request, @Res() response: Response): Promise<void> {
    await this.gameService.assertActive();
    const baseUrl = resolveSafeBaseOrigin(this.config.publicOrigin, request.headers.host);
    const qr = createQrCode(0, 'M');
    qr.addData(new URL('/play', baseUrl).href);
    qr.make();
    const gif = Buffer.from(qr.createDataURL(6, 24).split(',')[1], 'base64');
    response.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' });
    response.end(gif);
  }

  @Public()
  @RateLimit({ keyPrefix: 'game-join', limit: 60 })
  @Post('join')
  @HttpCode(200)
  async join(
    @OptionalPlayerToken() token: string | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<GameStateView> {
    const input = await parseJoinRequest(request);
    const joined = await this.gameService.join(input, token);
    response.setHeader(
      'Set-Cookie',
      `quiz_player=${joined.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${PLAYER_COOKIE_MAX_AGE_SECONDS}${this.config.secureCookieAttr}`,
    );
    return this.withServerTime(joined.state);
  }

  @Public()
  @RateLimit({ keyPrefix: 'organizer-code', limit: 20 })
  @Post('start')
  @HttpCode(200)
  async start(
    @Body() dto: OrganizerCodeDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<GameStateView> {
    const state = await this.gameService.start(dto.code);
    return this.withOrganizerSession(response, state);
  }

  @Public()
  @RateLimit({ keyPrefix: 'organizer-code', limit: 20 })
  @Post('pause')
  @HttpCode(200)
  async pause(
    @Body() dto: PauseGameDto,
    @OptionalOrganizerSession() organizerSession: string | null | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<GameStateView> {
    const state = await this.gameService.setPaused(dto, organizerSession);
    return this.withOrganizerSession(response, state);
  }

  @Public()
  @RateLimit({ keyPrefix: 'organizer-code', limit: 20 })
  @Post('reset')
  @HttpCode(200)
  async reset(@Body() dto: ResetGameDto): Promise<GameStateView> {
    const state = await this.gameService.reset(dto);
    return this.withServerTime(state);
  }

  @RequirePlayer('Для ответа нужно войти в лобби до начала игры.')
  @Post('answer')
  @HttpCode(200)
  async answer(
    @CurrentPlayerToken() token: string,
    @Req() request: Request,
  ): Promise<GameStateView> {
    const input = await parseAnswerRequest(request, this.mediaService);
    const state = await this.gameService.answer(input, token);
    return this.withServerTime(state);
  }

  @Public()
  @RateLimit({ keyPrefix: 'organizer-code', limit: 20 })
  @Post('photo-answers')
  @HttpCode(200)
  async listPhotoAnswers(@Body() dto: OrganizerCodeDto): Promise<PhotoAnswerArchiveItem[]> {
    return this.gameAssets.photoAnswers(dto.code);
  }

  @Public()
  @RateLimit({ keyPrefix: 'organizer-code', limit: 20 })
  @Post('photo-answer')
  async getPhotoAnswer(
    @Body() dto: PhotoAnswerLookupDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const filepath = await this.gameAssets.photoAnswer(dto);
    await this.mediaService.sendMedia(request, response, filepath);
  }

  @RequirePlayer('Голосовать могут участники игры.')
  @Post('photo-vote')
  @HttpCode(200)
  async voteForPhoto(
    @Body() dto: PhotoVoteDto,
    @CurrentPlayerToken() token: string,
  ): Promise<GameStateView> {
    return this.withServerTime(await this.gameVoting.voteForPhoto(dto, token));
  }

  @RequirePlayer('Голосовать могут участники игры.')
  @Post('player-vote')
  @HttpCode(200)
  async voteForPlayer(
    @Body() dto: PlayerVoteDto,
    @CurrentPlayerToken() token: string,
  ): Promise<GameStateView> {
    return this.withServerTime(await this.gameVoting.voteForPlayer(dto, token));
  }

  @RequirePlayer('Ставки доступны участникам игры.')
  @Post('final-bet')
  @HttpCode(200)
  async placeFinalBet(
    @Body() dto: FinalBetDto,
    @CurrentPlayerToken() token: string,
  ): Promise<GameStateView> {
    return this.withServerTime(await this.gameVoting.placeFinalBet(dto, token));
  }
}

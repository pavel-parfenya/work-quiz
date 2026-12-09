import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { QuestionCollectionStatus } from '@work-quiz/shared';
import { AuthorAuthService } from '../auth/author-auth.service';
import { Public, RateLimit } from '../common/decorators/auth.decorators';
import { GameService } from '../game/game.service';
import { AuthorLoginDto } from './dto/author-login.dto';

@Controller('api')
export class AuthorController {
  constructor(
    private readonly authorAuth: AuthorAuthService,
    private readonly gameService: GameService,
  ) {}

  @Public()
  @Get('question-collection')
  async getCollectionStatus(): Promise<QuestionCollectionStatus> {
    const { active, open } = await this.gameService.availability();
    return { active, open };
  }

  @Public()
  @Get('question-author')
  getCurrentAuthor(@Req() request: Request): { author: string | null } {
    return { author: this.authorAuth.readAuthor(request.headers.cookie)?.name ?? null };
  }

  @Public()
  @RateLimit({ keyPrefix: 'author-login', limit: 30 })
  @Post('question-author')
  @HttpCode(200)
  signInAuthor(
    @Body() dto: AuthorLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): { author: string } {
    const { author, cookies } = this.authorAuth.signInAuthor(dto.name, request.headers.cookie);
    response.setHeader('Set-Cookie', cookies);
    return { author };
  }
}

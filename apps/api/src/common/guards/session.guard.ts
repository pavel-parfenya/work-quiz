import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminAuthService } from '../../auth/admin-auth.service';
import { AuthorAuthService } from '../../auth/author-auth.service';
import { OrganizerAuthService } from '../../auth/organizer-auth.service';
import {
  AUTH_ROLE_KEY,
  PLAYER_ERROR_MESSAGE_KEY,
  PUBLIC_ROUTE_KEY,
  type QuizRequest,
  type RequiredAuthRole,
} from '../decorators/auth.decorators';
import { QuizHttpError } from '../http-error';
import { extractPlayerToken } from '../utils/cookie.util';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly adminAuth: AdminAuthService,
    private readonly authorAuth: AuthorAuthService,
    private readonly organizerAuth: OrganizerAuthService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<QuizRequest>();
    const cookieHeader = request.headers.cookie;

    request.quizPlayerToken = extractPlayerToken(cookieHeader);
    request.quizOrganizerSession = this.organizerAuth.readOrganizerSession(cookieHeader);

    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_KEY, targets);
    if (isPublic) return true;

    const requiredRole = this.reflector.getAllAndOverride<RequiredAuthRole>(AUTH_ROLE_KEY, targets);
    if (!requiredRole) {
      throw new QuizHttpError('Доступ запрещён.', 401);
    }

    switch (requiredRole) {
      case 'admin': {
        if (!this.adminAuth.isSignedIn(cookieHeader)) {
          throw new QuizHttpError('Войди в кабинет администратора.', 401);
        }
        return true;
      }
      case 'author': {
        const author = this.authorAuth.readAuthor(cookieHeader);
        if (!author) {
          throw new QuizHttpError('Войди по никнейму, чтобы работать с вопросами.', 401);
        }
        request.quizAuthor = author;
        return true;
      }
      case 'player': {
        if (!request.quizPlayerToken) {
          const message = this.reflector.getAllAndOverride<string>(PLAYER_ERROR_MESSAGE_KEY, targets)
            ?? 'Действие доступно участникам игры.';
          throw new QuizHttpError(message, 403);
        }
        return true;
      }
    }
  }
}

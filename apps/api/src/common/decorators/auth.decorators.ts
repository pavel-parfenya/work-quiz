import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedAuthor } from '../../auth/author-auth.service';

export const PUBLIC_ROUTE_KEY = 'quiz:public';
export const AUTH_ROLE_KEY = 'quiz:auth_role';
export const PLAYER_ERROR_MESSAGE_KEY = 'quiz:player_error_message';
export const RATE_LIMIT_KEY = 'quiz:rate_limit';

export type RequiredAuthRole = 'admin' | 'author' | 'player';

export type RateLimitKeyScope = 'ip' | 'author';

export interface RateLimitPolicy {
  readonly limit: number;
  readonly windowMs?: number;
  readonly keyPrefix: string;
  readonly scope?: RateLimitKeyScope;
  readonly message?: string;
}

export interface QuizRequest extends Request {
  quizAuthor?: AuthenticatedAuthor | null;
  quizPlayerToken?: string;
  quizOrganizerSession?: string | null;
}

export const Public = () => SetMetadata(PUBLIC_ROUTE_KEY, true);
export const RequireAdmin = () => SetMetadata(AUTH_ROLE_KEY, 'admin' satisfies RequiredAuthRole);
export const RequireAuthor = () => SetMetadata(AUTH_ROLE_KEY, 'author' satisfies RequiredAuthRole);

export function RequirePlayer(errorMessage = 'Действие доступно участникам игры.'): MethodDecorator {
  return (target, propertyKey, descriptor) => {
    SetMetadata(AUTH_ROLE_KEY, 'player' satisfies RequiredAuthRole)(target, propertyKey, descriptor);
    SetMetadata(PLAYER_ERROR_MESSAGE_KEY, errorMessage)(target, propertyKey, descriptor);
  };
}

export const RateLimit = (policy: RateLimitPolicy) => SetMetadata(RATE_LIMIT_KEY, policy);

export const CurrentAuthor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedAuthor => {
    const req = ctx.switchToHttp().getRequest<QuizRequest>();
    if (!req.quizAuthor) {
      throw new Error('CurrentAuthor decorator requires @RequireAuthor() guard.');
    }
    return req.quizAuthor;
  },
);

export const CurrentPlayerToken = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<QuizRequest>();
    if (!req.quizPlayerToken) {
      throw new Error('CurrentPlayerToken decorator requires @RequirePlayer() guard.');
    }
    return req.quizPlayerToken;
  },
);

export const OptionalPlayerToken = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    return ctx.switchToHttp().getRequest<QuizRequest>().quizPlayerToken;
  },
);

export const OptionalOrganizerSession = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | null | undefined => {
    return ctx.switchToHttp().getRequest<QuizRequest>().quizOrganizerSession;
  },
);

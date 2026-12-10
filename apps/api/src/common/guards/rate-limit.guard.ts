import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { QUIZ_CONFIG, type QuizConfig } from '../../config/quiz-config';
import {
  RATE_LIMIT_KEY,
  type QuizRequest,
  type RateLimitKeyScope,
  type RateLimitPolicy,
} from '../decorators/auth.decorators';
import { QuizHttpError } from '../http-error';

interface Bucket {
  timestamps: number[];
  expiresAt: number;
}

const MAX_BUCKETS = 10_000;
const DEFAULT_RATE_LIMIT_MESSAGE = 'Слишком много попыток. Попробуй позже.';

function resolveSubject(request: QuizRequest, scope: RateLimitKeyScope): string {
  if (scope === 'author' && request.quizAuthor?.ownerKey) {
    return `author:${request.quizAuthor.ownerKey}`;
  }
  const clientIp = request.ip || request.socket.remoteAddress || 'unknown';
  return `ip:${clientIp}`;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly reflector: Reflector,
    @Inject(QUIZ_CONFIG) private readonly config: QuizConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.config.rateLimitEnabled) return true;

    const policy = this.reflector.getAllAndOverride<RateLimitPolicy>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!policy) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<QuizRequest>();
    const response = http.getResponse<Response>();
    const subject = resolveSubject(request, policy.scope ?? 'ip');
    const key = `${policy.keyPrefix}:${subject}`;
    const now = this.config.now();
    const windowMs = policy.windowMs ?? this.config.rateLimitWindowMs;
    const cutoff = now - windowMs;

    const existing = this.buckets.get(key);
    const recent = existing ? existing.timestamps.filter(timestamp => timestamp > cutoff) : [];

    if (recent.length >= policy.limit) {
      const oldestInWindow = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      response.setHeader('Retry-After', String(retryAfterSeconds));
      this.buckets.set(key, { timestamps: recent, expiresAt: oldestInWindow + windowMs });
      throw new QuizHttpError(policy.message ?? DEFAULT_RATE_LIMIT_MESSAGE, 429);
    }

    if (!existing) {
      this.evictIfNeeded(now);
    }
    recent.push(now);
    this.buckets.set(key, { timestamps: recent, expiresAt: now + windowMs });
    return true;
  }

  private evictIfNeeded(now: number): void {
    if (this.buckets.size < MAX_BUCKETS) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.expiresAt <= now) this.buckets.delete(key);
    }
    if (this.buckets.size >= MAX_BUCKETS) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
  }
}

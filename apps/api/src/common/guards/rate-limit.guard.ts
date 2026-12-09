import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { QUIZ_CONFIG, type QuizConfig } from '../../config/quiz-config';
import { RATE_LIMIT_KEY, type RateLimitPolicy } from '../decorators/auth.decorators';
import { QuizHttpError } from '../http-error';

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;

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

    const request = context.switchToHttp().getRequest<Request>();
    const clientIp = request.ip || request.socket.remoteAddress || 'unknown';
    const key = `${policy.keyPrefix}:${clientIp}`;
    const now = this.config.now();
    const windowMs = policy.windowMs ?? this.config.rateLimitWindowMs;

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.evictIfNeeded(now);
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }

    if (existing.count >= policy.limit) {
      throw new QuizHttpError('Слишком много попыток. Попробуй позже.', 429);
    }
    existing.count += 1;
    return true;
  }

  private evictIfNeeded(now: number): void {
    if (this.buckets.size < MAX_BUCKETS) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
    if (this.buckets.size >= MAX_BUCKETS) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
  }
}

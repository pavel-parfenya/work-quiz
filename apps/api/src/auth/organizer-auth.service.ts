import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { QuizHttpError } from '../common/http-error';
import {
  hmacSha256Base64Url,
  sha256Digest,
  timingSafeCompareDigest,
  timingSafeCompareStrings,
} from '../common/utils/crypto.util';

const ORGANIZER_COOKIE_PATTERN = /(?:^|;\s*)quiz_organizer=(legacy|[\da-f-]{36})\.([\w-]{43})(?:;|$)/;

@Injectable()
export class OrganizerAuthService {
  private readonly hostDigest: Buffer;
  private readonly organizerKey: Buffer = randomBytes(32);

  constructor(@Inject(QUIZ_CONFIG) private readonly config: QuizConfig) {
    this.hostDigest = sha256Digest(config.hostCode);
  }

  private signSession(session: string): string {
    return hmacSha256Base64Url(this.organizerKey, session);
  }

  verifyHostCode(code: unknown): void {
    if (typeof code !== 'string' || !timingSafeCompareDigest(code, this.hostDigest)) {
      throw new QuizHttpError('Проверь код организатора.', 403);
    }
  }

  readOrganizerSession(cookieHeader?: string): string | null | undefined {
    const match = cookieHeader?.match(ORGANIZER_COOKIE_PATTERN);
    if (!match) return undefined;
    const [, session, signature] = match;
    if (!timingSafeCompareStrings(signature, this.signSession(session))) return undefined;
    return session === 'legacy' ? null : session;
  }

  buildOrganizerCookie(sessionId: string | null): string {
    const session = sessionId ?? 'legacy';
    return `quiz_organizer=${session}.${this.signSession(session)}; Path=/api/game; HttpOnly; SameSite=Strict${this.config.secureCookieAttr}`;
  }
}

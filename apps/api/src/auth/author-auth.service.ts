import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { maxAuthorNameLength } from '@work-quiz/shared';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { QuizHttpError } from '../common/http-error';
import { extractOwnerToken } from '../common/utils/cookie.util';
import {
  hmacSha256Base64Url,
  sha256Base64Url,
  timingSafeCompareStrings,
} from '../common/utils/crypto.util';

const AUTHOR_COOKIE_PATTERN = /(?:^|;\s*)quiz_author=([\w-]{1,480})\.([\w-]{43})\.([\w-]{43})(?:;|$)/;
const OWNER_COOKIE_MAX_AGE_SECONDS = 31_536_000;

export interface AuthenticatedAuthor {
  readonly name: string;
  readonly ownerKey: string;
}

@Injectable()
export class AuthorAuthService {
  private readonly authorKey: Buffer = randomBytes(32);

  constructor(@Inject(QUIZ_CONFIG) private readonly config: QuizConfig) {}

  private signAuthorValue(value: string): string {
    return hmacSha256Base64Url(this.authorKey, value);
  }

  readAuthor(cookieHeader?: string): AuthenticatedAuthor | null {
    const match = cookieHeader?.match(AUTHOR_COOKIE_PATTERN);
    if (!match) return null;
    const [, encodedName, ownerKey, signature] = match;
    const expected = this.signAuthorValue(`${encodedName}.${ownerKey}`);
    if (!timingSafeCompareStrings(signature, expected)) return null;
    return {
      name: Buffer.from(encodedName, 'base64url').toString('utf8'),
      ownerKey,
    };
  }

  signInAuthor(rawName: string, existingCookieHeader?: string): { author: string; cookies: string[] } {
    const author = rawName.trim().toWellFormed();
    if (!author || author.length > maxAuthorNameLength) {
      throw new QuizHttpError(`Введи никнейм длиной от 1 до ${maxAuthorNameLength} символов.`);
    }
    const ownerToken = extractOwnerToken(existingCookieHeader) ?? randomBytes(32).toString('base64url');
    const ownerKey = sha256Base64Url(ownerToken);
    const value = `${Buffer.from(author).toString('base64url')}.${ownerKey}`;
    const signature = this.signAuthorValue(value);
    const secure = this.config.secureCookieAttr;
    return {
      author,
      cookies: [
        `quiz_author=${value}.${signature}; Path=/; HttpOnly; SameSite=Lax${secure}`,
        `quiz_question_owner=${ownerToken}; Path=/api/question-author; HttpOnly; SameSite=Lax; Max-Age=${OWNER_COOKIE_MAX_AGE_SECONDS}${secure}`,
      ],
    };
  }
}

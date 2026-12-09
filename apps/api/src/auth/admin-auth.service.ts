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

const SESSION_SECONDS = 8 * 60 * 60;
const ADMIN_COOKIE_PATTERN = /(?:^|;\s*)quiz_admin=(\d{13})\.([\w-]{43})(?:;|$)/;

@Injectable()
export class AdminAuthService {
  private readonly usernameDigest: Buffer;
  private readonly passwordDigest: Buffer;
  private readonly sessionKey: Buffer = randomBytes(32);

  constructor(@Inject(QUIZ_CONFIG) private readonly config: QuizConfig) {
    this.usernameDigest = sha256Digest(config.adminUsername);
    this.passwordDigest = sha256Digest(config.adminPassword);
  }

  private signExpires(expires: string): string {
    return hmacSha256Base64Url(this.sessionKey, expires);
  }

  private buildCookie(value: string, maxAgeSeconds: number): string {
    return `quiz_admin=${value}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${this.config.secureCookieAttr}`;
  }

  verifyCredentialsAndIssueCookie(username: string, password: string): string {
    const userMatches = timingSafeCompareDigest(username, this.usernameDigest);
    const passwordMatches = timingSafeCompareDigest(password, this.passwordDigest);
    if (!userMatches || !passwordMatches) {
      throw new QuizHttpError('Проверь логин и пароль.', 401);
    }
    const expires = String(this.config.now() + SESSION_SECONDS * 1000);
    const signature = this.signExpires(expires);
    return this.buildCookie(`${expires}.${signature}`, SESSION_SECONDS);
  }

  buildLogoutCookie(): string {
    return this.buildCookie('', 0);
  }

  isSignedIn(cookieHeader?: string): boolean {
    const match = cookieHeader?.match(ADMIN_COOKIE_PATTERN);
    if (!match) return false;
    const [, expires, signature] = match;
    if (Number(expires) <= this.config.now()) return false;
    return timingSafeCompareStrings(signature, this.signExpires(expires));
  }
}

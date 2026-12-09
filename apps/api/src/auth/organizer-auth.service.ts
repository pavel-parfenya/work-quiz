import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { QUIZ_CONFIG, type QuizConfig } from '../config/quiz-config';
import { QuizHttpError } from '../common/http-error';
import {
  hmacSha256Base64Url,
  sha256Digest,
  timingSafeCompareDigest,
  timingSafeCompareStrings,
} from '../common/utils/crypto.util';

const ORGANIZER_COOKIE_PATTERN = /(?:^|;\s*)quiz_organizer=(legacy|[\da-f-]{36})\.([\w-]{43})(?:;|$)/;
const SHA256_HEX_PATTERN = /^[\da-f]{64}$/;
const MAX_HOST_CODE_LENGTH = 128;

interface StoredHostCode {
  hostCodeHash: string;
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function isStoredHostCode(value: unknown): value is StoredHostCode {
  if (typeof value !== 'object' || value === null || !('hostCodeHash' in value)) return false;
  return typeof value.hostCodeHash === 'string' && SHA256_HEX_PATTERN.test(value.hostCodeHash);
}

@Injectable()
export class OrganizerAuthService {
  private readonly logger = new Logger(OrganizerAuthService.name);
  private readonly storageFilename: string;
  private hostDigest: Buffer;
  private customHostCode = false;
  private organizerKey: Buffer = randomBytes(32);
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(@Inject(QUIZ_CONFIG) private readonly config: QuizConfig) {
    this.storageFilename = join(config.dataDirectory, 'organizer-code.json');
    const persisted = this.loadPersistedHostDigest();
    if (persisted) {
      this.hostDigest = persisted;
      this.customHostCode = true;
      return;
    }
    this.hostDigest = sha256Digest(config.hostCode);
  }

  private loadPersistedHostDigest(): Buffer | null {
    try {
      const raw = readFileSync(this.storageFilename, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isStoredHostCode(parsed)) {
        this.logger.warn('Ignoring invalid organizer-code.json format.');
        return null;
      }
      return Buffer.from(parsed.hostCodeHash, 'hex');
    } catch (error) {
      if (!isEnoent(error)) {
        this.logger.warn(`Failed to load organizer-code.json: ${String(error)}`);
      }
      return null;
    }
  }

  private signSession(session: string): string {
    return hmacSha256Base64Url(this.organizerKey, session);
  }

  hasCustomHostCode(): boolean {
    return this.customHostCode;
  }

  updateHostCode(rawCode: string): Promise<void> {
    const code = rawCode.trim();
    if (!code) {
      throw new QuizHttpError('Введи код организатора.', 400);
    }
    if (code.length > MAX_HOST_CODE_LENGTH) {
      throw new QuizHttpError('Код организатора не должен быть длиннее 128 символов.', 400);
    }

    const task = this.writeQueue.then(async () => {
      const nextDigest = sha256Digest(code);
      const payload: StoredHostCode = { hostCodeHash: nextDigest.toString('hex') };
      await mkdir(this.config.dataDirectory, { recursive: true });
      const tempFile = `${this.storageFilename}.${randomBytes(6).toString('hex')}.tmp`;
      try {
        await writeFile(tempFile, JSON.stringify(payload), { mode: 0o600 });
        await rename(tempFile, this.storageFilename);
      } catch (error) {
        await rm(tempFile, { force: true }).catch(() => undefined);
        throw error;
      }
      this.hostDigest = nextDigest;
      this.customHostCode = true;
      this.organizerKey = randomBytes(32);
    });

    this.writeQueue = task.catch(() => undefined);
    return task;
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

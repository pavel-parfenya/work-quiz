import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';

export const QUIZ_CONFIG = Symbol('QUIZ_CONFIG');
export const DEMO_ORGANIZER_CODE = 'sosiloh';
export const DEMO_ADMIN_USERNAME = 'admin';
export const DEMO_ADMIN_PASSWORD = 'admin';

export interface QuizConfig {
  readonly dataDirectory: string;
  readonly hostCode: string;
  readonly adminUsername: string;
  readonly adminPassword: string;
  readonly publicOrigin: string | null;
  readonly secureCookieAttr: string;
  readonly now: () => number;
  readonly randomIndex: (limit: number) => number;
  readonly initiallyActive: boolean;
  readonly rateLimitEnabled: boolean;
  readonly rateLimitWindowMs: number;
}

export interface QuizConfigInput {
  dataDirectory?: string;
  hostCode?: string;
  adminUsername?: string;
  adminPassword?: string;
  publicUrl?: string;
  now?: () => number;
  randomIndex?: (limit: number) => number;
  initiallyActive?: boolean;
  rateLimitEnabled?: boolean;
  rateLimitWindowMs?: number;
}

export function resolvePublicOrigin(publicUrl?: string): string | null {
  if (!publicUrl) return null;
  const parsed = new URL(publicUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('QUIZ_PUBLIC_URL must use HTTP or HTTPS');
  }
  return parsed.origin;
}

export function buildQuizConfig(input: QuizConfigInput = {}): QuizConfig {
  const adminUsername = input.adminUsername ?? DEMO_ADMIN_USERNAME;
  const adminPassword = input.adminPassword ?? DEMO_ADMIN_PASSWORD;
  const hostCode = input.hostCode ?? DEMO_ORGANIZER_CODE;
  if (!adminUsername || !adminPassword) {
    throw new Error('Admin credentials must not be empty.');
  }
  if (!hostCode) {
    throw new Error('Organizer host code must not be empty.');
  }
  const publicOrigin = resolvePublicOrigin(input.publicUrl);
  return {
    dataDirectory: input.dataDirectory ?? resolve(process.cwd(), '../../data'),
    hostCode,
    adminUsername,
    adminPassword,
    publicOrigin,
    secureCookieAttr: publicOrigin?.startsWith('https:') ? '; Secure' : '',
    now: input.now ?? Date.now,
    randomIndex: input.randomIndex ?? randomInt,
    initiallyActive: input.initiallyActive ?? true,
    rateLimitEnabled: input.rateLimitEnabled ?? true,
    rateLimitWindowMs: input.rateLimitWindowMs ?? 60_000,
  };
}

export function loadQuizConfigFromEnv(): QuizConfig {
  const adminUsername = process.env.QUIZ_ADMIN_USERNAME;
  const adminPassword = process.env.QUIZ_ADMIN_PASSWORD;
  const hostCode = process.env.QUIZ_HOST_CODE;

  if (process.env.NODE_ENV === 'production') {
    const missingAdmin = !adminUsername?.trim() || !adminPassword?.trim() || adminPassword === DEMO_ADMIN_PASSWORD;
    const missingHost = !hostCode?.trim() || hostCode === DEMO_ORGANIZER_CODE;
    if (missingAdmin || missingHost) {
      throw new Error('Set QUIZ_ADMIN_USERNAME, QUIZ_ADMIN_PASSWORD and QUIZ_HOST_CODE with non-demo credentials.');
    }
  }

  return buildQuizConfig({
    adminUsername: adminUsername || undefined,
    adminPassword: adminPassword || undefined,
    hostCode: hostCode || undefined,
    initiallyActive: false,
    dataDirectory: process.env.QUIZ_DATA_DIR || resolve(process.cwd(), '../../data'),
    publicUrl: process.env.QUIZ_PUBLIC_URL || undefined,
  });
}

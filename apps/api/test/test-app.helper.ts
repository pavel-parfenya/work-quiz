import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApiApp } from '../dist/app.factory';
import type { QuizConfigInput } from '../src/config/quiz-config';

export interface StartedTestApi {
  readonly app: NestExpressApplication;
  readonly origin: string;
  readonly close: () => Promise<void>;
}

export async function startTestApi(config: QuizConfigInput = {}): Promise<StartedTestApi> {
  process.env.NODE_ENV = 'test';
  const app = await createApiApp({
    rateLimitEnabled: false,
    ...config,
  });
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  assert.ok(address && typeof address === 'object');
  const { port }: AddressInfo = address;
  return {
    app,
    origin: `http://127.0.0.1:${port}`,
    close: async () => {
      const server = app.getHttpServer();
      if ('closeAllConnections' in server && typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      await app.close();
    },
  };
}

export function extractCookie(response: Response): string {
  const header = response.headers.get('set-cookie');
  assert.ok(header, 'Expected Set-Cookie header');
  return header.split(';')[0];
}

export function extractCookies(response: Response): string[] {
  return response.headers.getSetCookie().map(cookie => cookie.split(';')[0]);
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadQuizConfigFromEnv } from '../dist/config/quiz-config';
import { extractCookie, startTestApi } from './test-app.helper';

const samplePhoto = readFileSync(join(__dirname, 'fixtures/player-photo.jpg'));

test('security controls enforce auth guards, rate limits, DTO validation, IDOR isolation and path safety', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-security-'));
  const api = await startTestApi({
    dataDirectory,
    hostCode: 'secret-host-code',
    rateLimitEnabled: true,
    rateLimitWindowMs: 60_000,
  });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const postJson = (path: string, body: unknown, cookie?: string) =>
    fetch(api.origin + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cookie && { Cookie: cookie }),
      },
      body: JSON.stringify(body),
    });

  // 1. Fail-closed admin, author and player guards
  assert.equal((await fetch(`${api.origin}/admin/api/questions`)).status, 401);
  assert.equal((await fetch(`${api.origin}/admin/api/activation`)).status, 401);
  assert.equal((await fetch(`${api.origin}/api/questions`)).status, 401);
  assert.equal((await postJson('/api/game/answer', { questionId: 'x', selected: [0] })).status, 403);
  assert.equal((await postJson('/api/game/final-bet', { sessionId: 'x', bet: null })).status, 403);
  assert.equal(
    (await postJson('/api/game/player-vote', { sessionId: 'x', roundIndex: 1, index: 0 })).status,
    403,
  );
  assert.equal(
    (await postJson('/api/game/photo-vote', { sessionId: 'x', questionId: 'x', index: 0 })).status,
    403,
  );

  // 2. IDOR isolation between authors (returns 404 to avoid existence enumeration)
  const authorA = extractCookie(await postJson('/api/question-author', { name: 'Автор А' }));
  const authorB = extractCookie(await postJson('/api/question-author', { name: 'Автор Б' }));
  const form = new FormData();
  form.set('author', 'Автор А');
  form.set('format', 'photo');
  form.set('question', 'Приватный вопрос А');
  form.set('question-media', new File([samplePhoto], 'q.jpg'));
  form.set('answer-mode', 'text');
  form.set('reference-text', 'Секрет');
  const created = await fetch(`${api.origin}/api/questions`, {
    method: 'POST',
    headers: { Cookie: authorA },
    body: form,
  });
  assert.equal(created.status, 201);
  const { id }: { id: string } = await created.json();

  assert.equal(
    (await fetch(`${api.origin}/api/questions/${id}`, { headers: { Cookie: authorB } })).status,
    404,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions/${id}/media/question-media.jpg`, {
        headers: { Cookie: authorB },
      })
    ).status,
    404,
  );
  const editByB = new FormData();
  editByB.set('author', 'Автор Б');
  editByB.set('format', 'text');
  editByB.set('question', 'Попытка перезаписи');
  editByB.set('answer-mode', 'text');
  editByB.set('reference-text', 'Взлом');
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions/${id}`, {
        method: 'PUT',
        headers: { Cookie: authorB },
        body: editByB,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions/${id}`, {
        method: 'DELETE',
        headers: { Cookie: authorB },
      })
    ).status,
    404,
  );

  // 3. Path traversal & malformed IDs rejected
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions/${id}/media/..%2f..%2fgame.json`, {
        headers: { Cookie: authorA },
      })
    ).status,
    404,
  );
  assert.equal(
    (await fetch(`${api.origin}/api/game/player-photo/..%2fgame.json`)).status,
    404,
  );

  // 4. Mass assignment stripping & strict DTO validation (no implicit boolean coercion)
  const joinWithInjected = await postJson('/api/game/join', {
    name: 'Игрок',
    score: 9999,
    id: 'forged-id',
    token: 'forged-token',
  });
  assert.equal(joinWithInjected.status, 200);
  const joinedBody: { player: { name: string; score: number }; token?: string } =
    await joinWithInjected.json();
  assert.equal(joinedBody.player.score, 0);
  assert.equal('token' in joinedBody, false);
  assert.equal('token' in joinedBody.player, false);

  const validAdminLogin = await postJson('/admin/api/session', {
    username: 'admin',
    password: 'admin',
  });
  assert.equal(validAdminLogin.status, 200);
  const adminCookie = extractCookie(validAdminLogin);
  const badBool = await fetch(`${api.origin}/admin/api/activation`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ active: 'true' }),
  });
  assert.equal(badBool.status, 400);

  // 5. Invalid Host header rejected on /api/game/link (node:http sends raw Host header)
  const parsedOrigin = new URL(api.origin);
  const badHostStatus = await new Promise<number>((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: parsedOrigin.hostname,
        port: Number(parsedOrigin.port),
        path: '/api/game/link',
        headers: { Host: 'evil.com/path' },
      },
      res => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(badHostStatus, 400);

  // 6. Rate limiting protects admin login (15/min) & organizer host code (20/min) from brute force
  const adminStatuses: number[] = [];
  for (let i = 0; i < 16; i++) {
    const res = await postJson('/admin/api/session', { username: 'admin', password: 'wrong' });
    adminStatuses.push(res.status);
  }
  assert.ok(adminStatuses.includes(429), `Expected 429 in ${JSON.stringify(adminStatuses)}`);

  const startStatuses: number[] = [];
  for (let i = 0; i < 22; i++) {
    const res = await postJson('/api/game/start', { code: 'wrong-code' });
    startStatuses.push(res.status);
  }
  assert.ok(startStatuses.includes(429), `Expected 429 in ${JSON.stringify(startStatuses)}`);
});

test('production config fails fast when default or empty credentials are used', () => {
  const prevEnv = {
    NODE_ENV: process.env.NODE_ENV,
    QUIZ_ADMIN_USERNAME: process.env.QUIZ_ADMIN_USERNAME,
    QUIZ_ADMIN_PASSWORD: process.env.QUIZ_ADMIN_PASSWORD,
    QUIZ_HOST_CODE: process.env.QUIZ_HOST_CODE,
  };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.QUIZ_ADMIN_USERNAME;
    delete process.env.QUIZ_ADMIN_PASSWORD;
    delete process.env.QUIZ_HOST_CODE;
    assert.throws(() => loadQuizConfigFromEnv(), /non-demo credentials/i);

    process.env.QUIZ_ADMIN_USERNAME = 'admin';
    process.env.QUIZ_ADMIN_PASSWORD = 'admin';
    process.env.QUIZ_HOST_CODE = 'sosiloh';
    assert.throws(() => loadQuizConfigFromEnv(), /non-demo credentials/i);

    process.env.QUIZ_ADMIN_USERNAME = 'real-admin';
    process.env.QUIZ_ADMIN_PASSWORD = 'strong-password-123';
    process.env.QUIZ_HOST_CODE = 'strong-host-code-123';
    const loaded = loadQuizConfigFromEnv();
    assert.equal(loaded.adminUsername, 'real-admin');
    assert.equal(loaded.hostCode, 'strong-host-code-123');
    assert.equal(loaded.initiallyActive, false);
  } finally {
    process.env.NODE_ENV = prevEnv.NODE_ENV;
    if (prevEnv.QUIZ_ADMIN_USERNAME === undefined) delete process.env.QUIZ_ADMIN_USERNAME;
    else process.env.QUIZ_ADMIN_USERNAME = prevEnv.QUIZ_ADMIN_USERNAME;
    if (prevEnv.QUIZ_ADMIN_PASSWORD === undefined) delete process.env.QUIZ_ADMIN_PASSWORD;
    else process.env.QUIZ_ADMIN_PASSWORD = prevEnv.QUIZ_ADMIN_PASSWORD;
    if (prevEnv.QUIZ_HOST_CODE === undefined) delete process.env.QUIZ_HOST_CODE;
    else process.env.QUIZ_HOST_CODE = prevEnv.QUIZ_HOST_CODE;
  }
});

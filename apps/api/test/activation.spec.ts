import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { GameStateView } from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

test('only an admin opens the game, and hiding it freezes a round across restarts', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-activation-'));
  let time = Date.now();
  let api = await startTestApi({ dataDirectory, initiallyActive: false, now: () => time });
  const eventController = new AbortController();
  t.after(async () => {
    eventController.abort();
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const request = (path: string, init?: RequestInit) => fetch(`${api.origin}${path}`, init);
  const action = (
    path: string,
    body: unknown,
    options: { method?: string; cookie?: string } = {},
  ) =>
    request(path, {
      method: options.method ?? 'POST',
      headers: {
        ...(options.cookie && { Cookie: options.cookie }),
        ...(!(body instanceof FormData) && { 'Content-Type': 'application/json' }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });

  const login = async () =>
    extractCookie(await action('/admin/api/session', { username: 'admin', password: 'admin' }));
  const activationPath = '/admin/api/activation';
  let admin = await login();
  const setActive = (active: unknown) =>
    action(activationPath, { active }, { method: 'PUT', cookie: admin });
  const collection = async () => (await request('/api/question-collection')).json();

  assert.deepEqual(await collection(), { active: false, open: true });
  for (const path of ['/api/game', '/api/game/events', '/api/game/link', '/api/game/qr']) {
    assert.equal((await request(path)).status, 423);
  }
  assert.equal((await action('/api/game/join', { name: 'Игрок' })).status, 423);
  assert.equal((await action(activationPath, { active: true }, { method: 'PUT' })).status, 401);
  assert.equal((await setActive('true')).status, 400);

  const author = extractCookie(await action('/api/question-author', { name: 'Автор' }));
  const question = new FormData();
  for (const [key, value] of Object.entries({
    author: 'Автор',
    format: 'text',
    category: 'foundevs',
    question: 'Вопрос в закрытом лобби',
    'answer-mode': 'text',
    'reference-text': 'Ответ',
  })) {
    question.set(key, value);
  }
  const submission = await action('/api/questions', question, { cookie: author });
  assert.equal(submission.status, 201);
  const { id }: { id: string } = await submission.json();

  assert.equal((await setActive(true)).status, 200);
  assert.equal((await action('/api/game/join', { name: 'Игрок' })).status, 200);
  const started: GameStateView = await (
    await action('/api/game/start', { code: 'sosiloh' })
  ).json();
  assert.deepEqual(await collection(), { active: true, open: false });

  const events = await request('/api/game/events', { signal: eventController.signal });
  assert.ok(events.body);
  const reader = events.body.getReader();
  const firstChunk = await reader.read();
  assert.match(Buffer.from(firstChunk.value ?? []).toString(), /event: change/);
  time += 1_000;
  assert.equal((await setActive(false)).status, 200);
  const secondChunk = await reader.read();
  assert.match(Buffer.from(secondChunk.value ?? []).toString(), /"active":false/);
  assert.equal((await reader.read()).done, true);
  assert.deepEqual(await collection(), { active: false, open: true });
  assert.equal((await action('/api/questions', question, { cookie: author })).status, 201);
  assert.equal(
    (await request(`/api/questions/${id}`, { method: 'DELETE', headers: { Cookie: author } }))
      .status,
    409,
  );

  await api.close();
  api = await startTestApi({ dataDirectory, initiallyActive: false, now: () => time });
  admin = await login();
  assert.deepEqual(await collection(), { active: false, open: true });
  time += 60_000;
  assert.equal((await setActive(true)).status, 200);
  const resumed: GameStateView = await (await request('/api/game')).json();
  assert.equal(resumed.sessionId, started.sessionId);
  assert.equal(resumed.phase, started.phase);
  assert.equal(resumed.pausedAt, null);
  assert.equal(resumed.deadline, (started.deadline ?? 0) + 60_000);

  assert.equal((await setActive(false)).status, 200);
  assert.equal(
    (
      await action(
        '/admin/api/game/reset',
        { sessionId: started.sessionId, mode: 'restart' },
        { cookie: admin },
      )
    ).status,
    200,
  );
  assert.deepEqual(await collection(), { active: false, open: true });
});

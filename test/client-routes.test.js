import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createQuizServer } from '../server.js';

test('all client routes serve the React entry point with a matching style nonce', async t => {
  const server = createQuizServer().listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const nonces = new Set();
  const entry = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

  for (const path of ['/', '/play', '/screen', '/preview']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    const page = await response.text();
    assert.match(page, /<div id="root"><\/div>/);
    assert.match(page, /href="\/assets\/main\.css"/);
    const [, nonce] = page.match(/nonce="([^"]+)" src="\/assets\/main\.js"/);
    assert.equal(page, entry.replace('__STYLE_NONCE__', nonce));
    const policy = response.headers.get('content-security-policy');
    assert.ok(policy.includes(`style-src 'self' 'nonce-${nonce}'`));
    assert.ok(policy.includes(`frame-ancestors ${path === '/preview' ? "'self'" : "'none'"}`));
    nonces.add(nonce);
  }
  assert.equal(nonces.size, 4);
  const oldScript = await fetch(origin + '/form.js');
  assert.equal(oldScript.status, 404);
});

test('only an admin opens the game, and hiding it freezes a round across restarts', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-activation-'));
  let time = Date.now();
  let server;
  async function boot() {
    server = createQuizServer({ dataDirectory, initiallyActive: false, now: () => time }).listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  const close = () => new Promise(resolve => server.close(resolve));
  const eventController = new AbortController();
  t.after(async () => {
    eventController.abort();
    await close();
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await boot();
  const request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  const action = (path, body, { method = 'POST', cookie } = {}) => request(path, {
    method,
    headers: {
      ...(cookie && { Cookie: cookie }),
      ...(!(body instanceof FormData) && { 'Content-Type': 'application/json' }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  const cookie = response => response.headers.getSetCookie()[0].split(';')[0];
  const login = async () => cookie(await action('/admin/api/session', { username: 'admin', password: 'admin' }));
  const activationPath = '/admin/api/activation';
  let admin = await login();
  const setActive = active => action(activationPath, { active }, { method: 'PUT', cookie: admin });
  const collection = async () => (await request('/api/question-collection')).json();
  assert.deepEqual(await collection(), { active: false, open: true });
  for (const path of ['/play', '/screen', '/preview']) {
    const response = await request(path, { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');
  }
  const preview = await request('/?preview');
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  for (const path of ['/api/game', '/api/game/events', '/api/game/link', '/api/game/qr']) {
    assert.equal((await request(path)).status, 423);
  }
  assert.equal((await action('/api/game/join', { name: 'Игрок' })).status, 423);
  assert.equal((await action(activationPath, { active: true }, { method: 'PUT' })).status, 401);
  assert.equal((await setActive('true')).status, 400);

  const author = cookie(await action('/api/question-author', { name: 'Автор' }));
  const question = new FormData();
  for (const [key, value] of Object.entries({
    author: 'Автор', format: 'text', question: 'Вопрос в закрытом лобби', 'answer-mode': 'text', 'reference-text': 'Ответ',
  })) question.set(key, value);
  const submission = await action('/api/questions', question, { cookie: author });
  assert.equal(submission.status, 201);
  const { id } = await submission.json();
  assert.equal((await setActive(true)).status, 200);
  assert.equal((await request('/screen', { redirect: 'manual' })).status, 200);
  assert.equal((await action('/api/game/join', { name: 'Игрок' })).status, 200);
  const started = await (await action('/api/game/start', { code: 'sosiloh' })).json();
  assert.deepEqual(await collection(), { active: true, open: false });

  const events = await request('/api/game/events', { signal: eventController.signal });
  const reader = events.body.getReader();
  assert.match(Buffer.from((await reader.read()).value).toString(), /event: change/);
  time += 1_000;
  assert.equal((await setActive(false)).status, 200);
  assert.match(Buffer.from((await reader.read()).value).toString(), /"active":false/);
  assert.equal((await reader.read()).done, true);
  assert.deepEqual(await collection(), { active: false, open: true });
  assert.equal((await action('/api/questions', question, { cookie: author })).status, 201);
  assert.equal((await request(`/api/questions/${id}`, { method: 'DELETE', headers: { Cookie: author } })).status, 409);

  await close();
  await boot();
  admin = await login();
  assert.deepEqual(await collection(), { active: false, open: true });
  time += 60_000;
  assert.equal((await setActive(true)).status, 200);
  const resumed = await (await request('/api/game')).json();
  assert.equal(resumed.sessionId, started.sessionId);
  assert.equal(resumed.phase, started.phase);
  assert.equal(resumed.pausedAt, null);
  assert.equal(resumed.deadline, started.deadline + 60_000);

  assert.equal((await setActive(false)).status, 200);
  assert.equal((await action('/admin/api/game/reset', { sessionId: started.sessionId, mode: 'restart' }, { cookie: admin })).status, 200);
  assert.deepEqual(await collection(), { active: false, open: true });
});

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  questionPrepareTimeMs,
  questionTimeMs,
  revealTimeMs,
  type AdminQuestionSummary,
  type GameStateView,
  type PublicQuestion,
} from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

test('admin can list, view and delete questions, and media and mutations require an admin session', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-admin-'));
  const hostCode = 'organizer-test';
  let time = Date.now();
  const api = await startTestApi({ dataDirectory, hostCode, now: () => time });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const request = (
    path: string,
    options: { method?: string; cookie?: string; body?: unknown } = {},
  ) =>
    fetch(api.origin + path, {
      method: options.method,
      headers: {
        ...(options.cookie && { Cookie: options.cookie }),
        ...(options.body !== undefined &&
          !(options.body instanceof FormData) && { 'Content-Type': 'application/json' }),
      },
      body:
        options.body !== undefined
          ? options.body instanceof FormData
            ? options.body
            : JSON.stringify(options.body)
          : undefined,
    });
  const post = (path: string, body?: unknown, cookie?: string) =>
    request(path, { method: 'POST', cookie, body });

  assert.equal((await request('/admin/api/questions')).status, 401);
  assert.equal(
    (await post('/admin/api/session', { username: 'admin', password: 'wrong' })).status,
    401,
  );
  const login = await post('/admin/api/session', { username: 'admin', password: 'admin' });
  assert.equal(login.status, 200);
  assert.match(
    login.headers.get('set-cookie') ?? '',
    /Path=\/admin; HttpOnly; SameSite=Strict; Max-Age=/,
  );
  const admin = extractCookie(login);
  const forged = admin.slice(0, -1) + (admin.endsWith('A') ? 'B' : 'A');
  assert.equal((await request('/admin/api/questions', { cookie: forged })).status, 401);
  assert.deepEqual(await (await request('/admin/api/questions', { cookie: admin })).json(), []);

  const author = extractCookie(await post('/api/question-author', { name: 'Автор' }));
  const photo = await readFile(new URL('./fixtures/player-photo.jpg', import.meta.url));
  const buildForm = (): FormData => {
    const form = new FormData();
    form.set('author', 'Автор');
    form.set('format', 'photo');
    form.set('category', 'foundevs');
    form.set('question', 'Что на фото?');
    form.set('question-media', new File([photo], 'question.jpg'));
    form.set('answer-mode', 'photo');
    form.set('reference-photo', new File([photo], 'reference.jpg'));
    return form;
  };

  const created = await post('/api/questions', buildForm(), author);
  assert.equal(created.status, 201);
  const { id }: { id: string } = await created.json();
  const detail = `/admin/api/questions/${id}`;
  const media = `${detail}/media/reference-photo.jpg`;
  assert.equal((await request(detail, { cookie: author })).status, 401);
  assert.equal((await request(detail, { method: 'DELETE', cookie: author })).status, 401);
  assert.equal((await request(media)).status, 401);
  assert.equal((await request(`/api/game/media/${id}/reference-photo.jpg`)).status, 404);

  const [row]: AdminQuestionSummary[] = await (
    await request('/admin/api/questions', { cookie: admin })
  ).json();
  assert.equal(row.id, id);
  assert.equal(row.author, 'Автор');
  assert.equal(row.text, 'Что на фото?');
  assert.equal('openAnswer' in row, false);
  const question: PublicQuestion = await (await request(detail, { cookie: admin })).json();
  assert.deepEqual(question.openAnswer, { type: 'photo', photo: 'reference-photo.jpg' });
  assert.equal((await request(`${detail}/media/answer-photo-1.jpg`, { cookie: admin })).status, 404);
  const attachment = await request(media, { cookie: admin });
  assert.equal(attachment.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await attachment.arrayBuffer()), photo);

  const retainedQuestion = await post('/api/questions', buildForm(), author);
  assert.equal(retainedQuestion.status, 201);
  const { id: questionId }: { id: string } = await retainedQuestion.json();
  assert.equal((await post('/api/game/join', { name: 'Игрок' })).status, 200);
  assert.equal((await post('/api/game/start', { code: hostCode })).status, 200);
  assert.equal((await request(detail, { method: 'DELETE', cookie: admin })).status, 409);
  time += 2 * (questionPrepareTimeMs + questionTimeMs + revealTimeMs);
  assert.equal((await request(detail, { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await request(detail, { cookie: admin })).status, 404);
  const remaining: AdminQuestionSummary[] = await (
    await request('/admin/api/questions', { cookie: admin })
  ).json();
  assert.deepEqual(
    remaining.map(entry => entry.id),
    [questionId],
  );
  await assert.rejects(stat(join(dataDirectory, id)), { code: 'ENOENT' });

  const reset = (mode: string, sessionId: string | null, session = admin) =>
    post('/admin/api/game/reset', { mode, sessionId }, session);
  const gameState = async (playerCookie?: string): Promise<GameStateView> =>
    (await request('/api/game', { cookie: playerCookie })).json();
  const finished = await gameState();
  assert.equal((await reset('clear', finished.sessionId, author)).status, 401);
  assert.equal((await reset('unknown', finished.sessionId)).status, 400);
  const restarted = await reset('restart', finished.sessionId);
  assert.equal(restarted.status, 200);
  const { sessionId: lobbyId }: { sessionId: string } = await restarted.json();
  assert.notEqual(lobbyId, finished.sessionId);
  assert.equal((await reset('clear', finished.sessionId)).status, 409);
  const afterRestart: AdminQuestionSummary[] = await (
    await request('/admin/api/questions', { cookie: admin })
  ).json();
  assert.deepEqual(
    afterRestart.map(entry => entry.id),
    [questionId],
  );

  const playerForm = new FormData();
  playerForm.set('name', 'Участник');
  playerForm.set('photo', new File([photo], 'avatar.jpg', { type: 'image/jpeg' }));
  const joined = await post('/api/game/join', playerForm);
  assert.equal(joined.status, 200);
  const player = extractCookie(joined);
  const secondQuestion = await post('/api/questions', buildForm(), author);
  assert.equal(secondQuestion.status, 201);
  const { id: secondQuestionId }: { id: string } = await secondQuestion.json();
  assert.equal((await post('/api/game/start', { code: hostCode })).status, 200);
  time += questionPrepareTimeMs;
  const playing = await gameState(player);
  assert.equal(playing.phase, 'question');
  assert.ok(playing.round);
  const answer = new FormData();
  answer.set('question-id', playing.round.id);
  answer.set('photo', new File([photo], 'answer.jpg', { type: 'image/jpeg' }));
  assert.equal((await post('/api/game/answer', answer, player)).status, 200);
  const cleared = await reset('clear', playing.sessionId);
  assert.equal(cleared.status, 200);
  const cleanLobby = await gameState(player);
  assert.notEqual(cleanLobby.sessionId, playing.sessionId);
  assert.equal(cleanLobby.phase, 'lobby');
  assert.deepEqual(cleanLobby.players, []);
  assert.equal(cleanLobby.player, null);
  assert.deepEqual(await (await request('/admin/api/questions', { cookie: admin })).json(), []);
  for (const directory of [questionId, secondQuestionId, 'player-photos', 'photo-answers']) {
    await assert.rejects(stat(join(dataDirectory, directory)), { code: 'ENOENT' });
  }
  assert.equal((await post('/api/questions', buildForm(), author)).status, 201);

  const logout = await request('/admin/api/session', { method: 'DELETE', cookie: admin });
  assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/);
});

test('a saved full reset finishes removing files before the new lobby accepts players', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'work-quiz-resume-reset-'));
  const questionId = '12345678-1234-1234-1234-123456789abc';
  await mkdir(join(directory, questionId));
  await mkdir(join(directory, 'photo-answers'));
  await writeFile(
    join(directory, 'game.json'),
    JSON.stringify({
      sessionId: 'new-lobby',
      phase: 'lobby',
      players: [],
      questions: [],
      questionIndex: -1,
      deadline: null,
      answers: {},
      resetPending: 'clear',
    }),
  );
  const api = await startTestApi({ dataDirectory: directory });
  t.after(async () => {
    await api.close();
    await rm(directory, { recursive: true, force: true });
  });
  const response = await fetch(`${api.origin}/api/game/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Новый участник' }),
  });
  assert.equal(response.status, 200);
  const state: GameStateView = await response.json();
  assert.deepEqual(state.players, ['Новый участник']);
  const saved: { resetPending?: string } = JSON.parse(await readFile(join(directory, 'game.json'), 'utf8'));
  assert.equal(saved.resetPending, undefined);
  await assert.rejects(stat(join(directory, questionId)), { code: 'ENOENT' });
  await assert.rejects(stat(join(directory, 'photo-answers')), { code: 'ENOENT' });
});

test('admin can set the organizer code and it persists across restarts', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-organizer-code-'));
  const initialHostCode = 'initial-organizer-code';
  let api = await startTestApi({ dataDirectory, hostCode: initialHostCode });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const request = (
    path: string,
    options: { method?: string; cookie?: string; body?: unknown } = {},
  ) =>
    fetch(api.origin + path, {
      method: options.method,
      headers: {
        ...(options.cookie && { Cookie: options.cookie }),
        ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  assert.equal((await request('/admin/api/organizer-code')).status, 401);
  assert.equal(
    (await request('/admin/api/organizer-code', { method: 'PUT', body: { code: 'abc' } })).status,
    401,
  );

  const login = await request('/admin/api/session', {
    method: 'POST',
    body: { username: 'admin', password: 'admin' },
  });
  assert.equal(login.status, 200);
  const admin = extractCookie(login);

  const initialStatus = await request('/admin/api/organizer-code', { cookie: admin });
  assert.equal(initialStatus.status, 200);
  assert.deepEqual(await initialStatus.json(), { custom: false });

  assert.equal(
    (
      await request('/admin/api/organizer-code', {
        method: 'PUT',
        cookie: admin,
        body: { code: '   ' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('/admin/api/organizer-code', {
        method: 'PUT',
        cookie: admin,
        body: { code: 'x'.repeat(129) },
      })
    ).status,
    400,
  );

  const seedQuestion = async (): Promise<void> => {
    const questionId = '11111111-1111-4111-8111-111111111111';
    const directory = join(dataDirectory, questionId);
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, 'question.json'),
      JSON.stringify({
        id: questionId,
        text: 'Тестовый вопрос?',
        format: 'text',
        submittedAt: new Date().toISOString(),
        answers: [
          { text: 'Да', correct: true },
          { text: 'Нет', correct: false },
        ],
      }),
    );
  };

  await seedQuestion();
  assert.equal(
    (await request('/api/game/join', { method: 'POST', body: { name: 'Игрок' } })).status,
    200,
  );
  const oldStart = await request('/api/game/start', {
    method: 'POST',
    body: { code: initialHostCode },
  });
  assert.equal(oldStart.status, 200);
  const oldOrganizerCookie = extractCookie(oldStart);
  const started: GameStateView = await oldStart.json();

  const update = await request('/admin/api/organizer-code', {
    method: 'PUT',
    cookie: admin,
    body: { code: '  updated-host-2026  ' },
  });
  assert.equal(update.status, 200);
  assert.deepEqual(await update.json(), { custom: true });

  // Previous organizer cookie is invalidated after host code rotation.
  const pauseWithOldCookie = await request('/api/game/pause', {
    method: 'POST',
    cookie: oldOrganizerCookie,
    body: { sessionId: started.sessionId, paused: true },
  });
  assert.equal(pauseWithOldCookie.status, 403);

  // Old host code is rejected; new trimmed host code works.
  assert.equal(
    (
      await request('/api/game/pause', {
        method: 'POST',
        body: { code: initialHostCode, sessionId: started.sessionId, paused: true },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request('/api/game/pause', {
        method: 'POST',
        body: { code: 'updated-host-2026', sessionId: started.sessionId, paused: true },
      })
    ).status,
    200,
  );

  // Full game clear reset preserves the custom organizer code.
  assert.equal(
    (
      await request('/admin/api/game/reset', {
        method: 'POST',
        cookie: admin,
        body: { mode: 'clear', sessionId: started.sessionId },
      })
    ).status,
    200,
  );

  // Restart API with the same dataDirectory and original env hostCode.
  await api.close();
  api = await startTestApi({ dataDirectory, hostCode: initialHostCode });

  const relogin = await request('/admin/api/session', {
    method: 'POST',
    body: { username: 'admin', password: 'admin' },
  });
  const restartedAdmin = extractCookie(relogin);
  const restartedStatus = await request('/admin/api/organizer-code', { cookie: restartedAdmin });
  assert.deepEqual(await restartedStatus.json(), { custom: true });

  await seedQuestion();
  assert.equal(
    (await request('/api/game/join', { method: 'POST', body: { name: 'Игрок 2' } })).status,
    200,
  );
  assert.equal(
    (await request('/api/game/start', { method: 'POST', body: { code: initialHostCode } })).status,
    403,
  );
  assert.equal(
    (await request('/api/game/start', { method: 'POST', body: { code: 'updated-host-2026' } }))
      .status,
    200,
  );
});

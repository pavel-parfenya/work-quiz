import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createQuizServer } from '../server.js';
import { questionPrepareTimeMs, questionTimeMs, revealTimeMs } from '../public/formats.js';

test('admin can list, view and delete questions, and media and mutations require an admin session', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-admin-'));
  const hostCode = 'organizer-test';
  let time = Date.now();
  const server = createQuizServer({ dataDirectory, hostCode, now: () => time }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (path, { method, cookie, body } = {}) => fetch(origin + path, {
    method,
    headers: {
      ...(cookie && { Cookie: cookie }),
      ...(body && !(body instanceof FormData) && { 'Content-Type': 'application/json' }),
    },
    body: body && (body instanceof FormData ? body : JSON.stringify(body)),
  });
  const post = (path, body, cookie) => request(path, { method: 'POST', cookie, body });
  const cookie = response => response.headers.get('set-cookie').split(';')[0];

  assert.equal((await request('/admin')).status, 200);
  assert.equal((await request('/admin/api/questions')).status, 401);
  assert.equal((await post('/admin/api/session', { username: 'admin', password: 'wrong' })).status, 401);
  const login = await post('/admin/api/session', { username: 'admin', password: 'admin' });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /Path=\/admin; HttpOnly; SameSite=Strict; Max-Age=/);
  const admin = cookie(login);
  const forged = admin.slice(0, -1) + (admin.endsWith('A') ? 'B' : 'A');
  assert.equal((await request('/admin/api/questions', { cookie: forged })).status, 401);
  assert.deepEqual(await (await request('/admin/api/questions', { cookie: admin })).json(), []);

  const author = cookie(await post('/api/question-author', { name: 'Автор' }));
  const photo = await readFile(new URL('./fixtures/player-photo.jpg', import.meta.url));
  const form = new FormData();
  for (const [name, value] of Object.entries({
    author: 'Автор', format: 'photo', question: 'Что на фото?',
    'question-media': new File([photo], 'question.jpg'),
    'answer-mode': 'photo', 'reference-photo': new File([photo], 'reference.jpg'),
  })) form.set(name, value);
  const created = await post('/api/questions', form, author);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const detail = `/admin/api/questions/${id}`;
  const media = detail + '/media/reference-photo.jpg';
  assert.equal((await request(`/admin/questions/${id}`)).status, 200);
  assert.equal((await request(detail, { cookie: author })).status, 401);
  assert.equal((await request(detail, { method: 'DELETE', cookie: author })).status, 401);
  assert.equal((await request(media)).status, 401);
  assert.equal((await request(`/api/game/media/${id}/reference-photo.jpg`)).status, 404);

  const [row] = await (await request('/admin/api/questions', { cookie: admin })).json();
  assert.equal(row.id, id);
  assert.equal(row.author, 'Автор');
  assert.equal(row.text, 'Что на фото?');
  assert.equal('openAnswer' in row, false);
  const question = await (await request(detail, { cookie: admin })).json();
  assert.deepEqual(question.openAnswer, { type: 'photo', photo: 'reference-photo.jpg' });
  assert.equal((await request(detail + '/media/answer-photo-1.jpg', { cookie: admin })).status, 404);
  const attachment = await request(media, { cookie: admin });
  assert.equal(attachment.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await attachment.arrayBuffer()), photo);

  const retainedQuestion = await post('/api/questions', form, author);
  assert.equal(retainedQuestion.status, 201);
  const { id: questionId } = await retainedQuestion.json();
  assert.equal((await post('/api/game/join', { name: 'Игрок' })).status, 200);
  assert.equal((await post('/api/game/start', { code: hostCode })).status, 200);
  assert.equal((await request(detail, { method: 'DELETE', cookie: admin })).status, 409);
  time += 2 * (questionPrepareTimeMs + questionTimeMs + revealTimeMs);
  assert.equal((await request(detail, { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await request(detail, { cookie: admin })).status, 404);
  assert.deepEqual((await (await request('/admin/api/questions', { cookie: admin })).json()).map(row => row.id), [questionId]);
  await assert.rejects(stat(join(dataDirectory, id)), { code: 'ENOENT' });

  const reset = (mode, sessionId, session = admin) => post('/admin/api/game/reset', { mode, sessionId }, session);
  const gameState = async player => (await request('/api/game', { cookie: player })).json();
  const finished = await gameState();
  assert.equal((await reset('clear', finished.sessionId, author)).status, 401);
  assert.equal((await reset('unknown', finished.sessionId)).status, 400);
  const restarted = await reset('restart', finished.sessionId);
  assert.equal(restarted.status, 200);
  const { sessionId: lobbyId } = await restarted.json();
  assert.notEqual(lobbyId, finished.sessionId);
  assert.equal((await reset('clear', finished.sessionId)).status, 409);
  assert.deepEqual((await (await request('/admin/api/questions', { cookie: admin })).json()).map(row => row.id), [questionId]);

  const playerForm = new FormData();
  playerForm.set('name', 'Участник');
  playerForm.set('photo', new File([photo], 'avatar.jpg', { type: 'image/jpeg' }));
  const joined = await post('/api/game/join', playerForm);
  assert.equal(joined.status, 200);
  const player = cookie(joined);
  const secondQuestion = await post('/api/questions', form, author);
  assert.equal(secondQuestion.status, 201);
  const { id: secondQuestionId } = await secondQuestion.json();
  assert.equal((await post('/api/game/start', { code: hostCode })).status, 200);
  time += questionPrepareTimeMs;
  const playing = await gameState(player);
  assert.equal(playing.phase, 'question');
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
  assert.equal((await post('/api/questions', form, author)).status, 201);

  const logout = await request('/admin/api/session', { method: 'DELETE', cookie: admin });
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
});

test('a saved full reset finishes removing files before the new lobby accepts players', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'work-quiz-resume-reset-'));
  const questionId = '12345678-1234-1234-1234-123456789abc';
  await mkdir(join(directory, questionId));
  await mkdir(join(directory, 'photo-answers'));
  await writeFile(join(directory, 'game.json'), JSON.stringify({
    sessionId: 'new-lobby', phase: 'lobby', players: [], questions: [], questionIndex: -1,
    deadline: null, answers: {}, resetPending: 'clear',
  }));
  const server = createQuizServer({ dataDirectory: directory }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/game/join`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Новый участник' }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).players, ['Новый участник']);
  assert.equal(JSON.parse(await readFile(join(directory, 'game.json'), 'utf8')).resetPending, undefined);
  await assert.rejects(stat(join(directory, questionId)), { code: 'ENOENT' });
  await assert.rejects(stat(join(directory, 'photo-answers')), { code: 'ENOENT' });
});

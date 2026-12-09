import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createQuizServer } from '../server.js';

test('only the organizer can freeze and resume a game without losing time or answers', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-pause-'));
  const questionId = randomUUID();
  const directory = join(dataDirectory, questionId);
  await mkdir(directory);
  await writeFile(join(directory, 'question.json'), JSON.stringify({
    id: questionId, text: 'Вопрос', format: 'text', submittedAt: new Date().toISOString(),
    answers: [{ text: 'Верно', correct: true }, { text: 'Неверно', correct: false }],
  }));

  const hostCode = 'pause-test-code';
  let time = Date.now();
  const options = { dataDirectory, hostCode, now: () => time };
  let server = createQuizServer(options).listen(0, '127.0.0.1');
  const stop = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    await stop();
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const url = path => `http://127.0.0.1:${server.address().port}/api/game${path}`;
  const post = (path, data, cookie) => fetch(url(path), {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(data),
  });
  const state = async cookie => (await fetch(url(''), { headers: cookie ? { Cookie: cookie } : {} })).json();
  const cookie = response => response.headers.get('set-cookie').split(';')[0];
  const first = cookie(await post('/join', { name: 'Оля' }));
  const second = cookie(await post('/join', { name: 'Ира' }));
  const start = await post('/start', { code: hostCode });
  assert.equal(start.status, 200);
  assert.match(start.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  const organizer = cookie(start);
  const started = await start.json();
  const { sessionId } = started;
  assert.equal((await state(organizer)).canControl, true);
  assert.equal((await state(first)).canControl, undefined);

  const answer = { questionId, selected: [0] };
  const pause = { sessionId, paused: true };
  assert.equal((await post('/answer', answer, first)).status, 200);
  time = started.deadline - 4_000;
  assert.equal((await post('/pause', pause, first)).status, 403);
  assert.equal((await post('/pause', { ...pause, sessionId: 'stale' }, organizer)).status, 409);
  const stopped = await (await post('/pause', pause, organizer)).json();
  assert.equal(stopped.pausedAt, time);
  assert.equal(stopped.round.answeredCount, 1);
  time += 60_000;
  assert.equal((await post('/pause', pause, organizer)).status, 200);
  assert.equal((await post('/answer', answer, second)).status, 409);
  assert.equal((await state(second)).deadline, started.deadline);

  await stop();
  server = createQuizServer(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const restored = await state(second);
  assert.equal(restored.pausedAt, stopped.pausedAt);
  assert.equal(restored.phase, 'question');
  assert.equal(restored.round.answeredCount, 1);
  const resume = { sessionId, paused: false };
  assert.equal((await post('/pause', resume, organizer)).status, 403);
  const response = await post('/pause', { ...resume, code: hostCode });
  const running = await response.json();
  assert.equal(running.pausedAt, null);
  assert.equal(running.deadline, time + 4_000);
  assert.equal(running.round.openedAt - started.round.openedAt, 60_000);
  time += 500;
  assert.equal((await (await post('/pause', resume, cookie(response))).json()).deadline, running.deadline);
  assert.equal((await (await post('/answer', answer, second)).json()).phase, 'reveal');
  assert.equal((await state(first)).player.score, 1);
});

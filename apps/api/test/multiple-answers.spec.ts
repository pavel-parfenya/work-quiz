import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { questionPrepareTimeMs, type GameStateView } from '@work-quiz/shared';
import { startTestApi } from './test-app.helper';

test('round view exposes correctCount only for questions with multiple correct answers', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-multi-count-'));
  const multiId = randomUUID();
  await mkdir(join(dataDirectory, multiId));
  await writeFile(
    join(dataDirectory, multiId, 'question.json'),
    JSON.stringify({
      id: multiId,
      text: 'Выбери три правильных',
      format: 'text',
      submittedAt: new Date().toISOString(),
      answers: [
        { text: 'А', correct: true },
        { text: 'Б', correct: true },
        { text: 'В', correct: false },
        { text: 'Г', correct: true },
      ],
    }),
  );

  const hostCode = 'multi-count-code';
  let time = Date.now();
  const api = await startTestApi({ dataDirectory, hostCode, now: () => time });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  await fetch(`${api.origin}/api/game/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Игрок' }),
  });
  const start = await fetch(`${api.origin}/api/game/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: hostCode }),
  });
  assert.equal(start.status, 200);

  time += questionPrepareTimeMs;
  const state: GameStateView = await (await fetch(`${api.origin}/api/game`)).json();
  assert.equal(state.phase, 'question');
  assert.equal(state.round?.multiple, true);
  assert.equal(state.round?.correctCount, 3);
  assert.equal(state.round?.correct, undefined);
});

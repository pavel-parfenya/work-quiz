import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  finalBetTimeMs,
  finalRouletteTimeMs,
  roulettePocketCount,
  type GameStateView,
} from '@work-quiz/shared';
import { startTestApi } from './test-app.helper';

test('final roulette settles one hidden draw and changes only the staked balances', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-final-roulette-'));
  const sessionId = 'roulette-test';
  const hostCode = 'organizer-test';
  const players = ['Зеро', 'Красное', 'Пропуск', 'Время', 'Без баланса'].map((name, index) => ({
    id: `player-${index}`,
    token: String(index).repeat(43),
    name,
    score: index < 4 ? 60 : 0,
  }));
  let time = Date.now();
  let draws = 0;
  await writeFile(
    join(dataDirectory, 'game.json'),
    JSON.stringify({
      sessionId,
      players,
      phase: 'reveal',
      questionIndex: 0,
      questions: [{ id: 'one', answers: [] }],
      answers: {},
      deadline: time,
    }),
  );

  const api = await startTestApi({
    dataDirectory,
    hostCode,
    now: () => time,
    randomIndex(limit) {
      assert.equal(limit, roulettePocketCount);
      draws++;
      return 0;
    },
  });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const url = `${api.origin}/api/game`;
  const headers = (index?: number): Record<string, string> =>
    index === undefined ? {} : { Cookie: `quiz_player=${players[index].token}` };
  const state = async (index?: number): Promise<GameStateView> =>
    (await fetch(url, { headers: headers(index) })).json();
  const post = (path: string, data: unknown, index?: number) =>
    fetch(`${url}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers(index) },
      body: JSON.stringify(data),
    });
  const bet = (index: number | undefined, choice: unknown) =>
    post('final-bet', { sessionId, bet: choice }, index);

  const zero = { color: 'zero', cents: 3_000 };
  const red = { color: 'red', cents: 10_000 };

  const opened = await state();
  assert.equal(opened.phase, 'final-bet');
  assert.deepEqual(opened.finalBet, { responded: 0, eligible: 4 });
  assert.equal(opened.roulette, undefined);
  assert.equal(draws, 0);
  assert.equal((await bet(undefined, zero)).status, 403);
  assert.equal((await bet(4, zero)).status, 409);
  for (const invalid of [
    { color: 'green', cents: 100 },
    { color: 'red', cents: 1.5 },
    { color: 'red', cents: 0 },
    { ...red, cents: 10_001 },
  ]) {
    assert.equal((await bet(0, invalid)).status, 400);
  }
  assert.equal((await post('pause', { code: hostCode, sessionId, paused: true })).status, 200);
  assert.equal((await bet(0, zero)).status, 409);
  time += finalBetTimeMs;
  assert.equal((await state()).phase, 'final-bet');
  assert.equal((await post('pause', { code: hostCode, sessionId, paused: false })).status, 200);

  assert.equal((await bet(0, zero)).status, 200);
  assert.equal((await bet(0, zero)).status, 200);
  assert.equal((await bet(0, red)).status, 409);
  assert.deepEqual((await state(0)).finalBet?.choice, zero);
  assert.equal((await state(1)).finalBet?.choice, undefined);
  assert.equal((await bet(1, red)).status, 200);
  assert.equal((await bet(2, null)).status, 200);
  assert.equal((await state()).roulette, undefined);

  time += finalBetTimeMs;
  const spin = await state();
  assert.equal(spin.phase, 'final-spin');
  assert.equal(spin.roulette?.winner, 0);
  assert.equal(spin.roulette?.bet, null);
  assert.deepEqual((await state(1)).roulette?.bet, red);
  assert.equal((await state(0)).player?.score, 1);
  assert.equal((await bet(3, red)).status, 409);

  time += finalRouletteTimeMs;
  const finished = await state();
  assert.equal(finished.phase, 'finished');
  assert.equal(finished.finalLeaderboard?.rouletteColor, 'zero');
  assert.deepEqual(
    Object.fromEntries((finished.results ?? []).map(({ name, score }) => [name, score])),
    { Зеро: 1.3, Пропуск: 1, Время: 1, 'Без баланса': 0, Красное: 0 },
  );
  assert.deepEqual((await state()).results, finished.results);
  assert.equal(draws, 1);
});

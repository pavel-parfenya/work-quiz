import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  leaderboardTimeMs,
  playerVoteTimeMs,
  rouletteTimeMs,
  type GameStateView,
} from '@work-quiz/shared';
import { startTestApi } from './test-app.helper';

const sessionId = 'voting-session';
const roundIndex = 3;
const names = ['Оля', 'Макс', 'Лена'];
const hostCode = 'vote-test-code';

async function openVote(t: TestContext, playerCount = names.length) {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-player-vote-'));
  const players = names.slice(0, playerCount).map((name, index) => ({
    id: `player-${index}`,
    token: String(index).repeat(43),
    name,
    score: 0,
  }));
  const questions = Array.from({ length: 4 }, (_, index) => ({
    id: `question-${index}`,
    answers: [],
  }));
  let time = Date.now();
  await writeFile(
    join(dataDirectory, 'game.json'),
    JSON.stringify({
      sessionId,
      phase: 'reveal',
      questionIndex: roundIndex - 1,
      deadline: time,
      questions,
      players,
      answers: {},
      nextEventRound: roundIndex,
    }),
  );

  const api = await startTestApi({
    dataDirectory,
    hostCode,
    now: () => time,
    randomIndex: limit => limit - 1,
  });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const url = `${api.origin}/api/game`;
  const headers = (voter?: number): Record<string, string> =>
    voter === undefined ? {} : { Cookie: `quiz_player=${players[voter].token}` };
  return {
    state: async (voter?: number): Promise<GameStateView> =>
      (await fetch(url, { headers: headers(voter) })).json(),
    vote: (voter: number | undefined, index: number, round = roundIndex) =>
      fetch(`${url}/player-vote`, {
        method: 'POST',
        headers: { ...headers(voter), 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, roundIndex: round, index }),
      }),
    setPaused: (paused: boolean) =>
      fetch(`${url}/pause`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, code: hostCode, paused }),
      }),
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
  };
}

test('only players can vote once for someone else, and the winner is paid once', async t => {
  const { state, vote, setPaused, advance } = await openVote(t);
  const screen = await state();
  assert.equal(screen.phase, 'player-vote');
  assert.equal((screen.deadline ?? 0) - screen.serverTime, playerVoteTimeMs);
  assert.deepEqual(screen.playerVote, {
    title: 'Приз зрительских симпатий',
    description: 'Победитель получает +$50',
    roundIndex,
    votedCount: 0,
  });
  assert.deepEqual(
    (await state(0)).playerVote?.candidates?.map(candidate => candidate.name),
    ['Макс', 'Лена'],
  );
  assert.equal((await vote(undefined, 1)).status, 403);
  assert.equal((await vote(0, 0)).status, 400);
  assert.equal((await vote(0, 3)).status, 400);
  assert.equal((await vote(0, 1, roundIndex - 1)).status, 409);

  assert.equal((await vote(0, 1)).status, 200);
  assert.equal((await setPaused(true)).status, 200);
  advance(playerVoteTimeMs);
  assert.equal((await vote(1, 0)).status, 409);
  assert.equal((await state()).playerVote?.votedCount, 1);
  assert.equal((await setPaused(false)).status, 200);
  assert.equal((await vote(0, 1)).status, 200);
  assert.equal((await vote(0, 2)).status, 409);
  assert.equal((await state(0)).playerVote?.selectedIndex, 1);
  assert.equal((await state(1)).playerVote?.selectedIndex, null);
  assert.equal((await state()).playerVote?.votedCount, 1);

  const responses = await Promise.all([vote(1, 0), vote(2, 1), vote(2, 1)]);
  assert.deepEqual(
    responses.map(response => response.status),
    [200, 200, 200],
  );
  const result = await state();
  assert.equal(result.phase, 'event');
  assert.equal((result.deadline ?? 0) - result.serverTime, leaderboardTimeMs);
  assert.equal(result.leaderboard?.event?.playerName, 'Макс');
  assert.equal((await state(1)).player?.score, 0.5);
  assert.equal((await state(0)).player?.score, 0);
  advance(leaderboardTimeMs);
  assert.equal((await state()).phase, 'leaderboard');
  advance(leaderboardTimeMs);
  assert.equal((await state()).round?.index, 4);
  assert.equal((await vote(2, 1)).status, 409);
});

test('a timed-out tie awards one prize, an empty vote awards none, and solo games skip the vote', async t => {
  await t.test('tie', async t => {
    const { state, vote, advance } = await openVote(t);
    assert.equal((await vote(0, 1)).status, 200);
    assert.equal((await vote(1, 0)).status, 200);
    advance(playerVoteTimeMs);
    assert.equal((await vote(2, 0)).status, 409);
    const spinning = await state(1);
    assert.equal(spinning.phase, 'roulette');
    assert.deepEqual(spinning.roulette?.candidates, ['Оля', 'Макс']);
    assert.equal(spinning.roulette?.winner, 1);
    assert.equal(spinning.player?.score, 0);
    advance(rouletteTimeMs);
    const result = await state();
    assert.equal(result.leaderboard?.event?.playerName, 'Макс');
    assert.deepEqual(
      result.leaderboard?.entries.map(entry => entry.score),
      [0.5, 0, 0],
    );
  });

  await t.test('no votes', async t => {
    const { state, advance } = await openVote(t);
    await state();
    advance(playerVoteTimeMs);
    const result = await state();
    assert.equal(result.leaderboard?.event?.playerName, null);
    assert.equal(result.leaderboard?.event?.description, 'Никто не проголосовал');
    assert.ok(result.leaderboard?.entries.every(entry => entry.score === 0));
  });

  await t.test('solo', async t => {
    const { state } = await openVote(t, 1);
    const result = await state();
    assert.equal(result.phase, 'event');
    assert.equal(result.leaderboard?.event?.title, 'Подарки подорожали');
  });
});

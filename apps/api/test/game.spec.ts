import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  leaderboardTimeMs,
  mascots,
  revealTimeMs,
  rouletteTimeMs,
  type GameStateView,
} from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

const avatar = readFileSync(join(__dirname, 'fixtures/player-photo.jpg'));

function questionForm(question: string): FormData {
  const form = new FormData();
  form.set('format', 'text');
  form.set('category', 'foundevs');
  form.set('question', question);
  for (const [id, text] of [
    ['1', 'Мандарины'],
    ['2', 'Гирлянда'],
    ['3', 'Тикеты'],
    ['4', 'Пул-реквесты'],
  ]) {
    form.append('answer', id);
    form.set(`answer-type-${id}`, 'text');
    form.set(`answer-text-${id}`, text);
  }
  form.append('correct', '1');
  form.append('correct', '2');
  return form;
}

test('race events update shared standings after two or three questions and survive a restart', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-game-'));
  const hostCode = 'sosiloh';
  let time = Date.now();
  const eventChoices = [1, 0, 0, 0, 1, 0, 1];
  const config = {
    dataDirectory,
    now: () => time,
    randomIndex(limit: number): number {
      const choice = eventChoices.shift();
      assert.ok(choice !== undefined && choice >= 0 && choice < limit);
      return choice;
    },
  };
  let api = await startTestApi(config);
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const post = (path: string, data: unknown, cookie?: string) =>
    fetch(`${api.origin}/api/game${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(data),
    });
  const state = async (cookie?: string): Promise<GameStateView> =>
    (
      await fetch(`${api.origin}/api/game`, {
        headers: cookie ? { Cookie: cookie } : {},
      })
    ).json();
  const author = 'Автор вопроса';

  async function submitQuestion(question: string): Promise<Response> {
    const login = await fetch(`${api.origin}/api/question-author`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: author }),
    });
    const body = questionForm(question);
    body.set('author', author);
    return fetch(`${api.origin}/api/questions`, {
      method: 'POST',
      headers: { Cookie: extractCookie(login) },
      body,
    });
  }

  function joinWithPhoto(name: string, bytes: Buffer, mascot?: string): Promise<Response> {
    const form = new FormData();
    form.set('name', name);
    if (mascot) form.set('mascot', mascot);
    form.set('photo', new Blob([bytes], { type: 'image/jpeg' }), 'picture.jpg');
    return fetch(`${api.origin}/api/game/join`, { method: 'POST', body: form });
  }

  async function joinPlayer(name: string, mascot?: string, photo?: Buffer): Promise<string> {
    const response = photo
      ? await joinWithPhoto(name, photo, mascot)
      : await post('/join', { name, mascot });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Lax/);
    return extractCookie(response);
  }

  const stored = await Promise.all(
    Array.from({ length: 7 }, (_, index) => submitQuestion(`Новогодний вопрос ${index + 1}`)),
  );
  assert.ok(stored.every(response => response.status === 201));
  const storedIds = await Promise.all(
    stored.map(async response => {
      const body: { id: string } = await response.json();
      return body.id;
    }),
  );

  assert.equal(mascots.size, 30);
  assert.equal((await post('/join', { name: 'Чужой маскот', mascot: 'unknown' })).status, 400);
  assert.equal((await joinWithPhoto('Чужой маскот', avatar, 'unknown')).status, 400);
  assert.equal((await joinWithPhoto('Испорченное фото', Buffer.from('not a photo'))).status, 400);

  const firstMascot = '30-kettle';
  const secondMascot = '07-capybara';
  const first = await joinPlayer('Саша', firstMascot, avatar);
  const second = await joinPlayer('Оля', secondMascot);
  assert.equal((await post('/join', { name: 'саша' })).status, 409);

  const lobbyWithPhotos = await state(first);
  const avatarPath = lobbyWithPhotos.player?.photo ?? '';
  assert.deepEqual(lobbyWithPhotos.players, ['Саша', 'Оля']);
  assert.deepEqual(lobbyWithPhotos.playerPhotos, [avatarPath, null]);
  assert.deepEqual(lobbyWithPhotos.playerMascots, [firstMascot, secondMascot]);
  assert.equal(lobbyWithPhotos.player?.mascot, firstMascot);
  assert.match(avatarPath, /^\/api\/game\/player-photo\/[\da-f-]{36}\.jpg$/);
  const photo = await fetch(api.origin + avatarPath);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), avatar);

  const third = await joinPlayer('Макс', '19-dinosaur');
  assert.equal((await post('/start', { code: 'wrong' })).status, 403);
  const started = await post('/start', { code: hostCode });
  assert.equal(started.status, 200);
  const active: GameStateView = await started.json();
  assert.equal(active.phase, 'question');
  assert.equal(active.deadline, time + 30_000);
  assert.ok(active.round);
  assert.equal(active.round.total, 7);
  assert.equal(active.round.background, 'grid');
  assert.equal(active.round.author, author);
  assert.equal(active.round.backgroundPhoto, null);
  assert.ok(storedIds.includes(active.round.id));
  assert.equal('correct' in active.round, false);
  assert.equal('token' in active, false);
  assert.equal((await post('/reset', { code: hostCode, sessionId: active.sessionId })).status, 409);
  assert.equal((await post('/join', { name: 'Опоздавший' })).status, 409);
  assert.equal((await submitQuestion('Поздний вопрос')).status, 409);

  const answer = { questionId: active.round.id, selected: [0, 1, 2] };
  assert.equal((await post('/answer', answer)).status, 403);
  assert.equal((await post('/answer', { ...answer, selected: [0, 0] }, first)).status, 400);
  const replies = await Promise.all([
    post('/answer', answer, first),
    post('/answer', answer, second),
    post('/answer', { ...answer, selected: [0, 1] }, third),
  ]);
  assert.deepEqual(
    replies.map(response => response.status),
    [200, 200, 200],
  );

  const revealed = await state(first);
  assert.equal(revealed.phase, 'reveal');
  assert.equal(revealed.deadline, time + revealTimeMs);
  assert.equal(revealed.leaderboard, undefined);
  assert.deepEqual(revealed.round?.correct, [0, 1]);
  assert.equal(revealed.player?.score, 0.5);
  assert.equal((await post('/answer', answer, first)).status, 200);
  assert.equal((await state(first)).player?.score, 0.5);

  async function answerRound(roundState: GameStateView, index: number, picks: number[][]): Promise<void> {
    assert.equal(roundState.phase, 'question');
    assert.ok(roundState.round);
    assert.equal(roundState.round.index, index);
    assert.equal(roundState.leaderboard, undefined);
    const roundId = roundState.round.id;
    const votes = await Promise.all(
      [first, second, third].map((playerCookie, playerIdx) =>
        post('/answer', { questionId: roundId, selected: picks[playerIdx] }, playerCookie),
      ),
    );
    assert.ok(votes.every(response => response.status === 200));
  }

  const firstScores = [
    [0, 1, 2],
    [0, 1, 2],
    [0, 1],
  ];
  time += revealTimeMs;
  await answerRound(await state(), 2, firstScores);
  time += revealTimeMs;
  const thirdRound = await state();
  await answerRound(thirdRound, 3, firstScores);
  time += revealTimeMs;

  const bitcoin = await state();
  assert.equal(bitcoin.phase, 'event');
  assert.equal(bitcoin.deadline, time + leaderboardTimeMs);
  assert.equal(bitcoin.round, undefined);
  assert.deepEqual(bitcoin.leaderboard?.event, {
    title: 'Биткоин упал',
    description: 'У всех игроков −10% от баланса',
    playerName: null,
  });
  assert.deepEqual(
    bitcoin.leaderboard?.entries.map(({ previousScore, score }) => [previousScore, score]),
    [
      [3, 2.7],
      [1.5, 1.35],
      [1.5, 1.35],
    ],
  );
  assert.deepEqual((await state(first)).leaderboard, bitcoin.leaderboard);
  assert.equal(
    (await post('/answer', { ...answer, questionId: thirdRound.round?.id }, first)).status,
    200,
  );
  assert.equal((await state(first)).player?.score, 1.35);

  await api.close();
  const savedPath = join(dataDirectory, 'game.json');
  const savedGame: { sessionId?: string } = JSON.parse(await readFile(savedPath, 'utf8'));
  delete savedGame.sessionId;
  await writeFile(savedPath, JSON.stringify(savedGame));
  api = await startTestApi(config);
  time += leaderboardTimeMs - 1;
  const restored = await state(first);
  assert.equal(restored.phase, 'event');
  assert.deepEqual(restored.leaderboard, bitcoin.leaderboard);
  assert.equal(restored.player?.photo, avatarPath);
  assert.equal(restored.player?.mascot, firstMascot);

  time += 1;
  const racing = await state();
  assert.equal(racing.phase, 'leaderboard');
  assert.equal(racing.deadline, time + leaderboardTimeMs);
  assert.equal(racing.round, undefined);
  assert.deepEqual(racing.leaderboard, {
    openedAt: time,
    roundIndex: 3,
    total: 7,
    entries: [
      { name: 'Макс', mascot: '19-dinosaur', score: 2.7, place: 1, previousPlace: 1, previousIndex: 2, previousScore: 0 },
      { name: 'Саша', mascot: firstMascot, photo: avatarPath, score: 1.35, place: 2, previousPlace: 1, previousIndex: 0, previousScore: 0 },
      { name: 'Оля', mascot: secondMascot, score: 1.35, place: 2, previousPlace: 1, previousIndex: 1, previousScore: 0 },
    ],
  });
  assert.deepEqual((await state(first)).leaderboard, racing.leaderboard);

  time += leaderboardTimeMs;
  const next = await state(second);
  assert.equal(next.phase, 'question');
  assert.equal(next.round?.index, 4);
  assert.equal(next.round?.openedAt, time);
  assert.equal(next.player?.score, 1.35);
  assert.equal(next.round?.selected, null);

  time += 30_000;
  assert.equal((await state()).phase, 'reveal');
  assert.equal(
    (await post('/answer', { questionId: next.round?.id, selected: [0] }, second)).status,
    409,
  );
  time += revealTimeMs;
  const secondScores = [[0, 1], [0], [2]];
  await answerRound(await state(), 5, secondScores);
  time += revealTimeMs;
  const spinning = await state(second);
  assert.equal(spinning.phase, 'roulette');
  assert.equal(spinning.deadline, time + rouletteTimeMs);
  assert.deepEqual(spinning.roulette, {
    title: 'Сокращение',
    description: 'Случайный игрок теряет до $100',
    roundIndex: 5,
    candidates: ['Саша', 'Оля', 'Макс'],
    winner: 1,
  });
  assert.deepEqual((await state()).roulette, spinning.roulette);
  assert.equal(spinning.player?.score, 1.85);

  await api.close();
  api = await startTestApi(config);
  time += rouletteTimeMs - 1;
  assert.deepEqual((await state()).roulette, spinning.roulette);
  time += 1;
  const layoff = await state(second);
  assert.equal(layoff.phase, 'event');
  assert.equal(layoff.leaderboard?.roundIndex, 5);
  assert.deepEqual(layoff.leaderboard?.event, {
    title: 'Сокращение',
    description: 'Случайный игрок теряет до $100',
    playerName: 'Оля',
  });
  assert.deepEqual(
    layoff.leaderboard?.entries.map(({ name, previousScore, score }) => [name, previousScore, score]),
    [
      ['Макс', 2.7, 2.7],
      ['Саша', 2.35, 2.35],
      ['Оля', 1.85, 0.85],
    ],
  );
  assert.equal(layoff.player?.score, 0.85);

  time += leaderboardTimeMs;
  await answerRound(await state(), 6, secondScores);
  time += revealTimeMs;
  const secondRace = await state();
  assert.equal(secondRace.phase, 'leaderboard');
  assert.equal(secondRace.leaderboard?.roundIndex, 6);
  assert.deepEqual(
    secondRace.leaderboard?.entries.map(({ name, previousScore, score, previousPlace, place }) => [
      name,
      previousScore,
      score,
      previousPlace,
      place,
    ]),
    [
      ['Саша', 1.35, 3.35, 2, 1],
      ['Макс', 2.7, 2.7, 1, 2],
      ['Оля', 1.35, 1.35, 2, 3],
    ],
  );

  time += leaderboardTimeMs;
  await answerRound(await state(), 7, [[2], [0], [2]]);
  time += revealTimeMs;
  assert.equal((await state()).phase, 'final-bet');
  for (const playerCookie of [first, second, third]) {
    assert.equal(
      (await post('/final-bet', { sessionId: null, bet: null }, playerCookie)).status,
      200,
    );
  }

  const finished = await state();
  assert.equal(finished.phase, 'finished');
  assert.equal(finished.deadline, null);
  assert.equal(finished.leaderboard, undefined);
  assert.equal(finished.finalLeaderboard?.roundIndex, 7);
  assert.equal(finished.finalLeaderboard?.openedAt, time);
  assert.deepEqual(
    finished.finalLeaderboard?.entries.map(({ previousScore, score }) => [previousScore, score]),
    [
      [3.35, 3.35],
      [2.7, 2.7],
      [1.35, 1.85],
    ],
  );
  assert.deepEqual(finished.results, [
    { place: 1, name: 'Саша', score: 3.35, photo: avatarPath, mascot: firstMascot },
    { place: 2, name: 'Макс', score: 2.7, mascot: '19-dinosaur' },
    { place: 3, name: 'Оля', score: 1.85, mascot: secondMascot },
  ]);
  assert.equal(finished.sessionId, null);

  const resetPayload = { code: hostCode, sessionId: finished.sessionId };
  assert.equal((await post('/reset', { ...resetPayload, code: 'wrong' })).status, 403);
  assert.equal((await post('/reset', { ...resetPayload, sessionId: active.sessionId })).status, 409);
  assert.deepEqual((await state()).results, finished.results);

  const resets = await Promise.all([post('/reset', resetPayload), post('/reset', resetPayload)]);
  assert.deepEqual(
    resets.map(response => response.status).sort(),
    [200, 409],
  );
  const lobby = await state(first);
  assert.equal(lobby.phase, 'lobby');
  assert.notEqual(lobby.sessionId, finished.sessionId);
  assert.equal(lobby.deadline, null);
  assert.equal(lobby.player, null);
  assert.deepEqual(lobby.players, []);
  assert.equal('results' in lobby, false);
  assert.deepEqual(lobby.playerPhotos, []);
  assert.deepEqual(lobby.playerMascots, []);
  assert.equal((await fetch(api.origin + avatarPath)).status, 404);
  await assert.rejects(stat(join(dataDirectory, 'player-photos')), { code: 'ENOENT' });
  assert.equal((await post('/answer', answer, first)).status, 403);
  assert.equal((await submitQuestion('Вопрос для новой игры')).status, 201);

  const rejoined = await post('/join', { name: 'Саша' }, first);
  assert.equal(rejoined.status, 200);
  assert.notEqual(extractCookie(rejoined), first);
  const rejoinedState: GameStateView = await rejoined.json();
  assert.deepEqual(rejoinedState.player, { name: 'Саша', score: 0 });
  const replay = await post('/start', { code: hostCode });
  assert.equal(replay.status, 200);
  const replayRound: GameStateView = await replay.json();
  assert.equal(replayRound.round?.id, active.round.id);
  assert.equal(replayRound.round?.total, 8);
  assert.equal(replayRound.round?.answeredCount, 0);
  assert.deepEqual(eventChoices, []);
});

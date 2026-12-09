import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createQuizServer } from '../server.js';
import { leaderboardTimeMs, revealTimeMs, rouletteTimeMs } from '../public/formats.js';
import { mascots, mascotUrl } from '../public/mascots.js';

const avatar = await readFile(new URL('./fixtures/player-photo.jpg', import.meta.url));

function questionForm(question) {
  const form = new FormData();
  form.set('format', 'text');
  form.set('question', question);
  for (const [id, text] of [['1', 'Мандарины'], ['2', 'Гирлянда'], ['3', 'Тикеты'], ['4', 'Пул-реквесты']]) {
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
  const options = {
    dataDirectory,
    now: () => time,
    randomIndex(limit) {
      const choice = eventChoices.shift();
      assert.ok(choice >= 0 && choice < limit);
      return choice;
    },
  };
  let server = createQuizServer(options).listen(0, '127.0.0.1');
  const stop = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    await stop();
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  let origin = `http://127.0.0.1:${server.address().port}`;
  const post = (path, data, cookie) => fetch(origin + '/api/game' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(data),
  });
  const state = async cookie => (await fetch(origin + '/api/game', {
    headers: cookie ? { Cookie: cookie } : {},
  })).json();
  const author = 'Автор вопроса';
  async function submitQuestion(question) {
    const login = await fetch(origin + '/api/question-author', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: author }),
    });
    const body = questionForm(question);
    body.set('author', author);
    return fetch(origin + '/api/questions', {
      method: 'POST', headers: { Cookie: login.headers.get('set-cookie').split(';')[0] }, body,
    });
  }
  function joinWithPhoto(name, bytes, mascot) {
    const form = new FormData();
    form.set('name', name);
    if (mascot) form.set('mascot', mascot);
    form.set('photo', new Blob([bytes], { type: 'image/jpeg' }), 'picture.jpg');
    return fetch(origin + '/api/game/join', { method: 'POST', body: form });
  }
  async function joinPlayer(name, mascot, photo) {
    const response = photo ? await joinWithPhoto(name, photo, mascot) : await post('/join', { name, mascot });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    return response.headers.get('set-cookie').split(';')[0];
  }

  const stored = await Promise.all(Array.from({ length: 7 }, (_, index) => submitQuestion(`Новогодний вопрос ${index + 1}`)));
  assert.ok(stored.every(response => response.status === 201));
  const storedIds = await Promise.all(stored.map(async response => (await response.json()).id));

  assert.equal(mascots.size, 30);
  for (const id of mascots.keys()) {
    const frame = await fetch(origin + mascotUrl(id), { method: 'HEAD' });
    assert.equal(frame.status, 200);
    assert.equal(frame.headers.get('content-type'), 'image/webp');
  }
  assert.equal((await post('/join', { name: 'Чужой маскот', mascot: 'unknown' })).status, 400);
  assert.equal((await joinWithPhoto('Чужой маскот', avatar, 'unknown')).status, 400);
  assert.equal((await joinWithPhoto('Испорченное фото', Buffer.from('not a photo'))).status, 400);
  const firstMascot = '30-kettle';
  const secondMascot = '07-capybara';
  const first = await joinPlayer('Саша', firstMascot, avatar);
  const second = await joinPlayer('Оля', secondMascot);
  assert.equal((await post('/join', { name: 'саша' })).status, 409);
  const lobbyWithPhotos = await state(first);
  const avatarPath = lobbyWithPhotos.player.photo;
  assert.deepEqual(lobbyWithPhotos.players, ['Саша', 'Оля']);
  assert.deepEqual(lobbyWithPhotos.playerPhotos, [avatarPath, null]);
  assert.deepEqual(lobbyWithPhotos.playerMascots, [firstMascot, secondMascot]);
  assert.equal(lobbyWithPhotos.player.mascot, firstMascot);
  assert.match(avatarPath, /^\/api\/game\/player-photo\/[\da-f-]{36}\.jpg$/);
  const photo = await fetch(origin + avatarPath);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), avatar);
  const third = await joinPlayer('Макс', '19-dinosaur');
  assert.equal((await post('/start', { code: 'wrong' })).status, 403);
  const started = await post('/start', { code: hostCode });
  assert.equal(started.status, 200);
  const active = await started.json();
  assert.equal(active.phase, 'question');
  assert.equal(active.deadline, time + 30_000);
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
    post('/answer', answer, first), post('/answer', answer, second), post('/answer', { ...answer, selected: [0, 1] }, third),
  ]);
  assert.deepEqual(replies.map(response => response.status), [200, 200, 200]);
  const revealed = await state(first);
  assert.equal(revealed.phase, 'reveal');
  assert.equal(revealed.deadline, time + revealTimeMs);
  assert.equal(revealed.leaderboard, undefined);
  assert.deepEqual(revealed.round.correct, [0, 1]);
  assert.equal(revealed.player.score, 0.5);
  assert.equal((await post('/answer', answer, first)).status, 200);
  assert.equal((await state(first)).player.score, 0.5);

  async function answerRound(round, index, picks) {
    assert.equal(round.phase, 'question');
    assert.equal(round.round.index, index);
    assert.equal(round.leaderboard, undefined);
    const votes = await Promise.all([first, second, third].map((player, index) =>
      post('/answer', { questionId: round.round.id, selected: picks[index] }, player)));
    assert.ok(votes.every(response => response.status === 200));
  }

  const firstScores = [[0, 1, 2], [0, 1, 2], [0, 1]];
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
  assert.deepEqual(bitcoin.leaderboard.event, {
    title: 'Биткоин упал', description: 'У всех игроков −10% от баланса', playerName: null,
  });
  assert.deepEqual(bitcoin.leaderboard.entries.map(({ previousScore, score }) => [previousScore, score]),
    [[3, 2.7], [1.5, 1.35], [1.5, 1.35]]);
  assert.deepEqual((await state(first)).leaderboard, bitcoin.leaderboard);
  assert.equal((await post('/answer', { ...answer, questionId: thirdRound.round.id }, first)).status, 200);
  assert.equal((await state(first)).player.score, 1.35);

  await stop();
  const savedPath = join(dataDirectory, 'game.json');
  const savedGame = JSON.parse(await readFile(savedPath, 'utf8'));
  delete savedGame.sessionId;
  await writeFile(savedPath, JSON.stringify(savedGame));
  server = createQuizServer(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  time += leaderboardTimeMs - 1;
  const restored = await state(first);
  assert.equal(restored.phase, 'event');
  assert.deepEqual(restored.leaderboard, bitcoin.leaderboard);
  assert.equal(restored.player.photo, avatarPath);
  assert.equal(restored.player.mascot, firstMascot);

  time++;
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
  assert.equal((await fetch(origin + '/gift-race.jpg', { method: 'HEAD' })).headers.get('content-type'), 'image/jpeg');

  time += leaderboardTimeMs;
  const next = await state(second);
  assert.equal(next.phase, 'question');
  assert.equal(next.round.index, 4);
  assert.equal(next.round.openedAt, time);
  assert.equal(next.player.score, 1.35);
  assert.equal(next.round.selected, null);

  time += 30_000;
  assert.equal((await state()).phase, 'reveal');
  assert.equal((await post('/answer', { questionId: next.round.id, selected: [0] }, second)).status, 409);
  time += revealTimeMs;
  const secondScores = [[0, 1], [0], [2]];
  await answerRound(await state(), 5, secondScores);
  time += revealTimeMs;
  const spinning = await state(second);
  assert.equal(spinning.phase, 'roulette');
  assert.equal(spinning.deadline, time + rouletteTimeMs);
  assert.deepEqual(spinning.roulette, {
    title: 'Сокращение', description: 'Случайный игрок теряет до $100', roundIndex: 5,
    candidates: ['Саша', 'Оля', 'Макс'], winner: 1,
  });
  assert.deepEqual((await state()).roulette, spinning.roulette);
  assert.equal(spinning.player.score, 1.85);

  await stop();
  server = createQuizServer(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  time += rouletteTimeMs - 1;
  assert.deepEqual((await state()).roulette, spinning.roulette);
  time++;
  const layoff = await state(second);
  assert.equal(layoff.phase, 'event');
  assert.equal(layoff.leaderboard.roundIndex, 5);
  assert.deepEqual(layoff.leaderboard.event, {
    title: 'Сокращение', description: 'Случайный игрок теряет до $100', playerName: 'Оля',
  });
  assert.deepEqual(layoff.leaderboard.entries.map(({ name, previousScore, score }) => [name, previousScore, score]),
    [['Макс', 2.7, 2.7], ['Саша', 2.35, 2.35], ['Оля', 1.85, 0.85]]);
  assert.equal(layoff.player.score, 0.85);
  time += leaderboardTimeMs;
  await answerRound(await state(), 6, secondScores);
  time += revealTimeMs;
  const secondRace = await state();
  assert.equal(secondRace.phase, 'leaderboard');
  assert.equal(secondRace.leaderboard.roundIndex, 6);
  assert.deepEqual(secondRace.leaderboard.entries.map(({ name, previousScore, score, previousPlace, place }) =>
    [name, previousScore, score, previousPlace, place]), [['Саша', 1.35, 3.35, 2, 1], ['Макс', 2.7, 2.7, 1, 2], ['Оля', 1.35, 1.35, 2, 3]]);

  time += leaderboardTimeMs;
  await answerRound(await state(), 7, [[2], [0], [2]]);
  time += revealTimeMs;
  assert.equal((await state()).phase, 'final-bet');
  for (const cookie of [first, second, third]) {
    assert.equal((await post('/final-bet', { sessionId: null, bet: null }, cookie)).status, 200);
  }
  const finished = await state();
  assert.equal(finished.phase, 'finished');
  assert.equal(finished.deadline, null);
  assert.equal(finished.leaderboard, undefined);
  assert.equal(finished.finalLeaderboard.roundIndex, 7);
  assert.equal(finished.finalLeaderboard.openedAt, time);
  assert.deepEqual(finished.finalLeaderboard.entries.map(({ previousScore, score }) => [previousScore, score]), [[3.35, 3.35], [2.7, 2.7], [1.35, 1.85]]);
  assert.deepEqual(finished.results, [
    { place: 1, name: 'Саша', score: 3.35, photo: avatarPath, mascot: firstMascot },
    { place: 2, name: 'Макс', score: 2.7, mascot: '19-dinosaur' },
    { place: 3, name: 'Оля', score: 1.85, mascot: secondMascot },
  ]);
  assert.equal(finished.sessionId, null);
  const reset = { code: hostCode, sessionId: finished.sessionId };
  assert.equal((await post('/reset', { ...reset, code: 'wrong' })).status, 403);
  assert.equal((await post('/reset', { ...reset, sessionId: active.sessionId })).status, 409);
  assert.deepEqual((await state()).results, finished.results);

  const resets = await Promise.all([post('/reset', reset), post('/reset', reset)]);
  assert.deepEqual(resets.map(response => response.status).sort(), [200, 409]);
  const lobby = await state(first);
  assert.equal(lobby.phase, 'lobby');
  assert.notEqual(lobby.sessionId, finished.sessionId);
  assert.equal(lobby.deadline, null);
  assert.equal(lobby.player, null);
  assert.deepEqual(lobby.players, []);
  assert.equal('results' in lobby, false);
  assert.deepEqual(lobby.playerPhotos, []);
  assert.deepEqual(lobby.playerMascots, []);
  assert.equal((await fetch(origin + avatarPath)).status, 404);
  await assert.rejects(stat(join(dataDirectory, 'player-photos')), { code: 'ENOENT' });
  assert.equal((await post('/answer', answer, first)).status, 403);
  assert.equal((await submitQuestion('Вопрос для новой игры')).status, 201);

  const rejoined = await post('/join', { name: 'Саша' }, first);
  assert.equal(rejoined.status, 200);
  assert.notEqual(rejoined.headers.get('set-cookie').split(';')[0], first);
  assert.deepEqual((await rejoined.json()).player, { name: 'Саша', score: 0 });
  const replay = await post('/start', { code: hostCode });
  assert.equal(replay.status, 200);
  const replayRound = await replay.json();
  assert.equal(replayRound.round.id, active.round.id);
  assert.equal(replayRound.round.total, 8);
  assert.equal(replayRound.round.answeredCount, 0);
  assert.deepEqual(eventChoices, []);
});

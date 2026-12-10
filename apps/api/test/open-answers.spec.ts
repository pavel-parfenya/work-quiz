import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import {
  photoVoteTimeMs,
  questionTimeMs,
  revealTimeMs,
  type GameStateView,
  type PhotoAnswerArchiveItem,
} from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

const image = readFileSync(join(__dirname, 'fixtures/player-photo.jpg'));

test('open answers score text and let only players vote for photos before the organizer archive', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-open-answers-'));
  const code = 'open-answer-host';
  let time = Date.now();
  const api = await startTestApi({
    dataDirectory,
    hostCode: code,
    now: () => time,
    randomIndex: () => 1,
  });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const post = (path: string, data: unknown, cookie?: string) =>
    fetch(api.origin + path, {
      method: 'POST',
      headers: {
        ...(data instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie && { Cookie: cookie }),
      },
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  const state = async (cookie?: string): Promise<GameStateView> =>
    (await fetch(api.origin + '/api/game', { headers: cookie ? { Cookie: cookie } : {} })).json();

  const login = await post('/api/question-author', { name: 'Автор' });
  const author = extractCookie(login);
  const submitQuestion = (mode: string, fields: Record<string, string | File>) => {
    const form = new FormData();
    const entries: Record<string, string | File> = {
      format: 'text',
      category: 'foundevs',
      question: `Вопрос — ${mode}`,
      author: 'Автор',
      'answer-mode': mode,
      ...fields,
    };
    for (const [key, value] of Object.entries(entries)) {
      form.set(key, value);
    }
    return post('/api/questions', form, author);
  };

  assert.equal((await submitQuestion('text', { 'reference-text': '   ' })).status, 400);
  const textQuestion = await submitQuestion('text', { 'reference-text': 'Новый год' });
  assert.equal(textQuestion.status, 201);
  const { id: textId }: { id: string } = await textQuestion.json();
  await setTimeout(5);
  const photoQuestion = await submitQuestion('photo', {
    'reference-photo': new File([image], 'reference.jpg'),
  });
  assert.equal(photoQuestion.status, 201);
  const { id: photoId }: { id: string } = await photoQuestion.json();
  await setTimeout(5);
  const secondPhotoQuestion = await submitQuestion('photo', {});
  assert.equal(secondPhotoQuestion.status, 201);
  const { id: secondPhotoId }: { id: string } = await secondPhotoQuestion.json();

  const first = extractCookie(await post('/api/game/join', { name: 'Саша' }));
  const second = extractCookie(await post('/api/game/join', { name: 'Оля' }));
  const start = await post('/api/game/start', { code });
  const opened: GameStateView = await start.json();
  assert.equal(opened.round?.id, textId);
  assert.equal(opened.round?.answerMode, 'text');
  assert.deepEqual(opened.round?.answers, []);
  assert.equal('referenceText' in (opened.round ?? {}), false);

  const answer = (data: unknown, cookie?: string) => post('/api/game/answer', data, cookie);
  assert.equal((await answer({ questionId: textId, responseText: '  ' }, first)).status, 400);
  assert.equal(
    (await answer({ questionId: textId, responseText: 'a'.repeat(161) }, first)).status,
    400,
  );
  assert.equal((await answer({ questionId: textId, selected: [0] }, first)).status, 400);
  assert.equal(
    (await answer({ questionId: textId, responseText: '  НОВЫЙ   ГОД  ' }, first)).status,
    200,
  );
  assert.equal((await state(first)).round?.response, 'НОВЫЙ   ГОД');
  assert.equal((await state(second)).round?.response, null);
  assert.equal((await state()).round?.response, null);
  assert.equal((await answer({ questionId: textId, responseText: 'Праздник' }, second)).status, 200);

  const revealingText = await state(first);
  assert.equal(revealingText.phase, 'reveal');
  assert.equal(revealingText.round?.referenceText, 'Новый год');
  assert.equal(revealingText.player?.score, 1);
  assert.equal((await state(second)).player?.score, 0);

  time += revealTimeMs;
  const reference = `/api/game/media/${photoId}/reference-photo.jpg`;
  const openedPhoto = await state(first);
  assert.equal(openedPhoto.round?.id, photoId);
  assert.equal(openedPhoto.round?.answerMode, 'photo');
  assert.equal('referencePhoto' in (openedPhoto.round ?? {}), false);
  assert.equal((await fetch(api.origin + reference)).status, 404);
  assert.equal((await post('/api/game/photo-answers', { code })).status, 409);

  const firstPhotoUrl = `/api/game/photo-vote/${opened.sessionId}/${photoId}/0`;
  const getPhoto = (url: string, player?: string) =>
    fetch(api.origin + url, { headers: player ? { Cookie: player } : {} });
  const vote = (
    index: number,
    player?: string,
    questionId = photoId,
    sessionId = opened.sessionId,
  ) => post('/api/game/photo-vote', { sessionId, questionId, index }, player);

  const upload = (bytes: Buffer | string, player?: string, questionId = photoId) => {
    const data = new FormData();
    data.set('question-id', questionId);
    data.set('photo', new File([bytes], 'submission.jpg'));
    return answer(data, player);
  };

  assert.equal((await upload(image)).status, 403);
  assert.equal((await upload('invalid jpeg', first)).status, 400);
  assert.equal(
    (await answer({ questionId: photoId, responsePhoto: { extension: 'jpg' } }, first)).status,
    400,
  );
  assert.equal((await upload(image, first)).status, 200);
  assert.equal((await state(first)).round?.response, true);
  assert.equal((await state(second)).round?.response, null);
  assert.equal((await getPhoto(firstPhotoUrl, second)).status, 404);
  assert.equal((await vote(0, first)).status, 409);
  assert.equal((await upload(image, second)).status, 200);

  const voting = await state(first);
  assert.equal(voting.phase, 'photo-vote');
  assert.equal(voting.deadline, time + photoVoteTimeMs);
  assert.equal(voting.round?.photoVote?.selected, null);
  const [firstPhoto, secondPhoto] = voting.round?.photoVote?.photos ?? [];
  assert.equal(firstPhoto.url, firstPhotoUrl);
  assert.equal((await state(second)).round?.photoVote?.photos?.length, 2);
  assert.deepEqual((await state()).round?.photoVote, { votedCount: 0, photoCount: 2 });
  assert.equal((await getPhoto(firstPhotoUrl)).status, 403);

  const duringVoting = await getPhoto(firstPhotoUrl, second);
  assert.equal(duringVoting.status, 200);
  assert.equal(duringVoting.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await duringVoting.arrayBuffer()), image);

  const thumbnailUrl = `${firstPhotoUrl}?size=thumb`;
  assert.equal((await getPhoto(thumbnailUrl)).status, 403);
  const thumbnail = await getPhoto(thumbnailUrl, second);
  assert.equal(thumbnail.status, 200);
  assert.equal(thumbnail.headers.get('content-type'), 'image/webp');
  assert.equal(thumbnail.headers.get('cache-control'), 'no-store');
  assert.ok((await thumbnail.arrayBuffer()).byteLength < image.length);
  assert.equal((await getPhoto(secondPhoto.url, first)).status, 200);
  assert.equal((await fetch(api.origin + reference)).status, 404);
  assert.equal((await vote(0)).status, 403);
  assert.equal((await vote(2, first)).status, 400);
  assert.equal((await vote(0, first, photoId, secondPhotoId)).status, 409);

  const pause = { sessionId: opened.sessionId, code };
  assert.equal((await post('/api/game/pause', { ...pause, paused: true })).status, 200);
  time += photoVoteTimeMs;
  assert.equal((await vote(0, first)).status, 409);
  assert.equal((await state()).phase, 'photo-vote');
  assert.equal((await post('/api/game/pause', { ...pause, paused: false })).status, 200);

  assert.equal((await vote(0, first)).status, 200);
  assert.equal((await vote(0, first)).status, 200);
  assert.equal((await vote(1, first)).status, 409);
  assert.equal((await state(first)).round?.photoVote?.selected, 0);
  const waiting = (await state(second)).round?.photoVote;
  assert.equal(waiting?.votedCount, 1);
  assert.equal(waiting?.selected, null);
  assert.equal('votes' in (waiting?.photos?.[0] ?? {}), false);
  assert.equal((await vote(1, second)).status, 200);

  const revealedPhoto = await state();
  assert.equal(revealedPhoto.phase, 'reveal');
  assert.equal(revealedPhoto.round?.referencePhoto, reference);
  assert.deepEqual(revealedPhoto.round?.photoVote?.winners, [0, 1]);
  assert.deepEqual(
    (await state(first)).round?.photoVote?.photos?.map(photo => photo.votes),
    [1, 1],
  );
  assert.deepEqual(Buffer.from(await (await fetch(api.origin + reference)).arrayBuffer()), image);
  assert.equal((await getPhoto(firstPhotoUrl, second)).status, 200);

  time += revealTimeMs;
  assert.equal((await state(first)).round?.id, secondPhotoId);
  assert.equal((await getPhoto(firstPhotoUrl, first)).status, 404);
  assert.equal((await getPhoto(thumbnailUrl, first)).status, 404);
  assert.equal((await upload(image, first, secondPhotoId)).status, 200);
  time += questionTimeMs;
  const votingAfterTimeout = await state(second);
  assert.equal(votingAfterTimeout.phase, 'photo-vote');
  assert.equal(votingAfterTimeout.round?.photoVote?.photos?.length, 1);
  assert.equal((await upload(image, second, secondPhotoId)).status, 409);
  time += photoVoteTimeMs;
  const expiredVote = await state(second);
  assert.equal(expiredVote.phase, 'reveal');
  assert.deepEqual(expiredVote.round?.photoVote?.winners, []);
  assert.equal((await vote(0, second, secondPhotoId)).status, 409);

  time += revealTimeMs;
  const finalBet = await state();
  assert.equal(finalBet.phase, 'final-bet');
  assert.equal(
    (await post('/api/game/final-bet', { sessionId: finalBet.sessionId, bet: null }, first)).status,
    200,
  );
  const results = await state();
  assert.equal(results.phase, 'finished');
  assert.equal(results.hasPhotoAnswers, true);
  assert.deepEqual(
    (results.results ?? []).map(player => player.score),
    [1, 0],
  );
  assert.equal((await fetch(api.origin + reference)).status, 404);
  assert.equal((await post('/api/game/photo-answers', { code: 'bad' }, first)).status, 403);
  const archive: PhotoAnswerArchiveItem[] = await (
    await post('/api/game/photo-answers', { code })
  ).json();
  assert.equal(archive.length, 3);
  const [submitted] = archive;
  assert.equal(submitted.playerName, 'Саша');
  assert.equal(submitted.questionId, photoId);
  assert.equal((await post('/api/game/photo-answer', { ...submitted }, first)).status, 403);
  const photo = await post('/api/game/photo-answer', { ...submitted, code });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.equal(photo.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), image);
  assert.equal((await post('/api/game/reset', { code, sessionId: results.sessionId })).status, 200);
  await assert.rejects(stat(join(dataDirectory, 'photo-answers')), { code: 'ENOENT' });
});

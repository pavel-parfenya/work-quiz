import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import {
  finalBetTimeMs,
  questionPrepareTimeMs,
  revealTimeMs,
  type GameStateView,
} from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

const videoBytes = readFileSync(join(__dirname, 'fixtures/question-tone.mp4'));

function mediaQuestion(format: 'photo' | 'video', bytes: Buffer, answerPhoto: Buffer): FormData {
  const form = new FormData();
  form.set('format', format);
  const extension = format === 'photo' ? 'png' : 'mp4';
  const type = format === 'photo' ? 'image/png' : 'video/mp4';
  form.set('question-media', new Blob([bytes], { type }), `question.${extension}`);
  form.append('answer', '1');
  form.append('answer', '2');
  form.set('answer-type-1', 'photo');
  form.set('answer-photo-1', new Blob([answerPhoto], { type: 'image/png' }), 'answer.png');
  form.set('answer-type-2', 'text');
  form.set('answer-text-2', 'Мандарины');
  form.set('correct', '1');
  return form;
}

test('photo and video questions play from saved uploads with current-round access and a video-adjusted timer', async t => {
  const photoBytes = await sharp({
    create: { width: 2000, height: 1000, channels: 3, background: '#604b8c' },
  })
    .png()
    .toBuffer();
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-media-'));
  const hostCode = 'organizer-media-test';
  let time = Date.now();
  const api = await startTestApi({ dataDirectory, hostCode, now: () => time });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const get = (path: string, options?: RequestInit) => fetch(`${api.origin}${path}`, options);
  const author = 'Автор медиа';
  const login = await get('/api/question-author', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: author }),
  });
  const authorCookie = extractCookie(login);
  const upload = (body: FormData) => {
    body.set('author', author);
    return get('/api/questions', { method: 'POST', headers: { Cookie: authorCookie }, body });
  };
  const action = (path: string, data: unknown, cookie?: string) =>
    get(`/api/game/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(data),
    });
  const state = async (): Promise<GameStateView> => (await get('/api/game')).json();

  const invalid = await upload(mediaQuestion('video', videoBytes.subarray(0, 24), photoBytes));
  assert.equal(invalid.status, 400);
  const invalidBody: { error: string } = await invalid.json();
  assert.match(invalidBody.error, /Не удалось прочитать видео/);

  const photoForm = mediaQuestion('photo', photoBytes, photoBytes);
  photoForm.set('background', 'photo');
  const missingBackground = await upload(photoForm);
  assert.equal(missingBackground.status, 400);
  const missingBgBody: { error: string } = await missingBackground.json();
  assert.match(missingBgBody.error, /Фон вопроса/);

  photoForm.set('question-background', new Blob([photoBytes], { type: 'image/png' }), 'background.png');
  const photoUpload = await upload(photoForm);
  assert.equal(photoUpload.status, 201);
  const { id: photoId }: { id: string } = await photoUpload.json();

  const videoForm = mediaQuestion('video', videoBytes, photoBytes);
  videoForm.set('background', 'graphite');
  const videoUpload = await upload(videoForm);
  assert.equal(videoUpload.status, 201);
  const { id: videoId }: { id: string } = await videoUpload.json();

  const savedPath = join(dataDirectory, videoId, 'question.json');
  const saved: { videoDurationMs: number; author: string; [key: string]: unknown } = JSON.parse(
    await readFile(savedPath, 'utf8'),
  );
  const { videoDurationMs, author: savedAuthor, ...legacyRecord } = saved;
  assert.ok(videoDurationMs > 3000 && videoDurationMs < 4000);
  assert.equal(savedAuthor, author);
  await writeFile(savedPath, JSON.stringify(legacyRecord));

  const photoPath = `/api/game/media/${photoId}/question-media.png`;
  const optionPath = `/api/game/media/${photoId}/answer-photo-1.png`;
  const backgroundPath = `/api/game/media/${photoId}/question-background.png`;
  const videoPath = `/api/game/media/${videoId}/question-media.mp4`;
  assert.equal((await get(photoPath)).status, 404);
  assert.equal((await get(`${photoPath}?size=small`)).status, 404);
  assert.equal((await get(backgroundPath)).status, 404);

  const player = await action('join', { name: 'Саша' });
  assert.equal(player.status, 200);
  const cookie = extractCookie(player);
  const start = await action('start', { code: hostCode });
  assert.equal(start.status, 200);
  const preparingPhoto: GameStateView = await start.json();
  assert.equal(preparingPhoto.phase, 'prepare');
  assert.equal((preparingPhoto.deadline ?? 0) - time, questionPrepareTimeMs);
  assert.equal('round' in preparingPhoto, false);
  assert.deepEqual(preparingPhoto.preparing?.images, [photoPath, optionPath, backgroundPath]);
  assert.equal((await action('answer', { questionId: photoId, selected: [0] }, cookie)).status, 409);

  for (const [size, edge] of [
    ['small', 768],
    ['large', 1536],
  ] as const) {
    const response = await get(`${photoPath}?size=${size}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const bytes = Buffer.from(await response.arrayBuffer());
    const { width, height } = await sharp(bytes).metadata();
    assert.equal(width, edge);
    assert.equal(height, edge / 2);
    assert.ok(bytes.length < photoBytes.length);
  }

  time = preparingPhoto.deadline ?? time;
  const photoRound = await state();
  assert.ok(photoRound.round);
  assert.equal(photoRound.round.format, 'photo');
  assert.equal(photoRound.round.media, photoPath);
  assert.equal(photoRound.round.background, 'photo');
  assert.equal(photoRound.round.backgroundPhoto, backgroundPath);
  assert.equal((photoRound.deadline ?? 0) - (photoRound.round.openedAt ?? 0), 30_000);
  assert.deepEqual(photoRound.round.answers, ['', 'Мандарины']);
  assert.equal('correct' in photoRound.round, false);
  assert.equal((await get(videoPath)).status, 404);

  const firstAnswerPhoto = photoRound.round.answerPhotos[0];
  assert.ok(firstAnswerPhoto);
  for (const path of [photoPath, backgroundPath, firstAnswerPhoto]) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), photoBytes);
  }
  assert.equal((await action('answer', { questionId: photoId, selected: [0] }, cookie)).status, 200);
  time += revealTimeMs;

  const preparingVideo = await state();
  assert.equal(preparingVideo.phase, 'prepare');
  assert.deepEqual(preparingVideo.preparing?.images, [
    `/api/game/media/${videoId}/answer-photo-1.png`,
  ]);
  assert.equal((await get(videoPath)).status, 404);

  time = preparingVideo.deadline ?? time;
  const videoRound = await state();
  assert.ok(videoRound.round);
  assert.equal(videoRound.round.format, 'video');
  assert.equal(videoRound.round.background, 'graphite');
  assert.equal(videoRound.round.author, undefined);
  assert.equal(videoRound.round.backgroundPhoto, null);
  assert.equal(videoRound.round.media, videoPath);
  assert.equal(videoRound.round.videoDurationMs, videoDurationMs);
  assert.equal((videoRound.deadline ?? 0) - (videoRound.round.openedAt ?? 0), 30_000 + videoDurationMs);
  assert.equal((await get(photoPath)).status, 404);
  assert.equal((await get(backgroundPath)).status, 404);

  const firstBytes = await get(videoPath, { headers: { Range: 'bytes=0-31' } });
  assert.equal(firstBytes.status, 206);
  assert.equal(firstBytes.headers.get('content-type'), 'video/mp4');
  assert.equal(firstBytes.headers.get('content-range'), `bytes 0-31/${videoBytes.length}`);
  assert.deepEqual(Buffer.from(await firstBytes.arrayBuffer()), videoBytes.subarray(0, 32));
  const tail = await get(videoPath, { headers: { Range: 'bytes=-8' } });
  assert.equal(tail.status, 206);
  assert.deepEqual(Buffer.from(await tail.arrayBuffer()), videoBytes.subarray(-8));
  assert.equal(
    (await get(videoPath, { headers: { Range: `bytes=${videoBytes.length}-` } })).status,
    416,
  );
  const head = await get(videoPath, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(Number(head.headers.get('content-length')), videoBytes.length);

  time += 30_000;
  assert.equal((await state()).phase, 'question');
  time += videoDurationMs;
  assert.equal((await state()).phase, 'reveal');
  assert.equal((await get(videoPath, { method: 'HEAD' })).status, 200);
  time += revealTimeMs + finalBetTimeMs;
  assert.equal((await state()).phase, 'finished');
  assert.equal((await get(videoPath)).status, 404);
});

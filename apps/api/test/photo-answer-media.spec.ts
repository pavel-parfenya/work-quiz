import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import {
  questionPrepareTimeMs,
  type GameStateView,
  type PublicQuestion,
} from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

function buildPhotoQuestionForm(
  questionPhoto: Buffer,
  options: { separate?: boolean; answerPhoto?: Buffer; text?: string } = {},
): FormData {
  const form = new FormData();
  form.set('format', 'photo');
  form.set('category', 'foundevs');
  form.set('question', options.text ?? 'Что скрыто на фото?');
  form.set('question-media', new Blob([questionPhoto], { type: 'image/png' }), 'question.png');
  if (options.separate) {
    form.set('separate-answer-media', 'true');
  }
  if (options.answerPhoto) {
    form.set('question-answer-media', new Blob([options.answerPhoto], { type: 'image/png' }), 'answer.png');
  }
  form.append('answer', '1');
  form.append('answer', '2');
  form.set('answer-type-1', 'text');
  form.set('answer-text-1', 'Кот');
  form.set('answer-type-2', 'text');
  form.set('answer-text-2', 'Пёс');
  form.set('correct', '1');
  return form;
}

test('photo question supports a separate answer photo hidden until reveal and cleaned up on edit', async t => {
  const questionBytes = await sharp({
    create: { width: 320, height: 240, channels: 3, background: '#3a2d66' },
  })
    .png()
    .toBuffer();
  const answerBytes = await sharp({
    create: { width: 320, height: 240, channels: 3, background: '#2d7a4d' },
  })
    .png()
    .toBuffer();

  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-answer-photo-'));
  const hostCode = 'host-answer-photo';
  const adminUser = 'admin';
  const adminPassword = 'secret-password';
  let time = Date.now();
  const api = await startTestApi({
    dataDirectory,
    hostCode,
    adminUser,
    adminPassword,
    now: () => time,
  });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const author = 'Автор фото';
  const login = await fetch(`${api.origin}/api/question-author`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: author }),
  });
  assert.equal(login.status, 200);
  const authorCookie = extractCookie(login);

  const missingAnswerForm = buildPhotoQuestionForm(questionBytes, { separate: true });
  missingAnswerForm.set('author', author);
  const missingAnswerResponse = await fetch(`${api.origin}/api/questions`, {
    method: 'POST',
    headers: { Cookie: authorCookie },
    body: missingAnswerForm,
  });
  assert.equal(missingAnswerResponse.status, 400);
  const missingAnswerBody: { error: string } = await missingAnswerResponse.json();
  assert.match(missingAnswerBody.error, /Фото ответа/);

  const createdForm = buildPhotoQuestionForm(questionBytes, {
    separate: true,
    answerPhoto: answerBytes,
  });
  createdForm.set('author', author);
  const createResponse = await fetch(`${api.origin}/api/questions`, {
    method: 'POST',
    headers: { Cookie: authorCookie },
    body: createdForm,
  });
  assert.equal(createResponse.status, 201);
  const { id }: { id: string } = await createResponse.json();

  const saved: PublicQuestion = JSON.parse(
    await readFile(join(dataDirectory, id, 'question.json'), 'utf8'),
  );
  assert.ok(saved.media);
  assert.ok(saved.answerMedia);
  assert.notEqual(saved.media, saved.answerMedia);

  const authorDetail: PublicQuestion = await (
    await fetch(`${api.origin}/api/questions/${id}`, { headers: { Cookie: authorCookie } })
  ).json();
  assert.equal(authorDetail.answerMedia, saved.answerMedia);
  const authorAnswerMedia = await fetch(
    `${api.origin}/api/questions/${id}/media/${saved.answerMedia}`,
    { headers: { Cookie: authorCookie } },
  );
  assert.equal(authorAnswerMedia.status, 200);
  assert.deepEqual(Buffer.from(await authorAnswerMedia.arrayBuffer()), answerBytes);

  const adminLogin = await fetch(`${api.origin}/admin/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUser, password: adminPassword }),
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = extractCookie(adminLogin);
  const adminAnswerMedia = await fetch(
    `${api.origin}/admin/api/questions/${id}/media/${saved.answerMedia}`,
    { headers: { Cookie: adminCookie } },
  );
  assert.equal(adminAnswerMedia.status, 200);
  assert.deepEqual(Buffer.from(await adminAnswerMedia.arrayBuffer()), answerBytes);

  const questionMediaPath = `/api/game/media/${id}/${saved.media}`;
  const answerMediaPath = `/api/game/media/${id}/${saved.answerMedia}`;

  const playerJoin = await fetch(`${api.origin}/api/game/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Игрок 1' }),
  });
  assert.equal(playerJoin.status, 200);
  const playerCookie = extractCookie(playerJoin);

  const startResponse = await fetch(`${api.origin}/api/game/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: hostCode }),
  });
  assert.equal(startResponse.status, 200);
  const preparingState: GameStateView = await startResponse.json();
  assert.equal(preparingState.phase, 'prepare');
  assert.deepEqual(preparingState.preparing?.images, [questionMediaPath]);
  assert.equal((await fetch(`${api.origin}${questionMediaPath}`)).status, 200);
  assert.equal((await fetch(`${api.origin}${answerMediaPath}`)).status, 404);

  time += questionPrepareTimeMs;
  const questionState: GameStateView = await (
    await fetch(`${api.origin}/api/game`, { headers: { Cookie: playerCookie } })
  ).json();
  assert.equal(questionState.phase, 'question');
  assert.equal(questionState.round?.media, questionMediaPath);
  assert.equal('answerMedia' in (questionState.round ?? {}), false);
  assert.equal((await fetch(`${api.origin}${answerMediaPath}`)).status, 404);

  const answerResponse = await fetch(`${api.origin}/api/game/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: playerCookie },
    body: JSON.stringify({ questionId: id, selected: [0] }),
  });
  assert.equal(answerResponse.status, 200);

  const revealState: GameStateView = await (
    await fetch(`${api.origin}/api/game`, { headers: { Cookie: playerCookie } })
  ).json();
  assert.equal(revealState.phase, 'reveal');
  assert.equal(revealState.round?.media, questionMediaPath);
  assert.equal(revealState.round?.answerMedia, answerMediaPath);

  const revealedMedia = await fetch(`${api.origin}${answerMediaPath}`);
  assert.equal(revealedMedia.status, 200);
  assert.deepEqual(Buffer.from(await revealedMedia.arrayBuffer()), answerBytes);

  const resetResponse = await fetch(`${api.origin}/admin/api/game/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ sessionId: preparingState.sessionId, mode: 'restart' }),
  });
  assert.equal(resetResponse.status, 200);

  const singlePhotoForm = buildPhotoQuestionForm(questionBytes, {
    separate: false,
    text: 'Теперь одно фото',
  });
  singlePhotoForm.set('author', author);
  const updateResponse = await fetch(`${api.origin}/api/questions/${id}`, {
    method: 'PUT',
    headers: { Cookie: authorCookie },
    body: singlePhotoForm,
  });
  assert.equal(updateResponse.status, 200);

  const updated: PublicQuestion = JSON.parse(
    await readFile(join(dataDirectory, id, 'question.json'), 'utf8'),
  );
  assert.ok(updated.media);
  assert.equal(updated.answerMedia, undefined);
  assert.deepEqual((await readdir(join(dataDirectory, id))).sort(), [updated.media, 'question.json'].sort());
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createQuizServer } from '../server.js';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN3sAAAAASUVORK5CYII=',
  'base64',
);

function questionForm(format = 'text') {
  const form = new FormData();
  form.set('format', format);
  form.set('question', 'Кто отправил оливье в прод?');
  for (const [id, value] of [['1', 'Дежурный'], ['2', 'Дед Мороз']]) {
    form.append('answer', id);
    form.set(`answer-type-${id}`, 'text');
    form.set(`answer-text-${id}`, value);
  }
  form.set('correct', '2');
  return form;
}

test('questions are saved with their attachments and invalid submissions leave no records', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-test-'));
  const server = createQuizServer({ dataDirectory }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const authorUrl = `${origin}/api/question-author`;
  const signIn = name => fetch(authorUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  });
  assert.equal((await signIn('   ')).status, 400);
  assert.deepEqual(await (await fetch(authorUrl)).json(), { author: null });
  const author = 'Саша  Team';
  const login = await signIn(`  ${author}  `);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { author });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await (await fetch(authorUrl, { headers: { Cookie: cookie } })).json(), { author });
  const submit = (body, session = cookie) => {
    if (!body.has('author')) body.set('author', author);
    return fetch(`${origin}/api/questions`, { method: 'POST', headers: { Cookie: session }, body });
  };
  assert.equal((await submit(questionForm(), '')).status, 401);
  const wrongAuthor = questionForm();
  wrongAuthor.set('author', 'Другое имя');
  assert.equal((await submit(wrongAuthor)).status, 401);
  assert.equal((await submit(questionForm(), cookie.replace('quiz_author=', 'quiz_author=x'))).status, 401);

  const textResponse = await submit(questionForm());
  assert.equal(textResponse.status, 201);
  const { id: textId } = await textResponse.json();
  const text = JSON.parse(await readFile(join(dataDirectory, textId, 'question.json'), 'utf8'));
  assert.equal(text.format, 'text');
  assert.equal(text.author, author);
  assert.deepEqual(text.answers.map(answer => answer.correct), [false, true]);

  const photo = questionForm('photo');
  photo.delete('question');
  photo.set('question-media', new Blob([png], { type: 'image/png' }), 'question.png');
  photo.set('answer-type-1', 'photo');
  photo.set('answer-photo-1', new Blob([png], { type: 'image/png' }), 'answer.png');
  photo.append('correct', '1');
  const photoResponse = await submit(photo);
  assert.equal(photoResponse.status, 201);
  const { id: photoId } = await photoResponse.json();
  const storedPhoto = JSON.parse(await readFile(join(dataDirectory, photoId, 'question.json'), 'utf8'));
  assert.equal(storedPhoto.text, '');
  assert.deepEqual(storedPhoto.answers.map(answer => answer.correct), [true, true]);
  assert.deepEqual(await readFile(join(dataDirectory, photoId, storedPhoto.media)), png);
  assert.deepEqual(await readFile(join(dataDirectory, photoId, storedPhoto.answers[0].photo)), png);

  photo.delete('correct');
  const missingCorrect = await submit(photo);
  assert.equal(missingCorrect.status, 400);
  assert.match((await missingCorrect.json()).error, /правильный вариант/);

  photo.set('correct', '1');
  photo.set('question-media', new Blob(['not a photo'], { type: 'image/png' }), 'question.png');
  const invalidMedia = await submit(photo);
  assert.equal(invalidMedia.status, 400);
  assert.match((await invalidMedia.json()).error, /формат файла/);
  assert.deepEqual(new Set(await readdir(dataDirectory)), new Set([textId, photoId]));

  const privateData = await fetch(`${origin}/data/${photoId}/question.json`);
  assert.equal(privateData.status, 404);
});

test('only the author browser can list, replace and delete its questions, including after a restart', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-owned-questions-'));
  let server = createQuizServer({ dataDirectory }).listen(0, '127.0.0.1');
  const close = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    await close();
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await once(server, 'listening');

  const request = (path, { method = 'GET', body, session } = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: {
        ...(session && { Cookie: session }),
        ...(body && !(body instanceof FormData) && { 'Content-Type': 'application/json' }),
      },
      body: body && (body instanceof FormData ? body : JSON.stringify(body)),
    });
  const name = 'Автор';
  const signIn = async session => {
    const response = await request('/api/question-author', { method: 'POST', body: { name }, session });
    assert.equal(response.status, 200);
    return response.headers.getSetCookie().map(cookie => cookie.split(';')[0]);
  };
  const photoQuestion = text => {
    const form = questionForm('photo');
    form.set('author', name);
    form.set('question', text);
    form.set('question-media', new File([png], 'question.png', { type: 'image/png' }));
    return form;
  };
  const listPath = '/api/questions';
  assert.equal((await request(listPath)).status, 401);
  const [signedIn, browserOwner] = await signIn();
  const [sameNickname] = await signIn();
  const created = await request(listPath, { method: 'POST', body: photoQuestion('Первый текст'), session: signedIn });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const detailPath = `${listPath}/${id}`;
  const original = await (await request(detailPath, { session: signedIn })).json();
  const originalPhoto = `${detailPath}/media/${original.media}`;
  assert.equal(Object.hasOwn(original, 'ownerKey'), false);

  const legacyId = '12345678-1234-1234-1234-123456789abc';
  await mkdir(join(dataDirectory, legacyId));
  await writeFile(join(dataDirectory, legacyId, 'question.json'), JSON.stringify({ ...original, id: legacyId }));
  assert.equal((await request(`${listPath}/${legacyId}`, { session: signedIn })).status, 404);
  const summaries = async session => (await request(listPath, { session })).json();
  assert.deepEqual((await summaries(signedIn)).map(question => question.id), [id]);
  assert.deepEqual(await summaries(sameNickname), []);
  for (const path of [detailPath, originalPhoto]) {
    assert.equal((await request(path, { session: sameNickname })).status, 404);
  }
  assert.equal((await request(detailPath, { method: 'PUT', body: photoQuestion('Чужая правка'), session: sameNickname })).status, 404);
  assert.equal((await request(detailPath, { method: 'DELETE', session: sameNickname })).status, 404);

  const invalid = photoQuestion('Некорректная правка');
  invalid.delete('question-media');
  assert.equal((await request(detailPath, { method: 'PUT', body: invalid, session: signedIn })).status, 400);
  assert.equal((await request(originalPhoto, { session: signedIn })).status, 200);
  assert.equal((await request(detailPath, { method: 'PUT', body: photoQuestion('Новый текст'), session: signedIn })).status, 200);
  const edited = await (await request(detailPath, { session: signedIn })).json();
  assert.equal(edited.text, 'Новый текст');
  assert.equal(edited.submittedAt, original.submittedAt);
  assert.notEqual(edited.media, original.media);
  assert.equal((await request(originalPhoto, { session: signedIn })).status, 404);
  assert.deepEqual((await readdir(join(dataDirectory, id))).sort(), [edited.media, 'question.json'].sort());

  await close();
  server = createQuizServer({ dataDirectory }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const [returned] = await signIn(browserOwner);
  assert.deepEqual((await summaries(returned)).map(question => question.text), ['Новый текст']);
  const photo = await request(`${detailPath}/media/${edited.media}`, { session: returned });
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);
  assert.equal((await request(detailPath, { method: 'DELETE', session: returned })).status, 200);
  assert.deepEqual(await summaries(returned), []);
  assert.deepEqual(await readdir(dataDirectory), [legacyId]);
});

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { AuthorQuestionSummary, PublicQuestion } from '@work-quiz/shared';
import { extractCookie, extractCookies, startTestApi } from './test-app.helper';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN3sAAAAASUVORK5CYII=',
  'base64',
);

function questionForm(format = 'text'): FormData {
  const form = new FormData();
  form.set('format', format);
  form.set('category', 'foundevs');
  form.set('question', 'Кто отправил оливье в прод?');
  for (const [id, value] of [
    ['1', 'Дежурный'],
    ['2', 'Дед Мороз'],
  ]) {
    form.append('answer', id);
    form.set(`answer-type-${id}`, 'text');
    form.set(`answer-text-${id}`, value);
  }
  form.set('correct', '2');
  return form;
}

test('questions are saved with their attachments and invalid submissions leave no records', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-test-'));
  const api = await startTestApi({ dataDirectory });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const authorUrl = `${api.origin}/api/question-author`;
  const signIn = (name: string) =>
    fetch(authorUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
  assert.equal((await signIn('   ')).status, 400);
  assert.deepEqual(await (await fetch(authorUrl)).json(), { author: null });
  const author = 'Саша  Team';
  const login = await signIn(`  ${author}  `);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { author });
  const cookie = extractCookie(login);
  assert.deepEqual(await (await fetch(authorUrl, { headers: { Cookie: cookie } })).json(), {
    author,
  });

  const submit = (body: FormData, session = cookie) => {
    if (!body.has('author')) body.set('author', author);
    return fetch(`${api.origin}/api/questions`, {
      method: 'POST',
      headers: { Cookie: session },
      body,
    });
  };
  assert.equal((await submit(questionForm(), '')).status, 401);
  const wrongAuthor = questionForm();
  wrongAuthor.set('author', 'Другое имя');
  assert.equal((await submit(wrongAuthor)).status, 401);
  assert.equal(
    (await submit(questionForm(), cookie.replace('quiz_author=', 'quiz_author=x'))).status,
    401,
  );

  const textResponse = await submit(questionForm());
  assert.equal(textResponse.status, 201);
  const { id: textId }: { id: string } = await textResponse.json();
  const text: PublicQuestion = JSON.parse(
    await readFile(join(dataDirectory, textId, 'question.json'), 'utf8'),
  );
  assert.equal(text.format, 'text');
  assert.equal(text.author, author);
  assert.deepEqual(
    text.answers.map(answer => answer.correct),
    [false, true],
  );

  const photo = questionForm('photo');
  photo.delete('question');
  photo.set('question-media', new Blob([png], { type: 'image/png' }), 'question.png');
  photo.set('answer-type-1', 'photo');
  photo.set('answer-photo-1', new Blob([png], { type: 'image/png' }), 'answer.png');
  photo.append('correct', '1');
  const photoResponse = await submit(photo);
  assert.equal(photoResponse.status, 201);
  const { id: photoId }: { id: string } = await photoResponse.json();
  const storedPhoto: PublicQuestion = JSON.parse(
    await readFile(join(dataDirectory, photoId, 'question.json'), 'utf8'),
  );
  assert.equal(storedPhoto.text, '');
  assert.deepEqual(
    storedPhoto.answers.map(answer => answer.correct),
    [true, true],
  );
  assert.ok(storedPhoto.media);
  assert.ok(storedPhoto.answers[0]?.photo);
  assert.deepEqual(await readFile(join(dataDirectory, photoId, storedPhoto.media)), png);
  assert.deepEqual(await readFile(join(dataDirectory, photoId, storedPhoto.answers[0].photo)), png);

  photo.delete('correct');
  const missingCorrect = await submit(photo);
  assert.equal(missingCorrect.status, 400);
  const missingBody: { error: string } = await missingCorrect.json();
  assert.match(missingBody.error, /правильный вариант/);

  photo.set('correct', '1');
  photo.set('question-media', new Blob(['not a photo'], { type: 'image/png' }), 'question.png');
  const invalidMedia = await submit(photo);
  assert.equal(invalidMedia.status, 400);
  const invalidBody: { error: string } = await invalidMedia.json();
  assert.match(invalidBody.error, /формат файла/);
  assert.deepEqual(new Set(await readdir(dataDirectory)), new Set([textId, photoId]));

  const privateData = await fetch(`${api.origin}/data/${photoId}/question.json`);
  assert.equal(privateData.status, 404);
});

test('only the author browser can list, replace and delete its questions, including after a restart', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-owned-questions-'));
  let api = await startTestApi({ dataDirectory });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const request = (
    path: string,
    options: { method?: string; body?: unknown; session?: string } = {},
  ) =>
    fetch(`${api.origin}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.session && { Cookie: options.session }),
        ...(options.body !== undefined &&
          !(options.body instanceof FormData) && { 'Content-Type': 'application/json' }),
      },
      body:
        options.body !== undefined
          ? options.body instanceof FormData
            ? options.body
            : JSON.stringify(options.body)
          : undefined,
    });
  const name = 'Автор';
  const signIn = async (session?: string): Promise<string[]> => {
    const response = await request('/api/question-author', {
      method: 'POST',
      body: { name },
      session,
    });
    assert.equal(response.status, 200);
    return extractCookies(response);
  };
  const photoQuestion = (text: string): FormData => {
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
  const created = await request(listPath, {
    method: 'POST',
    body: photoQuestion('Первый текст'),
    session: signedIn,
  });
  assert.equal(created.status, 201);
  const { id }: { id: string } = await created.json();
  const detailPath = `${listPath}/${id}`;
  const original: PublicQuestion = await (await request(detailPath, { session: signedIn })).json();
  const originalPhoto = `${detailPath}/media/${original.media}`;
  assert.equal(Object.hasOwn(original, 'ownerKey'), false);

  const legacyId = '12345678-1234-1234-1234-123456789abc';
  await mkdir(join(dataDirectory, legacyId));
  await writeFile(
    join(dataDirectory, legacyId, 'question.json'),
    JSON.stringify({ ...original, id: legacyId }),
  );
  assert.equal((await request(`${listPath}/${legacyId}`, { session: signedIn })).status, 404);
  const summaries = async (session: string): Promise<AuthorQuestionSummary[]> =>
    (await request(listPath, { session })).json();
  assert.deepEqual(
    (await summaries(signedIn)).map(question => question.id),
    [id],
  );
  assert.deepEqual(await summaries(sameNickname), []);
  for (const path of [detailPath, originalPhoto]) {
    assert.equal((await request(path, { session: sameNickname })).status, 404);
  }
  assert.equal(
    (
      await request(detailPath, {
        method: 'PUT',
        body: photoQuestion('Чужая правка'),
        session: sameNickname,
      })
    ).status,
    404,
  );
  assert.equal((await request(detailPath, { method: 'DELETE', session: sameNickname })).status, 404);

  const invalid = photoQuestion('Некорректная правка');
  invalid.delete('question-media');
  assert.equal((await request(detailPath, { method: 'PUT', body: invalid, session: signedIn })).status, 400);
  assert.equal((await request(originalPhoto, { session: signedIn })).status, 200);
  assert.equal(
    (
      await request(detailPath, {
        method: 'PUT',
        body: photoQuestion('Новый текст'),
        session: signedIn,
      })
    ).status,
    200,
  );
  const edited: PublicQuestion = await (await request(detailPath, { session: signedIn })).json();
  assert.equal(edited.text, 'Новый текст');
  assert.equal(edited.submittedAt, original.submittedAt);
  assert.notEqual(edited.media, original.media);
  assert.ok(edited.media);
  assert.equal((await request(originalPhoto, { session: signedIn })).status, 404);
  assert.deepEqual((await readdir(join(dataDirectory, id))).sort(), [edited.media, 'question.json'].sort());

  await api.close();
  api = await startTestApi({ dataDirectory });
  const [returned] = await signIn(browserOwner);
  assert.deepEqual(
    (await summaries(returned)).map(question => question.text),
    ['Новый текст'],
  );
  const photo = await request(`${detailPath}/media/${edited.media}`, { session: returned });
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);
  assert.equal((await request(detailPath, { method: 'DELETE', session: returned })).status, 200);
  assert.deepEqual(await summaries(returned), []);
  assert.deepEqual(await readdir(dataDirectory), [legacyId]);
});

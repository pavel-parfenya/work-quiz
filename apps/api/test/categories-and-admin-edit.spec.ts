import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type {
  AdminCategoryCreateResponse,
  AdminQuestionSummary,
  AuthorQuestionSummary,
  CategoriesResponse,
  PublicQuestion,
} from '@work-quiz/shared';
import { extractCookie, startTestApi } from './test-app.helper';

function buildQuestionForm(options: {
  author?: string;
  category?: string;
  text?: string;
  referenceText?: string;
}): FormData {
  const form = new FormData();
  if (options.author !== undefined) form.set('author', options.author);
  form.set('format', 'text');
  if (options.category !== undefined) form.set('category', options.category);
  form.set('question', options.text ?? 'Тестовый вопрос');
  form.set('answer-mode', 'text');
  form.set('reference-text', options.referenceText ?? 'Ответ');
  return form;
}

test('legacy questions without category are backfilled to foundevs on startup', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-cat-migrate-'));
  const legacyId = randomUUID();
  const legacyDir = join(dataDirectory, legacyId);
  await mkdir(legacyDir, { recursive: true });
  await writeFile(
    join(legacyDir, 'question.json'),
    JSON.stringify(
      {
        id: legacyId,
        submittedAt: '2026-01-01T00:00:00.000Z',
        format: 'text',
        text: 'Старый вопрос без категории',
        media: null,
        background: 'grid',
        backgroundPhoto: null,
        answers: [],
        openAnswer: { type: 'text', text: 'Ответ' },
        author: 'Легаси',
        ownerKey: 'legacy-owner',
      },
      null,
      2,
    ),
  );

  const api = await startTestApi({ dataDirectory });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const migratedRaw: { category?: string } = JSON.parse(
    await readFile(join(legacyDir, 'question.json'), 'utf8'),
  );
  assert.equal(migratedRaw.category, 'foundevs');

  const adminLogin = await fetch(`${api.origin}/admin/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin' }),
  });
  const adminCookie = extractCookie(adminLogin);

  const listed: AdminQuestionSummary[] = await (
    await fetch(`${api.origin}/admin/api/questions`, { headers: { Cookie: adminCookie } })
  ).json();
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.category, 'foundevs');

  const detail: PublicQuestion = await (
    await fetch(`${api.origin}/admin/api/questions/${legacyId}`, {
      headers: { Cookie: adminCookie },
    })
  ).json();
  assert.equal(detail.category, 'foundevs');
});

test('categories management and admin question editing work end-to-end', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-cat-admin-'));
  const hostCode = 'host-edit-test';
  const api = await startTestApi({ dataDirectory, hostCode });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  // Public categories start with default foundevs
  const initialCategories: CategoriesResponse = await (
    await fetch(`${api.origin}/api/question-categories`)
  ).json();
  assert.deepEqual(initialCategories.categories, ['foundevs']);

  // Admin category endpoints require auth
  assert.equal((await fetch(`${api.origin}/admin/api/categories`)).status, 401);
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Кино' }),
      })
    ).status,
    401,
  );

  // Admin login and category CRUD validation
  const adminLogin = await fetch(`${api.origin}/admin/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin' }),
  });
  const adminCookie = extractCookie(adminLogin);

  const addedRes = await fetch(`${api.origin}/admin/api/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ name: '  Кино   и сериалы  ' }),
  });
  assert.equal(addedRes.status, 201);
  const added: AdminCategoryCreateResponse = await addedRes.json();
  assert.equal(added.category, 'Кино и сериалы');
  assert.deepEqual(added.categories, ['foundevs', 'Кино и сериалы']);

  // Case-insensitive duplicate rejected with 409
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ name: 'кино и сериалы' }),
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ name: 'FOUNDEVS' }),
      })
    ).status,
    409,
  );

  // Empty and overly long names rejected with 400
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ name: '   ' }),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ name: 'А'.repeat(61) }),
      })
    ).status,
    400,
  );

  // Author sign-in
  const authorLogin = await fetch(`${api.origin}/api/question-author`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ира' }),
  });
  const authorCookie = extractCookie(authorLogin);

  // Missing or blank category is rejected with 400
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions`, {
        method: 'POST',
        headers: { Cookie: authorCookie },
        body: buildQuestionForm({ author: 'Ира', text: 'Без категории' }),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions`, {
        method: 'POST',
        headers: { Cookie: authorCookie },
        body: buildQuestionForm({ author: 'Ира', category: '   ', text: 'Пустая категория' }),
      })
    ).status,
    400,
  );

  // Failed submission with custom category does not persist category
  assert.equal(
    (
      await fetch(`${api.origin}/api/questions`, {
        method: 'POST',
        headers: { Cookie: authorCookie },
        body: buildQuestionForm({
          author: 'Ира',
          category: 'Несохранённая',
          text: '   ',
        }),
      })
    ).status,
    400,
  );
  const afterFailed: CategoriesResponse = await (
    await fetch(`${api.origin}/api/question-categories`)
  ).json();
  assert.deepEqual(afterFailed.categories, ['foundevs', 'Кино и сериалы']);

  // Author creates a question with a new custom category
  const createdRes = await fetch(`${api.origin}/api/questions`, {
    method: 'POST',
    headers: { Cookie: authorCookie },
    body: buildQuestionForm({
      author: 'Ира',
      category: 'Музыка',
      text: 'Кто поёт эту песню?',
      referenceText: 'Группа',
    }),
  });
  assert.equal(createdRes.status, 201);
  const { id }: { id: string } = await createdRes.json();

  const afterCreated: CategoriesResponse = await (
    await fetch(`${api.origin}/api/question-categories`)
  ).json();
  assert.deepEqual(afterCreated.categories, ['foundevs', 'Кино и сериалы', 'Музыка']);

  const ownList: AuthorQuestionSummary[] = await (
    await fetch(`${api.origin}/api/questions`, { headers: { Cookie: authorCookie } })
  ).json();
  assert.equal(ownList[0]?.category, 'Музыка');

  const storedBefore: { submittedAt: string; ownerKey?: string; author?: string } = JSON.parse(
    await readFile(join(dataDirectory, id, 'question.json'), 'utf8'),
  );

  // Admin edit requires admin session
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/questions/${id}`, {
        method: 'PUT',
        headers: { Cookie: authorCookie },
        body: buildQuestionForm({ category: 'foundevs', text: 'Не должно пройти' }),
      })
    ).status,
    401,
  );

  // Admin edit validates required category
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/questions/${id}`, {
        method: 'PUT',
        headers: { Cookie: adminCookie },
        body: buildQuestionForm({ text: 'Без категории' }),
      })
    ).status,
    400,
  );

  // Admin edits question (text, category, reference answer) without losing author/ownerKey/submittedAt
  const editedRes = await fetch(`${api.origin}/admin/api/questions/${id}`, {
    method: 'PUT',
    headers: { Cookie: adminCookie },
    body: buildQuestionForm({
      category: 'Офисные мемы',
      text: 'Обновлённый админом вопрос',
      referenceText: 'Новый ответ',
    }),
  });
  assert.equal(editedRes.status, 200);

  const detailAfter: PublicQuestion = await (
    await fetch(`${api.origin}/admin/api/questions/${id}`, {
      headers: { Cookie: adminCookie },
    })
  ).json();
  assert.equal(detailAfter.text, 'Обновлённый админом вопрос');
  assert.equal(detailAfter.category, 'Офисные мемы');
  assert.equal(detailAfter.openAnswer?.text, 'Новый ответ');
  assert.equal(detailAfter.author, 'Ира');
  assert.equal(detailAfter.submittedAt, storedBefore.submittedAt);

  // Author still owns the edited question
  const ownDetailAfter: PublicQuestion = await (
    await fetch(`${api.origin}/api/questions/${id}`, { headers: { Cookie: authorCookie } })
  ).json();
  assert.equal(ownDetailAfter.text, 'Обновлённый админом вопрос');
  assert.equal(ownDetailAfter.category, 'Офисные мемы');

  const storedAfter: { ownerKey?: string } = JSON.parse(
    await readFile(join(dataDirectory, id, 'question.json'), 'utf8'),
  );
  assert.equal(storedAfter.ownerKey, storedBefore.ownerKey);

  // New custom category from admin edit is persisted in categories list
  const adminCats: CategoriesResponse = await (
    await fetch(`${api.origin}/admin/api/categories`, { headers: { Cookie: adminCookie } })
  ).json();
  assert.deepEqual(adminCats.categories, ['foundevs', 'Кино и сериалы', 'Музыка', 'Офисные мемы']);

  // Admin cannot edit a question that is currently in an active running game (409)
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/activation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ active: true }),
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/api/game/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Игрок' }),
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/api/game/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: hostCode }),
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(`${api.origin}/admin/api/questions/${id}`, {
        method: 'PUT',
        headers: { Cookie: adminCookie },
        body: buildQuestionForm({ category: 'foundevs', text: 'Во время игры' }),
      })
    ).status,
    409,
  );
});

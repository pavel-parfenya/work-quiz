import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type { PublicQuestion } from '@work-quiz/shared';
import { isHeicMagicBytes, photoExtensionFromMagicBytes } from '../src/common/utils/validation.util';
import { extractCookie, startTestApi } from './test-app.helper';

const execFileAsync = promisify(execFile);

async function buildHeicFixture(): Promise<Buffer | null> {
  const workDir = await mkdtemp(join(tmpdir(), 'work-quiz-heic-fixture-'));
  const pngPath = join(workDir, 'src.png');
  const heicPath = join(workDir, 'src.heic');
  try {
    await sharp({
      create: { width: 160, height: 120, channels: 3, background: '#5B00CE' },
    })
      .png()
      .toFile(pngPath);
    await execFileAsync('sips', ['-s', 'format', 'heic', pngPath, '--out', heicPath]);
    return await readFile(heicPath);
  } catch {
    return null;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

test('isHeicMagicBytes distinguishes HEIC/HEIF containers from MP4 and standard images', () => {
  const heic = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypheic', 'latin1'),
    Buffer.alloc(12),
  ]);
  const mif1WithHeic = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x1c]),
    Buffer.from('ftypmif1', 'latin1'),
    Buffer.alloc(4),
    Buffer.from('msf1heic', 'latin1'),
  ]);
  const mp4 = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypmp42', 'latin1'),
    Buffer.alloc(12),
  ]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

  assert.equal(isHeicMagicBytes(heic), true);
  assert.equal(isHeicMagicBytes(mif1WithHeic), true);
  assert.equal(isHeicMagicBytes(mp4), false);
  assert.equal(isHeicMagicBytes(jpeg), false);
});

test('API converts HEIC photos via /api/media/convert-heic and normalizes HEIC question uploads', async t => {
  const heicBytes = await buildHeicFixture();
  if (!heicBytes) {
    t.skip('No local HEIC encoder (sips) available to synthesize HEIC fixture');
    return;
  }
  assert.equal(isHeicMagicBytes(heicBytes), true);

  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-heic-api-'));
  const api = await startTestApi({ dataDirectory });
  t.after(async () => {
    await api.close();
    await rm(dataDirectory, { recursive: true, force: true });
  });

  const nonHeicForm = new FormData();
  nonHeicForm.set('photo', new Blob([Buffer.from('not-heic')], { type: 'image/heic' }), 'bad.heic');
  const badConvert = await fetch(`${api.origin}/api/media/convert-heic`, {
    method: 'POST',
    body: nonHeicForm,
  });
  assert.equal(badConvert.status, 400);

  const convertForm = new FormData();
  convertForm.set('photo', new Blob([new Uint8Array(heicBytes)], { type: 'image/heic' }), 'iphone.heic');
  const converted = await fetch(`${api.origin}/api/media/convert-heic`, {
    method: 'POST',
    body: convertForm,
  });
  assert.equal(converted.status, 200);
  assert.equal(converted.headers.get('content-type'), 'image/jpeg');
  const jpegBytes = Buffer.from(await converted.arrayBuffer());
  assert.equal(photoExtensionFromMagicBytes(jpegBytes), 'jpg');

  const login = await fetch(`${api.origin}/api/question-author`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Автор HEIC' }),
  });
  const cookie = extractCookie(login);

  const form = new FormData();
  form.set('author', 'Автор HEIC');
  form.set('format', 'photo');
  form.set('category', 'foundevs');
  form.set('question', 'Фото с айфона');
  form.set('question-media', new Blob([new Uint8Array(heicBytes)], { type: 'image/heic' }), 'IMG_001.HEIC');
  form.append('answer', '1');
  form.append('answer', '2');
  form.set('answer-type-1', 'text');
  form.set('answer-text-1', 'Да');
  form.set('answer-type-2', 'text');
  form.set('answer-text-2', 'Нет');
  form.set('correct', '1');

  const uploaded = await fetch(`${api.origin}/api/questions`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: form,
  });
  assert.equal(uploaded.status, 201);
  const { id }: { id: string } = await uploaded.json();
  const saved: PublicQuestion = JSON.parse(await readFile(join(dataDirectory, id, 'question.json'), 'utf8'));
  assert.equal(saved.media, 'question-media.jpg');
  const storedBytes = await readFile(join(dataDirectory, id, 'question-media.jpg'));
  assert.equal(photoExtensionFromMagicBytes(storedBytes), 'jpg');
});

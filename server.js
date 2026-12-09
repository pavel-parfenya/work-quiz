import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import createQrCode from 'qrcode-generator';
import { createAdminApi } from './admin.js';
import { createGame } from './game.js';
import { HttpError } from './http-error.js';
import { inspectVideo, sendMedia } from './media.js';
import { questionAttachments } from './questions.js';
import { formats, maxAnswers, maxAuthorNameLength, maxOpenAnswerLength, maxPlayerPhotoBytes, maxUploadBytes, questionBackgrounds } from './public/formats.js';
import { mascots, mascotUrl } from './public/mascots.js';

const defaultDataDirectory = fileURLToPath(new URL('./data/', import.meta.url));
const demoOrganizerCode = 'sosiloh';
const demoAdminPassword = 'admin';
const gamePages = new Set(['/play', '/preview', '/screen']);
const pageRoutes = new Set(['/', '/admin', '/admin/', ...gamePages]);
const adminQuestionPage = /^\/admin\/questions\/[\da-f-]{36}$/;
const assets = new Map([
  ['/assets/main.js', ['./dist/main.js', 'text/javascript; charset=utf-8']],
  ['/assets/main.css', ['./dist/main.css', 'text/css; charset=utf-8']],
  ['/quiz-ornament.jpg', ['./public/quiz-ornament.jpg', 'image/jpeg']],
  ['/quiz-landing-ornament.webp', ['./public/quiz-landing-ornament.webp', 'image/webp']],
  ['/quiz-landing-tree.webp', ['./public/quiz-landing-tree.webp', 'image/webp']],
  ['/quiz-join-holiday.webp', ['./public/quiz-join-holiday.webp', 'image/webp']],
  ['/gift-race.jpg', ['./public/gift-race.jpg', 'image/jpeg']],
  ['/quiz-event-gift-purple.jpg', ['./public/quiz-event-gift-purple.jpg', 'image/jpeg']],
  ...Array.from(mascots.keys(), id => [mascotUrl(id), ['./public' + mascotUrl(id), 'image/webp']]),
]);
const authorCookie = /(?:^|;\s*)quiz_author=([\w-]{1,480})\.([\w-]{43})\.([\w-]{43})(?:;|$)/;
const authorOwnerCookie = /(?:^|;\s*)quiz_question_owner=([\w-]{43})(?:;|$)/;
const authorQuestionRoute = /^\/api\/questions\/([\da-f-]{36})(?:\/media\/([\w-]+\.(?:jpg|png|webp|mp4|webm)))?$/;
const compressAsset = promisify(gzip);

function acceptsGzip(header = '') {
  const qualities = new Map(header.toLowerCase().split(',').map(token => {
    const [encoding, weight] = token.trim().split(/\s*;\s*/, 2);
    return [encoding, weight === undefined ? 1 : Number(weight.replace(/^q\s*=\s*/, ''))];
  }));
  return (qualities.get('gzip') ?? qualities.get('*') ?? 0) > 0;
}

function textField(form, name, maxLength) {
  const value = form.get(name) ?? '';
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new HttpError(`Сократите текст до ${maxLength} символов.`);
  }
  return value.trim();
}

function photoExtension(bytes) {
  // shortcut: validate raster signatures here, add server-side decoding if photos need normalization.
  const signature = (start, end) => bytes.toString('latin1', start, end);
  if (signature(0, 3) === '\xff\xd8\xff') return 'jpg';
  if (signature(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (signature(0, 4) === 'RIFF' && signature(8, 12) === 'WEBP') return 'webp';
  return null;
}

async function parseQuestion(form, fileSuffix = '') {
  const files = [];
  let videoDurationMs;
  async function attachment(field, format, name) {
    const file = form.get(field);
    const { maxBytes, description } = formats[format];
    if (!(file instanceof File) || !file.size || file.size > maxBytes) {
      throw new HttpError(`${name}. Добавьте файл подходящего размера. ${description}.`);
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const video = format === 'video' ? await inspectVideo(bytes) : null;
    const extension = video?.extension ?? photoExtension(bytes);
    if (!extension) {
      throw new HttpError(`${name}. Проверьте формат файла. ${description}.`);
    }
    const filename = `${field}${fileSuffix}.${extension}`;
    files.push({ filename, bytes });
    if (video) videoDurationMs = video.durationMs;
    return filename;
  }

  const format = form.get('format');
  if (!['text', 'photo', 'video'].includes(format)) {
    throw new HttpError('Выберите формат вопроса.');
  }
  const text = textField(form, 'question', 500);
  if (format === 'text' && !text) throw new HttpError('Напишите текст вопроса.');
  const background = form.get('background') ?? 'grid';
  if (!questionBackgrounds.includes(background)) throw new HttpError('Выберите фон вопроса.');
  const answerMode = form.get('answer-mode') ?? 'choices';
  if (!['choices', 'text', 'photo'].includes(answerMode)) throw new HttpError('Выберите способ ответа.');

  const answerIds = form.getAll('answer');
  const correctIds = new Set(form.getAll('correct'));
  if (answerMode === 'choices') {
    if (answerIds.length < 2 || answerIds.length > maxAnswers ||
        new Set(answerIds).size !== answerIds.length ||
        answerIds.some(id => typeof id !== 'string' || !/^\d{1,5}$/.test(id))) {
      throw new HttpError(`Добавьте от 2 до ${maxAnswers} вариантов ответа.`);
    }
    if (!correctIds.size || [...correctIds].some(id => !answerIds.includes(id))) {
      throw new HttpError('Отметьте хотя бы один правильный вариант.');
    }
  }

  const media = format === 'text' ? null : await attachment('question-media', format, 'Вопрос');
  const backgroundPhoto = background === 'photo' ? await attachment('question-background', 'photo', 'Фон вопроса') : null;
  const answers = [];
  const question = { format, text, media, background, backgroundPhoto, answers, videoDurationMs };
  if (answerMode === 'text') {
    const text = textField(form, 'reference-text', maxOpenAnswerLength);
    if (!text) throw new HttpError('Укажите правильный ответ.');
    question.openAnswer = { type: 'text', text };
    return { question, files };
  }
  if (answerMode === 'photo') {
    const photo = form.has('reference-photo') ? await attachment('reference-photo', 'photo', 'Правильный ответ') : null;
    question.openAnswer = { type: 'photo', photo };
    return { question, files };
  }

  for (const [index, id] of answerIds.entries()) {
    const type = form.get(`answer-type-${id}`);
    const label = `Вариант ${index + 1}`;
    const correct = correctIds.has(id);
    if (type === 'text') {
      const answer = textField(form, `answer-text-${id}`, 160);
      if (!answer) throw new HttpError(`${label}. Напишите текст ответа.`);
      answers.push({ text: answer, correct });
    } else if (type === 'photo') {
      const photo = await attachment(`answer-photo-${id}`, 'photo', label);
      answers.push({ photo, correct });
    } else {
      throw new HttpError(`${label}. Выберите формат ответа.`);
    }
  }

  return { question, files };
}

async function readBody(request, maxBytes, errorMessage) {
  const tooLarge = () => new HttpError(errorMessage, 413);
  if (Number(request.headers['content-length']) > maxBytes) throw tooLarge();

  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }
  return chunks;
}

function isMultipart(request) {
  return request.headers['content-type']?.startsWith('multipart/form-data;');
}

async function readMultipart(request, maxBytes, sizeError) {
  const chunks = await readBody(request, maxBytes, sizeError);
  try {
    return await new Response(new Blob(chunks), {
      headers: { 'Content-Type': request.headers['content-type'] },
    }).formData();
  } catch {
    throw new HttpError('Не удалось прочитать форму. Отправьте её ещё раз.');
  }
}

async function readForm(request) {
  if (!isMultipart(request)) throw new HttpError('Отправьте вопрос через форму.');
  const sizeError = 'Суммарный размер файлов превышает 25 МБ.';
  const form = await readMultipart(request, maxUploadBytes + 64 * 1024, sizeError);
  const fileBytes = [...form.values()].reduce(
    (total, value) => total + (value instanceof File ? value.size : 0), 0,
  );
  if (fileBytes > maxUploadBytes) throw new HttpError(sizeError, 413);
  return form;
}

async function readAction(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new HttpError('Отправь действие через страницу игры.');
  }
  const chunks = await readBody(request, 4096, 'Слишком большой запрос.');
  let action;
  try {
    action = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError('Не удалось прочитать запрос. Попробуй ещё раз.');
  }
  if (!action || typeof action !== 'object' || Array.isArray(action)) {
    throw new HttpError('Не удалось прочитать запрос. Попробуй ещё раз.');
  }
  return action;
}

async function readJoin(request) {
  if (!isMultipart(request)) {
    const { name, mascot } = await readAction(request);
    return { name, mascot };
  }
  const sizeError = 'Фото игрока слишком большое. Попробуй другое фото.';
  const form = await readMultipart(request, maxPlayerPhotoBytes + 4096, sizeError);
  const player = { name: form.get('name'), mascot: form.get('mascot') ?? undefined };
  const file = form.get('photo');
  if (file === null) return player;
  if (!(file instanceof File) || !file.size) throw new HttpError('Выбери фото ещё раз.');
  if (file.size > maxPlayerPhotoBytes) throw new HttpError(sizeError, 413);
  const photo = Buffer.from(await file.arrayBuffer());
  if (photoExtension(photo) !== 'jpg') throw new HttpError('Не удалось прочитать фото. Попробуй JPG или PNG.');
  return { ...player, photo };
}

async function readAnswer(request) {
  if (!isMultipart(request)) {
    const { questionId, selected, responseText } = await readAction(request);
    return { questionId, selected, responseText };
  }
  const { maxBytes, description } = formats.photo;
  const message = `Прикрепи фото в подходящем формате. ${description}.`;
  const form = await readMultipart(request, maxBytes + 4096, message);
  const file = form.get('photo');
  if (!(file instanceof File) || !file.size) throw new HttpError(message);
  if (file.size > maxBytes) throw new HttpError(message, 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const extension = photoExtension(bytes);
  if (!extension) throw new HttpError(message);
  return { questionId: form.get('question-id'), responsePhoto: { bytes, extension } };
}

async function saveQuestion(dataDirectory, { question, files }) {
  const id = randomUUID();
  await mkdir(dataDirectory, { recursive: true });
  const pending = await mkdtemp(join(dataDirectory, '.pending-'));
  try {
    for (const { filename, bytes } of files) {
      await writeFile(join(pending, filename), bytes);
    }
    await writeFile(
      join(pending, 'question.json'),
      JSON.stringify({ id, submittedAt: new Date().toISOString(), ...question }, null, 2),
    );
    await rename(pending, join(dataDirectory, id));
  } catch (error) {
    await rm(pending, { recursive: true, force: true });
    throw error;
  }
  return id;
}

async function updateQuestion(dataDirectory, previous, { question, files }) {
  const { id, submittedAt, author, ownerKey } = previous;
  const directory = join(dataDirectory, id);
  const pending = join(directory, `.question-${randomUUID()}.json`);
  const removeFiles = filenames => Promise.all(filenames.map(filename =>
    rm(join(directory, filename), { force: true }).catch(console.error)));
  try {
    for (const { filename, bytes } of files) {
      await writeFile(join(directory, filename), bytes);
    }
    await writeFile(pending, JSON.stringify({ id, submittedAt, author, ownerKey, ...question }, null, 2));
    // Unique filenames keep the previous version intact until its metadata is replaced.
    await rename(pending, join(directory, 'question.json'));
  } catch (error) {
    await rm(pending, { force: true }).catch(console.error);
    await removeFiles(files.map(file => file.filename));
    throw error;
  }
  await removeFiles(questionAttachments(previous));
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

export function createQuizServer({
  dataDirectory = defaultDataDirectory,
  hostCode = demoOrganizerCode,
  adminUsername = 'admin',
  adminPassword = demoAdminPassword,
  publicUrl,
  now = Date.now,
  randomIndex,
  initiallyActive,
} = {}) {
  const compressedAssets = new Map();
  async function gzipAsset(filename) {
    const file = await stat(filename);
    let cached = compressedAssets.get(filename.href);
    if (cached?.modified !== file.mtimeMs || cached?.size !== file.size) {
      cached = { modified: file.mtimeMs, size: file.size, bytes: readFile(filename).then(compressAsset) };
      compressedAssets.set(filename.href, cached);
      cached.bytes.catch(() => {
        if (compressedAssets.get(filename.href) === cached) compressedAssets.delete(filename.href);
      });
    }
    return cached.bytes;
  }

  const publicOrigin = publicUrl ? new URL(publicUrl).origin : null;
  if (publicOrigin && !/^https?:\/\//.test(publicOrigin)) throw new Error('QUIZ_PUBLIC_URL must use HTTP or HTTPS');
  const game = createGame({ dataDirectory, hostCode, now, randomIndex, initiallyActive });
  const playerCookie = /(?:^|;\s*)quiz_player=([\w-]{43})(?:;|$)/;
  const organizerCookie = /(?:^|;\s*)quiz_organizer=(legacy|[\da-f-]{36})\.([\w-]{43})(?:;|$)/;
  const authorKey = randomBytes(32);
  const signAuthor = value => createHmac('sha256', authorKey).update(value).digest();
  const organizerKey = randomBytes(32);
  const signOrganizer = session => createHmac('sha256', organizerKey).update(session).digest('base64url');
  const secure = publicOrigin?.startsWith('https:') ? '; Secure' : '';
  const adminApi = createAdminApi({ dataDirectory, game, username: adminUsername, password: adminPassword, secure, readAction, json });

  function readAuthor(request) {
    const cookie = request.headers.cookie?.match(authorCookie);
    if (!cookie) return null;
    const [, value, ownerKey, signature] = cookie;
    const expected = signAuthor(`${value}.${ownerKey}`).toString('base64url');
    return timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
      ? { name: Buffer.from(value, 'base64url').toString('utf8'), ownerKey }
      : null;
  }

  async function sendAuthorQuestions(request, response, route) {
    const [, id, filename] = route ?? [];
    const { method } = request;
    if (!id && method === 'POST' && !(await game.availability()).open) {
      throw new HttpError('Игра уже началась. Приём вопросов закрыт.', 409);
    }
    const signInError = 'Войди по никнейму, чтобы работать с вопросами.';
    const author = readAuthor(request);
    if (!author) throw new HttpError(signInError, 401);
    if (!id && method === 'GET') {
      const questions = await game.listQuestions(author.ownerKey);
      return json(response, 200, questions.toReversed().map(({ id, text, format, submittedAt }) =>
        ({ id, text, format, submittedAt })));
    }
    if (id && (method === 'GET' || (method === 'HEAD' && filename))) {
      const question = await game.readQuestion(id, author.ownerKey);
      if (!filename) return json(response, 200, question);
      if (!questionAttachments(question).includes(filename)) throw new HttpError('Вложение не найдено.', 404);
      return sendMedia(request, response, join(dataDirectory, id, filename));
    }
    if (id && !filename && method === 'DELETE') {
      await game.removeQuestion(id, author.ownerKey);
      return json(response, 200, { id });
    }
    if ((!id && method === 'POST') || (id && !filename && method === 'PUT')) {
      const form = await readForm(request);
      if (form.get('author') !== author.name) throw new HttpError(signInError, 401);
      const submission = await parseQuestion(form, id ? `-${randomUUID()}` : '');
      if (id) {
        await game.updateQuestion(id, author.ownerKey, previous => updateQuestion(dataDirectory, previous, submission));
        return json(response, 200, { id });
      }
      submission.question.author = author.name;
      submission.question.ownerKey = author.ownerKey;
      const createdId = await game.collect(() => saveQuestion(dataDirectory, submission));
      return json(response, 201, { id: createdId });
    }
    throw new HttpError('Страница не найдена.', 404);
  }

  function readOrganizerSession(request) {
    const cookie = request.headers.cookie?.match(organizerCookie);
    if (!cookie) return;
    const [, session, signature] = cookie;
    if (timingSafeEqual(Buffer.from(signature), Buffer.from(signOrganizer(session)))) {
      return session === 'legacy' ? null : session;
    }
  }

  function sendOrganizerState(response, state) {
    const session = state.sessionId ?? 'legacy';
    response.setHeader('Set-Cookie', `quiz_organizer=${session}.${signOrganizer(session)}; Path=/api/game; HttpOnly; SameSite=Strict${secure}`);
    sendGameState(response, { ...state, canControl: true });
  }

  function sendGameState(response, state) {
    json(response, 200, { ...state, serverTime: now() });
  }

  async function sendGameEvents(response) {
    function write(frame) {
      if (response.destroyed || response.writableEnded) return;
      if (!response.write(frame)) response.destroy();
    }
    const notify = change => {
      write(`event: change\ndata: ${JSON.stringify(change)}\n\n`);
      if (change.active === false && !response.destroyed) response.end();
    };
    const { revision, unsubscribe } = await game.subscribe(notify);
    if (response.destroyed) {
      unsubscribe();
      return;
    }
    const heartbeat = setInterval(() => write(': keep-alive\n\n'), 15_000);
    heartbeat.unref();
    response.once('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    notify({ revision, urgent: true });
  }

  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const [pathname, query] = request.url.split('?', 2);
    const page = pageRoutes.has(pathname) || adminQuestionPage.test(pathname);
    // Radix adds styles for modal scroll locking and select viewports.
    const nonce = page ? randomBytes(16).toString('base64') : null;
    const asset = page ? ['./public/index.html', 'text/html; charset=utf-8'] : assets.get(pathname);
    const formPreview = pathname === '/' && new URLSearchParams(query).has('preview');
    const frameAncestors = pathname === '/preview' || formPreview ? "'self'" : "'none'";
    const styles = nonce ? ` style-src 'self' 'nonce-${nonce}';` : '';
    response.setHeader('Content-Security-Policy', `default-src 'self';${styles} img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors ${frameAncestors}; base-uri 'none'`);
    const authorQuestionPath = authorQuestionRoute.exec(pathname);
    const mediaPath = /^\/api\/game\/media\/([\da-f-]{36})\/([\w-]+\.(?:jpg|png|webp|mp4|webm))$/.exec(pathname);
    const playerPhotoPath = /^\/api\/game\/player-photo\/([\da-f-]{36})\.jpg$/.exec(pathname);
    const votingPhotoPath = /^\/api\/game\/photo-vote\/([\da-f-]{36})\/([\da-f-]{36})\/(\d{1,2})$/.exec(pathname);
    const token = request.headers.cookie?.match(playerCookie)?.[1];
    try {
      if (pathname.startsWith('/admin/api/')) {
        await adminApi(request, response, pathname);
      } else if (request.method === 'GET' && pathname === '/api/question-collection') {
        const { active, open } = await game.availability();
        json(response, 200, { active, open });
      } else if (request.method === 'GET' && pathname === '/api/question-author') {
        json(response, 200, { author: readAuthor(request)?.name ?? null });
      } else if (request.method === 'POST' && pathname === '/api/question-author') {
        const { name } = await readAction(request);
        const author = typeof name === 'string' ? name.trim().toWellFormed() : '';
        if (!author || author.length > maxAuthorNameLength) {
          throw new HttpError(`Введи никнейм длиной от 1 до ${maxAuthorNameLength} символов.`);
        }
        const ownerToken = request.headers.cookie?.match(authorOwnerCookie)?.[1] ?? randomBytes(32).toString('base64url');
        const ownerKey = createHash('sha256').update(ownerToken).digest('base64url');
        const value = `${Buffer.from(author).toString('base64url')}.${ownerKey}`;
        const signature = signAuthor(value).toString('base64url');
        response.setHeader('Set-Cookie', [
          `quiz_author=${value}.${signature}; Path=/; HttpOnly; SameSite=Lax${secure}`,
          `quiz_question_owner=${ownerToken}; Path=/api/question-author; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`,
        ]);
        json(response, 200, { author });
      } else if (pathname === '/api/questions' || authorQuestionPath) {
        await sendAuthorQuestions(request, response, authorQuestionPath);
      } else if (request.method === 'GET' && pathname === '/api/game') {
        const serverReceivedAt = now();
        const state = await game.state(token);
        const canControl = readOrganizerSession(request) === state.sessionId;
        sendGameState(response, { ...state, serverReceivedAt, ...(canControl && { canControl }) });
      } else if (request.method === 'GET' && pathname === '/api/game/events') {
        await sendGameEvents(response);
      } else if (mediaPath && (request.method === 'GET' || request.method === 'HEAD')) {
        const [, id, filename] = mediaPath;
        const size = new URLSearchParams(query).get('size');
        await sendMedia(request, response, await game.media(id, filename), size);
      } else if (playerPhotoPath && (request.method === 'GET' || request.method === 'HEAD')) {
        await sendMedia(request, response, await game.playerPhoto(playerPhotoPath[1]));
      } else if (votingPhotoPath && (request.method === 'GET' || request.method === 'HEAD')) {
        const [, sessionId, questionId, index] = votingPhotoPath;
        const size = new URLSearchParams(query).get('size') === 'thumb' ? 'thumb' : undefined;
        await sendMedia(request, response, await game.votingPhoto(sessionId, questionId, Number(index), token), size);
      } else if (request.method === 'GET' && pathname === '/api/game/link') {
        await game.assertActive();
        const baseUrl = publicOrigin ?? `http://${request.headers.host}`;
        json(response, 200, { url: new URL('/play', baseUrl).href });
      } else if (request.method === 'GET' && pathname === '/api/game/qr') {
        await game.assertActive();
        const baseUrl = publicOrigin ?? `http://${request.headers.host}`;
        const qr = createQrCode(0, 'M');
        qr.addData(new URL('/play', baseUrl).href);
        qr.make();
        const gif = Buffer.from(qr.createDataURL(6, 24).split(',')[1], 'base64');
        response.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' });
        response.end(gif);
      } else if (request.method === 'POST' && pathname === '/api/game/join') {
        const joined = await game.join(await readJoin(request), token);
        response.setHeader('Set-Cookie', `quiz_player=${joined.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`);
        sendGameState(response, joined.state);
      } else if (request.method === 'POST' && pathname === '/api/game/start') {
        const { code } = await readAction(request);
        sendOrganizerState(response, await game.start(code));
      } else if (request.method === 'POST' && pathname === '/api/game/pause') {
        sendOrganizerState(response, await game.setPaused(await readAction(request), readOrganizerSession(request)));
      } else if (request.method === 'POST' && pathname === '/api/game/reset') {
        sendGameState(response, await game.reset(await readAction(request)));
      } else if (request.method === 'POST' && pathname === '/api/game/answer') {
        if (!token) throw new HttpError('Для ответа нужно войти в лобби до начала игры.', 403);
        sendGameState(response, await game.answer(await readAnswer(request), token));
      } else if (request.method === 'POST' && pathname === '/api/game/photo-answers') {
        const { code } = await readAction(request);
        json(response, 200, await game.photoAnswers(code));
      } else if (request.method === 'POST' && pathname === '/api/game/photo-answer') {
        await sendMedia(request, response, await game.photoAnswer(await readAction(request)));
      } else if (request.method === 'POST' && pathname === '/api/game/photo-vote') {
        if (!token) throw new HttpError('Голосовать могут участники игры.', 403);
        sendGameState(response, await game.voteForPhoto(await readAction(request), token));
      } else if (request.method === 'POST' && pathname === '/api/game/player-vote') {
        if (!token) throw new HttpError('Голосовать могут участники игры.', 403);
        sendGameState(response, await game.voteForPlayer(await readAction(request), token));
      } else if (request.method === 'POST' && pathname === '/api/game/final-bet') {
        if (!token) throw new HttpError('Ставки доступны участникам игры.', 403);
        sendGameState(response, await game.placeFinalBet(await readAction(request), token));
      } else if ((request.method === 'GET' || request.method === 'HEAD') && asset) {
        if (gamePages.has(pathname) && !(await game.availability()).active) {
          response.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }).end();
          return;
        }
        const [filename, contentType] = asset;
        const file = new URL(filename, import.meta.url);
        const compressible = pathname.startsWith('/assets/');
        const compressed = compressible && acceptsGzip(request.headers['accept-encoding']);
        const content = await (compressed ? gzipAsset(file) : readFile(file));
        const body = page ? Buffer.from(content.toString().replace('__STYLE_NONCE__', nonce)) : content;
        if (compressible) response.setHeader('Vary', 'Accept-Encoding');
        if (compressed) response.setHeader('Content-Encoding', 'gzip');
        if (page) response.setHeader('Cache-Control', 'no-store');
        response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length });
        response.end(request.method === 'HEAD' ? undefined : body);
      } else {
        json(response, 404, { error: 'Страница не найдена.' });
      }
    } catch (error) {
      if (response.destroyed) return;
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      request.resume();
      if (error instanceof HttpError) {
        json(response, error.status, { error: error.message });
      } else {
        console.error(error);
        json(response, 500, { error: 'Сервер не смог обработать запрос. Попробуй ещё раз.' });
      }
    }
  });
  server.on('listening', () => game.useLiveClock(true));
  server.on('close', () => game.useLiveClock(false));
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000);
  const { QUIZ_ADMIN_USERNAME: adminUsername, QUIZ_ADMIN_PASSWORD: adminPassword, QUIZ_HOST_CODE: hostCode } = process.env;
  if (process.env.NODE_ENV === 'production' && (
    !adminUsername?.trim() || !adminPassword?.trim() || adminPassword === demoAdminPassword ||
    !hostCode?.trim() || hostCode === demoOrganizerCode
  )) {
    throw new Error('Set QUIZ_ADMIN_USERNAME, QUIZ_ADMIN_PASSWORD and QUIZ_HOST_CODE with non-demo credentials.');
  }
  const server = createQuizServer({
    adminUsername,
    adminPassword,
    hostCode,
    initiallyActive: false,
    dataDirectory: process.env.QUIZ_DATA_DIR,
    publicUrl: process.env.QUIZ_PUBLIC_URL,
  });
  server.listen(port, host, () => {
    console.log(`Новогодний квиз доступен на http://${host}:${server.address().port}`);
  });
}

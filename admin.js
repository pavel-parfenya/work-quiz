import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { HttpError } from './http-error.js';
import { sendMedia } from './media.js';
import { questionAttachments } from './questions.js';

const sessionPath = '/admin/api/session';
const questionsPath = '/admin/api/questions';
const sessionSeconds = 8 * 60 * 60;
const adminCookie = /(?:^|;\s*)quiz_admin=(\d{13})\.([\w-]{43})(?:;|$)/;
const questionRoute = /^\/admin\/api\/questions\/([\da-f-]{36})(?:\/media\/([\w-]+\.(?:jpg|png|webp|mp4|webm)))?$/;
const digest = value => createHash('sha256').update(value).digest();

export function createAdminApi({ dataDirectory, game, username, password, secure, readAction, json }) {
  if (!username || !password) throw new Error('Admin credentials must not be empty.');
  const usernameDigest = digest(username);
  const passwordDigest = digest(password);
  const sessionKey = randomBytes(32);
  const sign = expires => createHmac('sha256', sessionKey).update(expires).digest();
  const cookie = (value, age) => `quiz_admin=${value}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;

  function signedIn(request) {
    const match = request.headers.cookie?.match(adminCookie);
    if (!match) return false;
    const [, expires, signature] = match;
    return Number(expires) > Date.now() &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(sign(expires).toString('base64url')));
  }

  return async (request, response, pathname) => {
    const { method } = request;
    if (method === 'POST' && pathname === sessionPath) {
      const { username, password } = await readAction(request);
      const userMatches = typeof username === 'string' && timingSafeEqual(digest(username), usernameDigest);
      const passwordMatches = typeof password === 'string' && timingSafeEqual(digest(password), passwordDigest);
      if (!userMatches || !passwordMatches) throw new HttpError('Проверь логин и пароль.', 401);
      const expires = String(Date.now() + sessionSeconds * 1000);
      response.setHeader('Set-Cookie', cookie(`${expires}.${sign(expires).toString('base64url')}`, sessionSeconds));
      return json(response, 200, { authenticated: true });
    }

    if (!signedIn(request)) throw new HttpError('Войди в кабинет администратора.', 401);
    if (method === 'DELETE' && pathname === sessionPath) {
      response.setHeader('Set-Cookie', cookie('', 0));
      return json(response, 200, { authenticated: false });
    }
    if (pathname === '/admin/api/activation' && (method === 'GET' || method === 'PUT')) {
      const { active, sessionId } = method === 'PUT'
        ? await game.setActive((await readAction(request)).active)
        : await game.availability();
      return json(response, 200, { active, sessionId });
    }
    if (method === 'POST' && pathname === '/admin/api/game/reset') {
      const { sessionId } = await game.adminReset(await readAction(request));
      return json(response, 200, { sessionId });
    }
    if (method === 'GET' && pathname === questionsPath) {
      const questions = await game.listQuestions();
      return json(response, 200, questions.toReversed().map(({ id, text, author, format, submittedAt }) =>
        ({ id, text, author, format, submittedAt })));
    }

    const route = questionRoute.exec(pathname);
    if (route) {
      const [, id, filename] = route;
      if (method === 'DELETE' && !filename) {
        await game.removeQuestion(id);
        return json(response, 200, { id });
      }
      if (method === 'GET' || (method === 'HEAD' && filename)) {
        const question = await game.readQuestion(id);
        if (!question) throw new HttpError('Вопрос не найден.', 404);
        if (!filename) return json(response, 200, question);
        if (!questionAttachments(question).includes(filename)) throw new HttpError('Вложение не найдено.', 404);
        return sendMedia(request, response, join(dataDirectory, id, filename));
      }
    }
    throw new HttpError('Страница не найдена.', 404);
  };
}

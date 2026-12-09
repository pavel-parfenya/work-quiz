import type { IncomingMessage } from 'node:http';
import { maxUploadBytes } from '@work-quiz/shared';
import { QuizHttpError } from '../http-error';

export function isMultipartRequest(request: IncomingMessage): boolean {
  const contentType = request.headers['content-type'];
  return typeof contentType === 'string' && contentType.startsWith('multipart/form-data;');
}

export async function readBodyChunks(
  request: IncomingMessage,
  maxBytes: number,
  errorMessage: string,
): Promise<Buffer[]> {
  const tooLarge = (): QuizHttpError => new QuizHttpError(errorMessage, 413);
  const declaredLength = Number(request.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw tooLarge();
  }

  let size = 0;
  const chunks: Buffer[] = [];
  for await (const rawChunk of request.iterator({ destroyOnReturn: false })) {
    const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
    size += chunk.length;
    if (size > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }
  return chunks;
}

export async function readMultipartFormData(
  request: IncomingMessage,
  maxBytes: number,
  sizeError: string,
): Promise<FormData> {
  const contentType = request.headers['content-type'];
  if (!contentType) {
    throw new QuizHttpError('Не удалось прочитать форму. Отправьте её ещё раз.');
  }
  const chunks = await readBodyChunks(request, maxBytes, sizeError);
  try {
    return await new Response(new Blob(chunks), {
      headers: { 'Content-Type': contentType },
    }).formData();
  } catch {
    throw new QuizHttpError('Не удалось прочитать форму. Отправьте её ещё раз.');
  }
}

export async function readQuestionMultipartForm(request: IncomingMessage): Promise<FormData> {
  if (!isMultipartRequest(request)) {
    throw new QuizHttpError('Отправьте вопрос через форму.');
  }
  const sizeError = 'Суммарный размер файлов превышает 25 МБ.';
  const form = await readMultipartFormData(request, maxUploadBytes + 64 * 1024, sizeError);
  let fileBytes = 0;
  for (const value of form.values()) {
    if (value instanceof File) fileBytes += value.size;
  }
  if (fileBytes > maxUploadBytes) throw new QuizHttpError(sizeError, 413);
  return form;
}

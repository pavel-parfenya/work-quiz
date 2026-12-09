import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { BufferSource, Input, MP4, WEBM } from 'mediabunny';
import sharp from 'sharp';
import { HttpError } from './http-error.js';

const mediaTypes = new Map([
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.mp4', 'video/mp4'],
  ['.webm', 'video/webm'],
]);
const renditions = new Map();
const renditionSizes = new Map([['thumb', 640], ['small', 768], ['large', 1536]]);

function renderImage(filename, file, size) {
  const edge = renditionSizes.get(size);
  const key = `${filename}:${file.size}:${file.mtimeMs}:${edge}`;
  const cached = renditions.get(key);
  if (cached) return cached.bytes;

  const image = sharp(filename, { limitInputPixels: 40_000_000 });
  const rendition = image.metadata().then(async ({ width, height, pages }) => {
    if (pages > 1) return null;
    const bytes = await image.autoOrient().resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer();
    return Math.max(width, height) > edge || bytes.length < file.size ? bytes : null;
  }).catch(() => null);
  const timer = setTimeout(() => renditions.delete(key), 120_000).unref();
  renditions.set(key, { bytes: rendition, timer });
  if (renditions.size > 64) {
    const oldest = renditions.keys().next().value;
    clearTimeout(renditions.get(oldest).timer);
    renditions.delete(oldest);
  }
  return rendition;
}

export async function inspectVideo(bytes) {
  const input = new Input({ formats: [MP4, WEBM], source: new BufferSource(bytes) });
  try {
    const format = await input.getFormat();
    const video = await input.getPrimaryVideoTrack();
    if (!video || !await video.getCodecParameterString()) throw new Error('Missing video track');
    const durationMs = Math.ceil(1000 * await input.computeDuration());
    if (!Number.isSafeInteger(durationMs) || durationMs <= 0) throw new Error('Invalid video duration');
    return { extension: format === MP4 ? 'mp4' : 'webm', durationMs };
  } catch {
    throw new HttpError('Не удалось прочитать видео. Загрузи воспроизводимый MP4 или WebM.');
  } finally {
    input.dispose();
  }
}

function byteRange(header, size) {
  const parts = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!parts || (!parts[1] && !parts[2])) return null;
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
  const end = parts[1] && parts[2] ? Math.min(Number(parts[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function sendMedia(request, response, filename, size) {
  const type = mediaTypes.get(extname(filename));
  if (!type) throw new HttpError('Вложение не найдено.', 404);
  const file = await stat(filename).catch(error => {
    if (error.code === 'ENOENT') throw new HttpError('Вложение не найдено.', 404);
    throw error;
  });
  if (!file.isFile()) throw new HttpError('Вложение не найдено.', 404);
  const rendition = type.startsWith('image/') && renditionSizes.has(size) ? await renderImage(filename, file, size) : null;
  const length = rendition?.length ?? file.size;

  const headers = {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Type': rendition ? 'image/webp' : type,
  };
  let range;
  if (request.headers.range) {
    range = byteRange(request.headers.range, length);
    if (!range) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${length}` });
      response.end();
      return;
    }
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${length}`;
  }
  headers['Content-Length'] = range ? range.end - range.start + 1 : length;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  if (rendition) return response.end(range ? rendition.subarray(range.start, range.end + 1) : rendition);
  await pipeline(createReadStream(filename, range), response);
}

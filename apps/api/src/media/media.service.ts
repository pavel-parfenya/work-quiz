import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createReadStream, type Stats } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { formats } from '@work-quiz/shared';
import { QuizHttpError } from '../common/http-error';
import {
  convertHeicBytesToJpeg,
  normalizeUploadedPhoto,
  type PreparedPhoto,
} from './photo-normalizer';
import {
  inspectVideoBytes,
  normalizeUploadedVideo,
  type PreparedVideo,
  type SupportedVideoExtension,
} from './video-normalizer';

const MEDIA_TYPES = new Map<string, string>([
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.mp4', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
]);

const RENDITION_SIZES = new Map<string, number>([
  ['thumb', 640],
  ['small', 768],
  ['large', 1536],
]);

interface CachedRendition {
  readonly bytes: Promise<Buffer | null>;
  readonly timer: NodeJS.Timeout;
}

interface ByteRange {
  readonly start: number;
  readonly end: number;
}

export interface InspectedVideo {
  readonly extension: SupportedVideoExtension;
  readonly durationMs: number;
}

export type { PreparedPhoto, PreparedVideo };

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function parseByteRange(header: string, size: number): ByteRange | null {
  const parts = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!parts || (!parts[1] && !parts[2])) return null;
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
  const end = parts[1] && parts[2] ? Math.min(Number(parts[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

@Injectable()
export class MediaService implements OnModuleDestroy {
  private readonly renditions = new Map<string, CachedRendition>();

  onModuleDestroy(): void {
    for (const cached of this.renditions.values()) {
      clearTimeout(cached.timer);
    }
    this.renditions.clear();
  }

  private renderImage(filename: string, file: Stats, size: string): Promise<Buffer | null> {
    const edge = RENDITION_SIZES.get(size);
    if (!edge) return Promise.resolve(null);

    const key = `${filename}:${file.size}:${file.mtimeMs}:${edge}`;
    const cached = this.renditions.get(key);
    if (cached) return cached.bytes;

    const image = sharp(filename, { limitInputPixels: 64_000_000 });
    const rendition = image
      .metadata()
      .then(async ({ width = 0, height = 0, pages = 1 }) => {
        if (pages > 1) return null;
        const bytes = await image
          .autoOrient()
          .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
        return Math.max(width, height) > edge || bytes.length < file.size ? bytes : null;
      })
      .catch(() => null);

    const timer = setTimeout(() => this.renditions.delete(key), 120_000).unref();
    this.renditions.set(key, { bytes: rendition, timer });
    if (this.renditions.size > 64) {
      const oldest = this.renditions.keys().next().value;
      if (oldest !== undefined) {
        const entry = this.renditions.get(oldest);
        if (entry) clearTimeout(entry.timer);
        this.renditions.delete(oldest);
      }
    }
    return rendition;
  }

  async inspectVideo(bytes: Buffer): Promise<InspectedVideo> {
    try {
      const { extension, durationMs } = await inspectVideoBytes(bytes);
      return { extension, durationMs };
    } catch {
      throw new QuizHttpError('Не удалось прочитать видео. Загрузи воспроизводимый MP4, MOV или WebM.');
    }
  }

  async prepareVideo(bytes: Buffer): Promise<PreparedVideo> {
    try {
      return await normalizeUploadedVideo(bytes);
    } catch {
      throw new QuizHttpError('Не удалось прочитать видео. Загрузи воспроизводимый MP4, MOV или WebM.');
    }
  }

  async preparePhoto(bytes: Buffer, maxBytes: number, errorMessage: string): Promise<PreparedPhoto> {
    try {
      return await normalizeUploadedPhoto(bytes, maxBytes);
    } catch {
      throw new QuizHttpError(errorMessage);
    }
  }

  async convertHeicToJpeg(bytes: Buffer): Promise<Buffer> {
    try {
      return await convertHeicBytesToJpeg(bytes, formats.photo.maxBytes);
    } catch {
      throw new QuizHttpError('Не удалось открыть HEIC-фото. Попробуй другую картинку.');
    }
  }

  async sendMedia(
    request: Request,
    response: Response,
    filename: string,
    size?: string | null,
  ): Promise<void> {
    const type = MEDIA_TYPES.get(extname(filename));
    if (!type) throw new QuizHttpError('Вложение не найдено.', 404);

    const file = await stat(filename).catch(error => {
      if (isEnoent(error)) throw new QuizHttpError('Вложение не найдено.', 404);
      throw error;
    });
    if (!file.isFile()) throw new QuizHttpError('Вложение не найдено.', 404);

    const rendition = type.startsWith('image/') && size && RENDITION_SIZES.has(size)
      ? await this.renderImage(filename, file, size)
      : null;
    const length = rendition?.length ?? file.size;

    const headers: Record<string, string | number> = {
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Content-Type': rendition ? 'image/webp' : type,
    };

    let range: ByteRange | undefined;
    if (request.headers.range) {
      const parsed = parseByteRange(request.headers.range, length);
      if (!parsed) {
        response.writeHead(416, { ...headers, 'Content-Range': `bytes */${length}` });
        response.end();
        return;
      }
      range = parsed;
      headers['Content-Range'] = `bytes ${range.start}-${range.end}/${length}`;
    }

    headers['Content-Length'] = range ? range.end - range.start + 1 : length;
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    if (rendition) {
      response.end(range ? rendition.subarray(range.start, range.end + 1) : rendition);
      return;
    }
    await pipeline(createReadStream(filename, range), response);
  }
}

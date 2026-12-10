import { resolve, sep } from 'node:path';
import { QuizHttpError } from '../http-error';

const UUID_PATTERN = /^[\da-f-]{36}$/;
const ATTACHMENT_FILENAME_PATTERN = /^[\w-]+\.(?:jpg|png|webp|mp4|webm|mov)$/;
const SAFE_HOST_PATTERN = /^(?:[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*|\[[0-9a-fA-F:]+\])(?::\d{1,5})?$/;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function isSafeAttachmentFilename(value: unknown): value is string {
  return typeof value === 'string' && ATTACHMENT_FILENAME_PATTERN.test(value);
}

export function assertUuidParam(value: string, notFoundMessage = 'Страница не найдена.'): string {
  if (!isUuid(value)) throw new QuizHttpError(notFoundMessage, 404);
  return value;
}

export function assertAttachmentFilename(value: string): string {
  if (!isSafeAttachmentFilename(value)) throw new QuizHttpError('Вложение не найдено.', 404);
  return value;
}

export function assertSafePathInside(baseDirectory: string, ...segments: string[]): string {
  const baseResolved = resolve(baseDirectory);
  const targetResolved = resolve(baseResolved, ...segments);
  if (targetResolved !== baseResolved && !targetResolved.startsWith(baseResolved + sep)) {
    throw new QuizHttpError('Вложение не найдено.', 404);
  }
  return targetResolved;
}

export function resolveSafeBaseOrigin(publicOrigin: string | null, hostHeader?: string): string {
  if (publicOrigin) return publicOrigin;
  if (!hostHeader || !SAFE_HOST_PATTERN.test(hostHeader)) {
    throw new QuizHttpError('Некорректный заголовок Host.', 400);
  }
  return `http://${hostHeader}`;
}

export type SupportedPhotoExtension = 'jpg' | 'png' | 'webp';

const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'mif1',
  'msf1',
  'heim',
  'heis',
  'hevm',
  'hevs',
]);

export function photoExtensionFromMagicBytes(bytes: Buffer): SupportedPhotoExtension | null {
  const signature = (start: number, end: number): string => bytes.toString('latin1', start, end);
  if (signature(0, 3) === '\xff\xd8\xff') return 'jpg';
  if (signature(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (signature(0, 4) === 'RIFF' && signature(8, 12) === 'WEBP') return 'webp';
  return null;
}

export function isHeicMagicBytes(bytes: Buffer): boolean {
  if (bytes.length < 16 || bytes.toString('latin1', 4, 8) !== 'ftyp') return false;
  const majorBrand = bytes.toString('latin1', 8, 12).toLowerCase();
  if (HEIC_BRANDS.has(majorBrand)) return true;
  const declaredBoxSize = bytes.readUInt32BE(0);
  const boxEnd = Math.min(bytes.length, declaredBoxSize >= 16 ? declaredBoxSize : bytes.length, 64);
  for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
    if (HEIC_BRANDS.has(bytes.toString('latin1', offset, offset + 4).toLowerCase())) {
      return true;
    }
  }
  return false;
}

import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import {
  isHeicMagicBytes,
  photoExtensionFromMagicBytes,
  type SupportedPhotoExtension,
} from '../common/utils/validation.util';

const execFileAsync = promisify(execFile);

const HEIC_TIMEOUT_MS = 30_000;
const HEIC_MAX_BUFFER = 2 * 1024 * 1024;
const MAX_INPUT_PIXELS = 64_000_000;
const NORMALIZE_ATTEMPTS: ReadonlyArray<readonly [number, number]> = [
  [1920, 86],
  [1920, 76],
  [1440, 68],
  [1080, 58],
];

export interface PreparedPhoto {
  readonly extension: SupportedPhotoExtension;
  readonly bytes: Buffer;
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

async function runTool(binary: string, args: string[]): Promise<boolean> {
  try {
    await execFileAsync(binary, args, {
      timeout: HEIC_TIMEOUT_MS,
      maxBuffer: HEIC_MAX_BUFFER,
    });
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
}

async function readConvertedJpeg(workDir: string, primaryOutput: string): Promise<Buffer> {
  try {
    return await readFile(primaryOutput);
  } catch (error) {
    if (!isEnoent(error)) throw error;
  }
  const files = (await readdir(workDir))
    .filter(name => /^output-\d+\.jpg$/i.test(name))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
  const first = files[0];
  if (!first) throw new Error('HEIC converter produced no JPEG output');
  return readFile(join(workDir, first));
}

async function decodeHeicToJpegBuffer(bytes: Buffer): Promise<Buffer> {
  const workDir = await mkdtemp(join(tmpdir(), 'work-quiz-photo-'));
  const inputPath = join(workDir, 'input.heic');
  const outputPath = join(workDir, 'output.jpg');

  try {
    await writeFile(inputPath, bytes);
    const usedHeifConvert = await runTool('heif-convert', ['-q', '92', inputPath, outputPath]);
    if (usedHeifConvert) {
      return await readConvertedJpeg(workDir, outputPath);
    }
    const usedSips = await runTool('sips', [
      '-s',
      'format',
      'jpeg',
      '-s',
      'formatOptions',
      '92',
      inputPath,
      '--out',
      outputPath,
    ]);
    if (usedSips) {
      return await readConvertedJpeg(workDir, outputPath);
    }
    throw new Error('No HEIC decoder available on server');
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

async function fitJpegToLimit(bytes: Buffer, maxBytes: number): Promise<Buffer> {
  for (const [edge, quality] of NORMALIZE_ATTEMPTS) {
    const encoded = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .autoOrient()
      .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (encoded.length <= maxBytes) return encoded;
  }
  throw new Error('Normalized photo exceeds maximum allowed size');
}

export async function convertHeicBytesToJpeg(bytes: Buffer, maxBytes: number): Promise<Buffer> {
  if (!isHeicMagicBytes(bytes)) {
    throw new Error('Input is not a valid HEIC/HEIF image');
  }
  const decoded = await decodeHeicToJpegBuffer(bytes);
  return fitJpegToLimit(decoded, maxBytes);
}

export async function normalizeUploadedPhoto(bytes: Buffer, maxBytes: number): Promise<PreparedPhoto> {
  const extension = photoExtensionFromMagicBytes(bytes);
  if (extension) {
    if (bytes.length <= maxBytes) return { extension, bytes };
    const compressed = await fitJpegToLimit(bytes, maxBytes);
    return { extension: 'jpg', bytes: compressed };
  }
  if (isHeicMagicBytes(bytes)) {
    const converted = await convertHeicBytesToJpeg(bytes, maxBytes);
    return { extension: 'jpg', bytes: converted };
  }
  throw new Error('Unsupported photo format');
}

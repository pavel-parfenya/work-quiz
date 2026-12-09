import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  BufferSource,
  Input,
  MP4,
  QTFF,
  WEBM,
  type AudioCodec,
  type InputFormat,
  type VideoCodec,
} from 'mediabunny';

const execFileAsync = promisify(execFile);

const FFMPEG_TIMEOUT_MS = 60_000;
const FFMPEG_MAX_BUFFER = 2 * 1024 * 1024;
const UNIVERSAL_MP4_AUDIO_CODECS = new Set<AudioCodec>(['aac', 'mp3', 'opus']);
const REMUXABLE_MOV_AUDIO_CODECS = new Set<AudioCodec>(['aac']);

export type SupportedVideoExtension = 'mp4' | 'webm' | 'mov';

export interface ParsedVideoMetadata {
  readonly extension: SupportedVideoExtension;
  readonly durationMs: number;
  readonly videoCodec: VideoCodec | null;
  readonly audioCodec: AudioCodec | null;
}

export interface PreparedVideo {
  readonly extension: SupportedVideoExtension;
  readonly durationMs: number;
  readonly bytes: Buffer;
}

function extensionForFormat(format: InputFormat): SupportedVideoExtension | null {
  if (format === MP4) return 'mp4';
  if (format === WEBM) return 'webm';
  if (format === QTFF) return 'mov';
  return null;
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export async function inspectVideoBytes(bytes: Buffer): Promise<ParsedVideoMetadata> {
  const input = new Input({ formats: [MP4, WEBM, QTFF], source: new BufferSource(bytes) });
  try {
    const format = await input.getFormat();
    const extension = extensionForFormat(format);
    if (!extension) {
      throw new Error('Unsupported video container');
    }
    const video = await input.getPrimaryVideoTrack();
    if (!video || !(await video.getCodecParameterString())) {
      throw new Error('Missing video track');
    }
    const durationMs = Math.ceil(1000 * (await input.computeDuration()));
    if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
      throw new Error('Invalid video duration');
    }
    const audio = await input.getPrimaryAudioTrack();
    return {
      extension,
      durationMs,
      videoCodec: video.codec,
      audioCodec: audio?.codec ?? null,
    };
  } finally {
    input.dispose();
  }
}

export function isUniversallyPlayable(meta: ParsedVideoMetadata): boolean {
  if (meta.extension === 'webm') return true;
  if (meta.extension !== 'mp4') return false;
  if (meta.videoCodec !== 'avc') return false;
  return meta.audioCodec === null || UNIVERSAL_MP4_AUDIO_CODECS.has(meta.audioCodec);
}

function canRemuxMovToMp4(meta: ParsedVideoMetadata): boolean {
  if (meta.extension !== 'mov') return false;
  if (meta.videoCodec !== 'avc') return false;
  return meta.audioCodec === null || REMUXABLE_MOV_AUDIO_CODECS.has(meta.audioCodec);
}

async function runFfmpeg(args: string[]): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', args, {
      timeout: FFMPEG_TIMEOUT_MS,
      maxBuffer: FFMPEG_MAX_BUFFER,
    });
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
}

async function convertToMp4WithFfmpeg(
  bytes: Buffer,
  preferRemux: boolean,
): Promise<Buffer | null> {
  const workDir = await mkdtemp(join(tmpdir(), 'work-quiz-video-'));
  const inputPath = join(workDir, 'input.video');
  const outputPath = join(workDir, 'output.mp4');

  try {
    await writeFile(inputPath, bytes);

    if (preferRemux) {
      try {
        const remuxed = await runFfmpeg([
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-i',
          inputPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-sn',
          '-dn',
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          outputPath,
        ]);
        if (!remuxed) return null;
        return await readFile(outputPath);
      } catch {
        // Fall back to full H.264/AAC transcode if container copy fails.
      }
    }

    const transcoded = await runFfmpeg([
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-sn',
      '-dn',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-vf',
      'scale=w=1920:h=1920:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      '-threads',
      '2',
      outputPath,
    ]);
    if (!transcoded) return null;
    return await readFile(outputPath);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

export async function normalizeUploadedVideo(bytes: Buffer): Promise<PreparedVideo> {
  let inspected: ParsedVideoMetadata | null = null;
  try {
    inspected = await inspectVideoBytes(bytes);
  } catch {
    inspected = null;
  }

  if (inspected && isUniversallyPlayable(inspected)) {
    return {
      extension: inspected.extension,
      durationMs: inspected.durationMs,
      bytes,
    };
  }

  try {
    const converted = await convertToMp4WithFfmpeg(bytes, inspected ? canRemuxMovToMp4(inspected) : false);
    if (converted) {
      const normalized = await inspectVideoBytes(converted);
      return {
        extension: normalized.extension,
        durationMs: normalized.durationMs,
        bytes: converted,
      };
    }
  } catch {
    // If ffmpeg fails on an already-parsed video (e.g. valid MOV/HEVC), fall through to inspected metadata below.
  }

  if (inspected) {
    return {
      extension: inspected.extension,
      durationMs: inspected.durationMs,
      bytes,
    };
  }

  throw new Error('Unable to read uploaded video');
}

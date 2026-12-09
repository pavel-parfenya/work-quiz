export type VideoPauseParseResult =
  | { readonly ok: true; readonly ms: number | undefined }
  | { readonly ok: false; readonly error: string };

const MM_SS_PATTERN = /^(\d{1,3}):([0-5]\d)$/;
const HH_MM_SS_PATTERN = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/;
const SECONDS_PATTERN = /^(\d{1,5})$/;

export function formatVideoTimestamp(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parseVideoTimestampMs(raw: string): VideoPauseParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, ms: undefined };

  let totalSeconds: number | null = null;
  const hms = HH_MM_SS_PATTERN.exec(trimmed);
  if (hms) {
    totalSeconds = Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  }
  if (totalSeconds === null) {
    const msMatch = MM_SS_PATTERN.exec(trimmed);
    if (msMatch) {
      totalSeconds = Number(msMatch[1]) * 60 + Number(msMatch[2]);
    }
  }
  if (totalSeconds === null) {
    const secMatch = SECONDS_PATTERN.exec(trimmed);
    if (secMatch) {
      totalSeconds = Number(secMatch[1]);
    }
  }

  if (totalSeconds === null || !Number.isSafeInteger(totalSeconds)) {
    return { ok: false, error: 'Укажи время в формате ММ:СС, например 00:15.' };
  }
  if (totalSeconds <= 0) {
    return { ok: false, error: 'Укажи время больше 00:00.' };
  }
  return { ok: true, ms: totalSeconds * 1000 };
}

export function validateVideoPauseInput(
  raw: string,
  videoDurationMs?: number,
): VideoPauseParseResult {
  const parsed = parseVideoTimestampMs(raw);
  if (!parsed.ok || parsed.ms === undefined) return parsed;
  if (videoDurationMs != null && videoDurationMs > 0 && parsed.ms >= videoDurationMs) {
    return {
      ok: false,
      error: `Время паузы должно быть меньше длительности видео (${formatVideoTimestamp(videoDurationMs)}).`,
    };
  }
  return parsed;
}

export function effectiveVideoPauseAtMs(
  videoDurationMs?: number,
  videoPauseAtMs?: number,
): number | undefined {
  if (videoPauseAtMs == null || !Number.isFinite(videoPauseAtMs) || videoPauseAtMs <= 0) {
    return undefined;
  }
  if (videoDurationMs != null && videoDurationMs > 0 && videoPauseAtMs >= videoDurationMs) {
    return undefined;
  }
  return videoPauseAtMs;
}

export function videoQuestionDurationMs(
  videoDurationMs?: number,
  videoPauseAtMs?: number,
): number {
  const duration = videoDurationMs && videoDurationMs > 0 ? videoDurationMs : 0;
  const pauseAt = effectiveVideoPauseAtMs(duration || undefined, videoPauseAtMs);
  if (pauseAt !== undefined) return pauseAt;
  return duration;
}

export function videoAnswerDurationMs(
  videoDurationMs?: number,
  videoPauseAtMs?: number,
): number {
  const duration = videoDurationMs && videoDurationMs > 0 ? videoDurationMs : 0;
  const pauseAt = effectiveVideoPauseAtMs(duration || undefined, videoPauseAtMs);
  if (pauseAt === undefined || duration <= pauseAt) return 0;
  return duration - pauseAt;
}

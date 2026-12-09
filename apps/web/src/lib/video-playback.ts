import { effectiveVideoPauseAtMs } from '@work-quiz/shared';

export interface VideoPlaybackParams {
  readonly revealed: boolean;
  readonly nowMs: number;
  readonly openedAtMs: number;
  readonly revealedAtMs: number;
  readonly videoDurationMs?: number;
  readonly videoPauseAtMs?: number;
  readonly mediaDurationSec?: number;
}

export interface VideoPlaybackPlan {
  readonly pauseAtSec: number | null;
  readonly targetSec: number | null;
  readonly complete: boolean;
  readonly shouldPlay: boolean;
}

function resolveDurationSec(mediaDurationSec?: number, videoDurationMs?: number): number | null {
  if (mediaDurationSec !== undefined && Number.isFinite(mediaDurationSec) && mediaDurationSec > 0) {
    return mediaDurationSec;
  }
  if (videoDurationMs !== undefined && Number.isFinite(videoDurationMs) && videoDurationMs > 0) {
    return videoDurationMs / 1000;
  }
  return null;
}

export function computeVideoPlaybackPlan(params: VideoPlaybackParams): VideoPlaybackPlan {
  const {
    revealed,
    nowMs,
    openedAtMs,
    revealedAtMs,
    videoDurationMs,
    videoPauseAtMs,
    mediaDurationSec,
  } = params;

  const knownDurationSec = resolveDurationSec(mediaDurationSec, videoDurationMs);
  const pauseAtMs = effectiveVideoPauseAtMs(videoDurationMs, videoPauseAtMs);
  const rawPauseAtSec = pauseAtMs !== undefined ? pauseAtMs / 1000 : null;
  const pauseAtSec =
    rawPauseAtSec !== null && knownDurationSec !== null && rawPauseAtSec >= knownDurationSec
      ? null
      : rawPauseAtSec;

  if (!revealed) {
    const elapsedSec = Math.max(0, nowMs - openedAtMs) / 1000;
    const limitSec = pauseAtSec ?? knownDurationSec ?? Infinity;
    const complete = elapsedSec >= limitSec;
    return {
      pauseAtSec,
      targetSec: Math.min(limitSec, elapsedSec),
      complete,
      shouldPlay: !complete,
    };
  }

  if (pauseAtSec === null) {
    return {
      pauseAtSec: null,
      targetSec: null,
      complete: true,
      shouldPlay: false,
    };
  }

  const revealElapsedSec = Math.max(0, nowMs - revealedAtMs) / 1000;
  const endSec = knownDurationSec ?? Infinity;
  const positionSec = pauseAtSec + revealElapsedSec;
  const complete = positionSec >= endSec;
  return {
    pauseAtSec,
    targetSec: Math.min(endSec, positionSec),
    complete,
    shouldPlay: !complete,
  };
}

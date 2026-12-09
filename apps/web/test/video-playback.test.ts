import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeVideoPlaybackPlan } from '../src/lib/video-playback';

test('default video plays to completion in question phase and stays paused on reveal', () => {
  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: false,
      nowMs: 1_005_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_000_000,
      videoDurationMs: 25_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: null, targetSec: 5, complete: false, shouldPlay: true },
  );

  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: false,
      nowMs: 1_030_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_000_000,
      videoDurationMs: 25_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: null, targetSec: 25, complete: true, shouldPlay: false },
  );

  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: true,
      nowMs: 1_031_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_030_000,
      videoDurationMs: 25_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: null, targetSec: null, complete: true, shouldPlay: false },
  );
});

test('split video stops at pause timestamp during question phase and continues during reveal', () => {
  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: false,
      nowMs: 1_006_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_000_000,
      videoDurationMs: 25_000,
      videoPauseAtMs: 15_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: 15, targetSec: 6, complete: false, shouldPlay: true },
  );

  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: false,
      nowMs: 1_020_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_000_000,
      videoDurationMs: 25_000,
      videoPauseAtMs: 15_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: 15, targetSec: 15, complete: true, shouldPlay: false },
  );

  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: true,
      nowMs: 1_020_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_020_000,
      videoDurationMs: 25_000,
      videoPauseAtMs: 15_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: 15, targetSec: 15, complete: false, shouldPlay: true },
  );

  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: true,
      nowMs: 1_024_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_020_000,
      videoDurationMs: 25_000,
      videoPauseAtMs: 15_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: 15, targetSec: 19, complete: false, shouldPlay: true },
  );

  assert.deepEqual(
    computeVideoPlaybackPlan({
      revealed: true,
      nowMs: 1_031_000,
      openedAtMs: 1_000_000,
      revealedAtMs: 1_020_000,
      videoDurationMs: 25_000,
      videoPauseAtMs: 15_000,
      mediaDurationSec: 25,
    }),
    { pauseAtSec: 15, targetSec: 25, complete: true, shouldPlay: false },
  );
});

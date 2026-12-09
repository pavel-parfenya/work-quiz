import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  effectiveVideoPauseAtMs,
  formatVideoTimestamp,
  parseVideoTimestampMs,
  validateVideoPauseInput,
  videoAnswerDurationMs,
  videoQuestionDurationMs,
} from '../src/video-time';

test('parses and formats video timestamps in MM:SS, H:MM:SS and seconds', () => {
  assert.deepEqual(parseVideoTimestampMs(''), { ok: true, ms: undefined });
  assert.deepEqual(parseVideoTimestampMs('   '), { ok: true, ms: undefined });
  assert.deepEqual(parseVideoTimestampMs('00:15'), { ok: true, ms: 15_000 });
  assert.deepEqual(parseVideoTimestampMs('0:15'), { ok: true, ms: 15_000 });
  assert.deepEqual(parseVideoTimestampMs('1:05'), { ok: true, ms: 65_000 });
  assert.deepEqual(parseVideoTimestampMs('1:02:03'), { ok: true, ms: 3_723_000 });
  assert.deepEqual(parseVideoTimestampMs('15'), { ok: true, ms: 15_000 });

  assert.equal(formatVideoTimestamp(0), '00:00');
  assert.equal(formatVideoTimestamp(15_000), '00:15');
  assert.equal(formatVideoTimestamp(65_900), '01:05');
  assert.equal(formatVideoTimestamp(3_723_000), '1:02:03');
});

test('rejects invalid, zero, and out-of-range video pause timestamps', () => {
  assert.equal(parseVideoTimestampMs('00:00').ok, false);
  assert.equal(parseVideoTimestampMs('0').ok, false);
  assert.equal(parseVideoTimestampMs('00:60').ok, false);
  assert.equal(parseVideoTimestampMs('0:5').ok, false);
  assert.equal(parseVideoTimestampMs('-5').ok, false);
  assert.equal(parseVideoTimestampMs('abc').ok, false);

  assert.deepEqual(validateVideoPauseInput('00:15', 25_000), { ok: true, ms: 15_000 });
  assert.equal(validateVideoPauseInput('00:25', 25_000).ok, false);
  assert.equal(validateVideoPauseInput('00:30', 25_000).ok, false);
  assert.deepEqual(validateVideoPauseInput('', 25_000), { ok: true, ms: undefined });
});

test('splits video phase durations only when pause timestamp is inside the video', () => {
  assert.equal(effectiveVideoPauseAtMs(25_000, undefined), undefined);
  assert.equal(effectiveVideoPauseAtMs(25_000, 15_000), 15_000);
  assert.equal(effectiveVideoPauseAtMs(25_000, 25_000), undefined);
  assert.equal(effectiveVideoPauseAtMs(25_000, 30_000), undefined);
  assert.equal(effectiveVideoPauseAtMs(undefined, 15_000), 15_000);

  assert.equal(videoQuestionDurationMs(25_000, undefined), 25_000);
  assert.equal(videoAnswerDurationMs(25_000, undefined), 0);

  assert.equal(videoQuestionDurationMs(25_000, 15_000), 15_000);
  assert.equal(videoAnswerDurationMs(25_000, 15_000), 10_000);

  assert.equal(videoQuestionDurationMs(25_000, 25_000), 25_000);
  assert.equal(videoAnswerDurationMs(25_000, 25_000), 0);
});

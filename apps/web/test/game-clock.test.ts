import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameStateView } from '@work-quiz/shared';
import { gameTime, sampleGameClock, type GameSnapshot } from '../src/lib/game-clock';

test('the game clock accounts for network latency without counting server processing as travel', () => {
  const state: GameStateView = {
    sessionId: 'game',
    revision: 1,
    phase: 'question',
    players: [],
    player: null,
    pausedAt: null,
    serverReceivedAt: 12_250,
    serverTime: 12_450,
    deadline: 12_700,
  };
  const sample = sampleGameClock(state, 1_000, 1_700);
  const snapshot: GameSnapshot = { state, receivedAt: 1_700, clockOffset: sample.offset };

  assert.equal(sample.latency, 500);
  assert.equal(gameTime(snapshot, 1_700), state.deadline);
  assert.equal(gameTime(snapshot, 1_750), (state.deadline ?? 0) + 50);
  assert.equal(
    gameTime({ ...snapshot, state: { ...state, pausedAt: 12_600 } }, 2_500),
    12_600,
  );
});

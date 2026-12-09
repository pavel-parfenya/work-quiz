import assert from 'node:assert/strict';
import test from 'node:test';
import { phaseCue } from '../src/quiz-sound.js';

test('screen cues play only when the game enters a new question, reveal, or final', () => {
  const lobby = { sessionId: 'game', phase: 'lobby' };
  const question = { ...lobby, phase: 'question', round: { id: 'one' } };
  const reveal = { ...question, phase: 'reveal' };
  const finished = { ...lobby, phase: 'finished' };

  assert.equal(phaseCue(null, question), undefined);
  assert.equal(phaseCue(null, finished), undefined);
  assert.equal(phaseCue(lobby, question), 'question');
  assert.equal(phaseCue(question, { ...question, serverTime: 450 }), undefined);
  assert.equal(phaseCue(question, { ...question, round: { id: 'two' } }), 'question');
  assert.equal(phaseCue(question, reveal), 'reveal');
  assert.equal(phaseCue(reveal, { ...lobby, phase: 'leaderboard' }), undefined);
  assert.equal(phaseCue(reveal, finished), 'finished');
  assert.equal(phaseCue(finished, { ...finished, serverTime: 900 }), undefined);
  assert.equal(phaseCue(finished, { ...lobby, sessionId: 'new game' }), undefined);
});

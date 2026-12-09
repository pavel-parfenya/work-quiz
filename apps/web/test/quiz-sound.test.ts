import assert from 'node:assert/strict';
import test from 'node:test';
import { phaseCue } from '../src/lib/quiz-audio';

test('screen cues play only when the game enters a new question, reveal, or final', () => {
  const lobby = { sessionId: 'game', phase: 'lobby' as const };
  const question = { sessionId: 'game', phase: 'question' as const, round: { id: 'one' } };
  const reveal = { sessionId: 'game', phase: 'reveal' as const, round: { id: 'one' } };
  const finished = { sessionId: 'game', phase: 'finished' as const };

  assert.equal(phaseCue(null, question), undefined);
  assert.equal(phaseCue(null, finished), undefined);
  assert.equal(phaseCue(lobby, question), 'question');
  assert.equal(phaseCue(question, { ...question }), undefined);
  assert.equal(phaseCue(question, { ...question, round: { id: 'two' } }), 'question');
  assert.equal(phaseCue(question, reveal), 'reveal');
  assert.equal(phaseCue(reveal, { sessionId: 'game', phase: 'leaderboard' }), undefined);
  assert.equal(phaseCue(reveal, finished), 'finished');
  assert.equal(phaseCue(finished, { ...finished }), undefined);
  assert.equal(phaseCue(finished, { ...lobby, sessionId: 'new game' }), undefined);
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createQuizServer } from '../server.js';

async function openServer(t) {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'work-quiz-events-'));
  const server = createQuizServer({ dataDirectory }).listen(0, '127.0.0.1');
  const connection = new AbortController();
  t.after(async () => {
    connection.abort();
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(dataDirectory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  return {
    origin: `http://127.0.0.1:${server.address().port}/api/game`,
    gameFile: join(dataDirectory, 'game.json'),
    signal: AbortSignal.any([connection.signal, AbortSignal.timeout(6_000)]),
  };
}

async function streamChanges(origin, signal) {
  const response = await fetch(`${origin}/events`, { signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return async () => {
    while (!buffer.includes('\n\n')) {
      const { done, value } = await reader.read();
      assert.equal(done, false);
      buffer += decoder.decode(value, { stream: true });
    }
    const end = buffer.indexOf('\n\n');
    const event = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    assert.match(event, /^event: change\ndata: /);
    return JSON.parse(event.split('\ndata: ')[1]);
  };
}

test('pushes the shared deadline transition to both clients without polling', async t => {
  const { origin, gameFile, signal } = await openServer(t);
  const deadline = Date.now() + 1_500;
  await writeFile(gameFile, JSON.stringify({
    sessionId: 'live-game', phase: 'question', openedAt: deadline - 30_000, questionIndex: 0, deadline,
    players: [], answers: {}, questions: [{ id: 'one', answers: [] }],
  }));

  const clients = await Promise.all([streamChanges(origin, signal), streamChanges(origin, signal)]);
  for (const change of await Promise.all(clients.map(read => read()))) {
    assert.deepEqual(change, { revision: 0, urgent: true });
  }
  for (const change of await Promise.all(clients.map(read => read()))) {
    assert.deepEqual(change, { revision: 1, urgent: true });
  }

  const saved = JSON.parse(await readFile(gameFile, 'utf8'));
  assert.equal(saved.phase, 'reveal');
  assert.equal(saved.revision, 1);
  const state = await fetch(origin, { signal }).then(response => response.json());
  assert.equal(state.phase, 'reveal');
  assert.equal(state.revision, 1);
  assert.ok(state.serverReceivedAt >= deadline && state.serverTime >= state.serverReceivedAt);
});

test('coalesces lobby updates and sends only the newest revision', async t => {
  const { origin, signal } = await openServer(t);
  const read = await streamChanges(origin, signal);
  assert.deepEqual(await read(), { revision: 0, urgent: true });

  const joins = await Promise.all(['Маша', 'Саша'].map(async name => {
    const response = await fetch(`${origin}/join`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }), signal,
    });
    assert.equal(response.status, 200);
    return response.json();
  }));
  assert.deepEqual(joins.map(state => state.revision).sort(), [1, 2]);
  assert.deepEqual(await read(), { revision: 2, urgent: false });
});

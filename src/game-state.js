import { useEffect, useRef, useState } from 'react';
import { photoVoteTimeMs, questionTimeMs, revealTimeMs } from '../public/formats.js';

export async function gameRequest(path = '', data, signal) {
  const formData = data instanceof FormData;
  const options = data === undefined ? { signal } : {
    method: 'POST',
    headers: formData ? undefined : { 'Content-Type': 'application/json' },
    body: formData ? data : JSON.stringify(data),
    signal,
  };
  const response = await fetch('/api/game' + path, options);
  if (response.status === 423) location.replace('/');
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error);
  return payload;
}

export const gameNow = () => performance.timeOrigin + performance.now();

export function sampleGameClock({ serverReceivedAt, serverTime }, sentAt, receivedAt) {
  const processing = Math.max(0, serverTime - (serverReceivedAt ?? serverTime));
  const latency = Math.max(0, receivedAt - sentAt - processing);
  return { offset: serverTime + latency / 2 - receivedAt, latency, receivedAt };
}

export function gameTime({ state, receivedAt, clockOffset = state.serverTime - receivedAt }, now = gameNow()) {
  return state.pausedAt ?? now + clockOffset;
}

export function useSeconds(snapshot) {
  const [, tick] = useState(0);
  const { deadline, pausedAt } = snapshot.state;
  useEffect(() => {
    if (pausedAt != null) return;
    let timer;
    function schedule() {
      const remaining = deadline - gameTime(snapshot);
      if (remaining > 0) timer = setTimeout(() => {
        tick(previous => previous + 1);
        schedule();
      }, remaining % 1000 || 1000);
    }
    schedule();
    return () => clearTimeout(timer);
  }, [deadline, pausedAt, snapshot]);
  return Math.max(0, Math.ceil((deadline - gameTime(snapshot)) / 1000));
}

const phaseActions = new Set(['/answer', '/photo-vote', '/player-vote', '/final-bet']);

export function useGame(enabled) {
  const [snapshot, setSnapshot] = useState(null);
  const [connection, setConnection] = useState('Подключаемся к игре…');
  const [pending, setPending] = useState(false);
  const action = useRef(null);
  const latest = useRef(null);
  const clock = useRef(null);
  const cookieChangedAt = useRef(-Infinity);
  const refreshAfterCookie = useRef(null);

  function receive(next, receivedAt = gameNow()) {
    if ((latest.current?.state.revision ?? -1) <= (next.revision ?? 0)) {
      const request = action.current;
      if (request?.phase && (request.phase !== next.phase || request.sessionId !== next.sessionId ||
          request.roundId !== next.round?.id)) {
        request.outdated = true;
        request.controller.abort();
      }
      latest.current = { state: next, receivedAt, clockOffset: clock.current?.offset };
      setSnapshot(latest.current);
    }
    setConnection('');
  }

  useEffect(() => {
    if (!enabled) return;
    let reading;
    let timer;
    let active = true;
    let connected = false;
    let wantedRevision = -1;
    const source = typeof EventSource === 'function' ? new EventSource('/api/game/events') : null;

    async function refresh(revision = -1) {
      wantedRevision = Math.max(wantedRevision, revision);
      if (!active || reading) return;
      clearTimeout(timer);
      reading = new AbortController();
      const controller = reading;
      const timeout = setTimeout(() => controller.abort(), 5_000);
      const sentAt = gameNow();
      let success = false;
      try {
        const next = await gameRequest('', undefined, controller.signal);
        if (active && sentAt >= cookieChangedAt.current) {
          const sample = sampleGameClock(next, sentAt, gameNow());
          if (!clock.current || sample.latency <= clock.current.latency ||
              sample.receivedAt - clock.current.receivedAt > 30_000) clock.current = sample;
          receive(next, sample.receivedAt);
          success = true;
        }
      } catch {
        if (active && sentAt >= cookieChangedAt.current) {
          setConnection('Связь с игрой прервалась. Подключаемся снова…');
        }
      } finally {
        clearTimeout(timeout);
        reading = null;
        if (active) {
          const current = latest.current;
          const behind = (current?.state.revision ?? -1) < wantedRevision;
          const delay = sentAt < cookieChangedAt.current || (success && behind) ? 0
            : success && connected ? 15_000 : 800;
          const deadline = current?.state.deadline;
          const boundary = success && deadline != null && current.state.pausedAt == null
            ? Math.max(100, deadline - gameTime(current) + 150) : Infinity;
          timer = setTimeout(refresh, Math.min(delay, boundary));
        }
      }
    }
    refreshAfterCookie.current = () => {
      if (reading) reading.abort();
      else refresh();
    };

    if (source) {
      source.onerror = () => {
        connected = false;
        refresh();
      };
      source.addEventListener('change', event => {
        const { revision, active } = JSON.parse(event.data);
        if (active === false) {
          source.close();
          location.replace('/');
          return;
        }
        const reconnected = !connected;
        connected = true;
        if (reconnected || revision > (latest.current?.state.revision ?? -1)) refresh(revision);
      });
    }
    function onVisibilityChange() {
      if (!document.hidden) refresh();
    }
    refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      refreshAfterCookie.current = null;
      clearTimeout(timer);
      reading?.abort();
      action.current?.controller.abort();
      source?.close();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);

  async function submit(path, data) {
    if (action.current) return false;
    const state = latest.current?.state;
    const controller = new AbortController();
    const request = {
      controller,
      phase: phaseActions.has(path) ? state?.phase : undefined,
      sessionId: state?.sessionId,
      roundId: state?.round?.id,
      outdated: false,
    };
    action.current = request;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    setPending(true);
    try {
      const next = await gameRequest(path, data, controller.signal);
      const changesCookie = path === '/join' || path === '/start' || path === '/pause';
      if (changesCookie) cookieChangedAt.current = gameNow();
      receive(next);
      if (changesCookie) refreshAfterCookie.current?.();
      return true;
    } catch (reason) {
      if (request.outdated) return false;
      if (controller.signal.aborted) throw new Error('Время ожидания ответа истекло. Попробуй ещё раз.');
      throw new Error(reason instanceof TypeError ? 'Проверь связь и попробуй ещё раз.' : reason.message);
    } finally {
      clearTimeout(timeout);
      action.current = null;
      setPending(false);
    }
  }

  return { snapshot, connection, pending, submit };
}

export function usePreview(enabled) {
  const [snapshot, setSnapshot] = useState(null);
  const photoUrl = useRef(null);
  const standalone = enabled && window.parent === window;

  function close() {
    if (standalone) location.assign('/');
    else window.parent.postMessage({ type: 'quiz-preview-close' }, location.origin);
  }

  useEffect(() => {
    if (!enabled) return;
    function receive(event) {
      if (event.origin !== location.origin || event.source !== window.parent) return;
      const { type, draft } = event.data ?? {};
      if (type !== 'quiz-preview-show' || !Array.isArray(draft?.answers)) return;
      const now = gameNow();
      setSnapshot(previous => previous ?? {
        receivedAt: now,
        state: {
          sessionId: 'preview', phase: 'question', player: { name: 'Игрок', score: 0 },
          serverTime: now, deadline: now + questionTimeMs + draft.videoDurationMs,
          round: { ...draft, id: 'preview', index: 1, total: 1, openedAt: now, selected: null },
        },
      });
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }
    window.addEventListener('message', receive);
    window.addEventListener('keydown', onKeyDown);
    if (!standalone) window.parent.postMessage({ type: 'quiz-preview-ready' }, location.origin);
    return () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('keydown', onKeyDown);
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
      photoUrl.current = null;
    };
  }, [enabled, standalone]);

  function reveal(response) {
    const now = gameNow();
    const photo = response instanceof File;
    if (photo) photoUrl.current ??= URL.createObjectURL(response);
    const photoVote = photo ? { selected: null, photoCount: 1, votedCount: 0, photos: [{ index: 0, url: photoUrl.current }] } : null;
    setSnapshot(previous => previous.state.phase !== 'question' ? previous : {
      receivedAt: now,
      state: {
        ...previous.state, phase: photo ? 'photo-vote' : 'reveal', serverTime: now,
        deadline: now + (photo ? photoVoteTimeMs : revealTimeMs),
        round: { ...previous.state.round, ...(previous.state.round.answerMode ? { response: photo || response } : { selected: response }), photoVote },
      },
    });
  }

  function finishPhotoVote(selected) {
    const now = gameNow();
    setSnapshot(previous => {
      const { state } = previous;
      if (state.phase !== 'photo-vote') return previous;
      const { round } = state;
      const { photoVote } = round;
      const voted = selected !== null;
      return {
        receivedAt: now,
        state: {
          ...state, phase: 'reveal', serverTime: now, deadline: now + revealTimeMs,
          round: { ...round, photoVote: {
            ...photoVote, selected, votedCount: voted ? 1 : 0, winners: voted ? [0] : [],
            photos: [{ ...photoVote.photos[0], votes: voted ? 1 : 0 }],
          } },
        },
      };
    });
  }

  const connection = standalone ? 'Открой предпросмотр из формы вопроса.' : snapshot ? '' : 'Открываем предпросмотр…';
  return { snapshot, connection, close, reveal, finishPhotoVote };
}

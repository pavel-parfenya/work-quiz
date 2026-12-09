'use client';

import type { GamePhase, GameStateView } from '@work-quiz/shared';
import { useEffect, useRef, useState } from 'react';
import { gameRequest } from '@/lib/api-client';
import { gameNow, gameTime, sampleGameClock, type GameClockSample, type GameSnapshot } from '@/lib/game-clock';

const PHASE_ACTIONS = new Set(['/answer', '/photo-vote', '/player-vote', '/final-bet']);

interface PendingAction {
  readonly controller: AbortController;
  readonly phase: GamePhase | undefined;
  readonly sessionId: string | undefined;
  readonly roundId: string | undefined;
  outdated: boolean;
}

interface ParsedChangeEvent {
  readonly revision: number;
  readonly active?: boolean;
}

function parseChangeEvent(raw: string): ParsedChangeEvent | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    if (!('revision' in parsed) || typeof parsed.revision !== 'number') return null;
    const active = 'active' in parsed && typeof parsed.active === 'boolean' ? parsed.active : undefined;
    return { revision: parsed.revision, active };
  } catch {
    return null;
  }
}

export interface UseGameResult {
  readonly snapshot: GameSnapshot | null;
  readonly connection: string;
  readonly pending: boolean;
  readonly submit: (path: string, data?: unknown) => Promise<boolean>;
}

export function useGame(enabled: boolean): UseGameResult {
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [connection, setConnection] = useState('Подключаемся к игре…');
  const [pending, setPending] = useState(false);
  const action = useRef<PendingAction | null>(null);
  const latest = useRef<GameSnapshot | null>(null);
  const clock = useRef<GameClockSample | null>(null);
  const cookieChangedAt = useRef(-Infinity);
  const refreshAfterCookie = useRef<(() => void) | null>(null);

  function receive(next: GameStateView, receivedAt = gameNow()): void {
    if ((latest.current?.state.revision ?? -1) <= (next.revision ?? 0)) {
      const request = action.current;
      if (
        request?.phase &&
        (request.phase !== next.phase ||
          request.sessionId !== next.sessionId ||
          request.roundId !== next.round?.id)
      ) {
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
    let reading: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    let connected = false;
    let wantedRevision = -1;
    const source = typeof EventSource === 'function' ? new EventSource('/api/game/events') : null;

    async function refresh(revision = -1): Promise<void> {
      wantedRevision = Math.max(wantedRevision, revision);
      if (!active || reading) return;
      if (timer !== undefined) clearTimeout(timer);
      reading = new AbortController();
      const controller = reading;
      const timeout = setTimeout(() => controller.abort(), 5_000);
      const sentAt = gameNow();
      let success = false;
      try {
        const next = await gameRequest<GameStateView>('', undefined, controller.signal);
        if (active && sentAt >= cookieChangedAt.current) {
          const sample = sampleGameClock(next, sentAt, gameNow());
          if (
            !clock.current ||
            sample.latency <= clock.current.latency ||
            sample.receivedAt - clock.current.receivedAt > 30_000
          ) {
            clock.current = sample;
          }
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
          const delay =
            sentAt < cookieChangedAt.current || (success && behind)
              ? 0
              : success && connected
                ? 15_000
                : 800;
          const deadline = current?.state.deadline;
          const boundary =
            success && current && deadline != null && current.state.pausedAt == null
              ? Math.max(100, deadline - gameTime(current) + 150)
              : Infinity;
          timer = setTimeout(() => {
            void refresh();
          }, Math.min(delay, boundary));
        }
      }
    }

    refreshAfterCookie.current = () => {
      if (reading) {
        reading.abort();
        return;
      }
      void refresh();
    };

    if (source) {
      source.onerror = () => {
        connected = false;
        void refresh();
      };
      source.addEventListener('change', event => {
        if (!(event instanceof MessageEvent) || typeof event.data !== 'string') return;
        const parsed = parseChangeEvent(event.data);
        if (!parsed) return;
        if (parsed.active === false) {
          source.close();
          window.location.replace('/');
          return;
        }
        const reconnected = !connected;
        connected = true;
        if (reconnected || parsed.revision > (latest.current?.state.revision ?? -1)) {
          void refresh(parsed.revision);
        }
      });
    }

    function onVisibilityChange(): void {
      if (!document.hidden) void refresh();
    }

    void refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      refreshAfterCookie.current = null;
      if (timer !== undefined) clearTimeout(timer);
      reading?.abort();
      action.current?.controller.abort();
      source?.close();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);

  async function submit(path: string, data?: unknown): Promise<boolean> {
    if (action.current) return false;
    const state = latest.current?.state;
    const controller = new AbortController();
    const request: PendingAction = {
      controller,
      phase: PHASE_ACTIONS.has(path) ? state?.phase : undefined,
      sessionId: state?.sessionId ?? undefined,
      roundId: state?.round?.id,
      outdated: false,
    };
    action.current = request;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    setPending(true);
    try {
      const next = await gameRequest<GameStateView>(path, data, controller.signal);
      const changesCookie = path === '/join' || path === '/start' || path === '/pause';
      if (changesCookie) cookieChangedAt.current = gameNow();
      receive(next);
      if (changesCookie) refreshAfterCookie.current?.();
      return true;
    } catch (reason) {
      if (request.outdated) return false;
      if (controller.signal.aborted) {
        throw new Error('Время ожидания ответа истекло. Попробуй ещё раз.');
      }
      if (reason instanceof TypeError) {
        throw new Error('Проверь связь и попробуй ещё раз.');
      }
      throw new Error(reason instanceof Error ? reason.message : 'Не удалось выполнить запрос.');
    } finally {
      clearTimeout(timeout);
      action.current = null;
      setPending(false);
    }
  }

  return { snapshot, connection, pending, submit };
}

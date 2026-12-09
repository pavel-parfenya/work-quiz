import type { GameStateView } from '@work-quiz/shared';

export interface GameClockSample {
  readonly offset: number;
  readonly latency: number;
  readonly receivedAt: number;
}

export interface GameSnapshot {
  readonly state: GameStateView;
  readonly receivedAt: number;
  readonly clockOffset?: number;
}

export function gameNow(): number {
  return performance.timeOrigin + performance.now();
}

export function sampleGameClock(
  { serverReceivedAt, serverTime }: Pick<GameStateView, 'serverReceivedAt' | 'serverTime'>,
  sentAt: number,
  receivedAt: number,
): GameClockSample {
  const processing = Math.max(0, serverTime - (serverReceivedAt ?? serverTime));
  const latency = Math.max(0, receivedAt - sentAt - processing);
  return { offset: serverTime + latency / 2 - receivedAt, latency, receivedAt };
}

export function gameTime(
  { state, receivedAt, clockOffset = state.serverTime - receivedAt }: GameSnapshot,
  now = gameNow(),
): number {
  return state.pausedAt ?? now + clockOffset;
}

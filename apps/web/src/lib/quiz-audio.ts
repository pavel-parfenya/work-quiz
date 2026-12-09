import type { GameStateView } from '@work-quiz/shared';

export type SoundCueName = 'spin' | 'stop' | 'question' | 'tick' | 'lastTick' | 'reveal' | 'finished';

interface SoundCueDefinition {
  readonly notes: readonly number[];
  readonly duration: number;
  readonly volume: number;
  readonly type?: OscillatorType;
  readonly spacing?: number;
}

const CUES: Record<SoundCueName, SoundCueDefinition> = {
  spin: { notes: [610], duration: 0.026, volume: 0.075, type: 'triangle' },
  stop: { notes: [293.66, 440], duration: 0.16, volume: 0.19, spacing: 0.04 },
  question: { notes: [523.25, 659.25, 783.99], duration: 0.15, volume: 0.16, spacing: 0.07 },
  tick: { notes: [880], duration: 0.115, volume: 0.21 },
  lastTick: { notes: [1174.66], duration: 0.23, volume: 0.22 },
  reveal: { notes: [659.25, 830.61, 1108.73], duration: 0.21, volume: 0.17, spacing: 0.08 },
  finished: { notes: [392, 523.25, 659.25, 783.99, 1046.5], duration: 0.33, volume: 0.16, spacing: 0.12 },
};

export interface QuizAudioController {
  resume: () => Promise<void>;
  close: () => Promise<void>;
  stopCues: () => void;
  play: (name: SoundCueName) => void;
}

type PhaseCueState = Pick<GameStateView, 'sessionId' | 'phase'> & {
  round?: { id: string };
};

export function phaseCue(
  previous: PhaseCueState | null | undefined,
  state: PhaseCueState | null | undefined,
): 'question' | 'reveal' | 'finished' | undefined {
  if (!previous || !state) return undefined;
  if (
    previous.sessionId === state.sessionId &&
    previous.phase === state.phase &&
    previous.round?.id === state.round?.id
  ) {
    return undefined;
  }
  if (state.phase === 'question' || state.phase === 'reveal' || state.phase === 'finished') {
    return state.phase;
  }
  return undefined;
}

export function createQuizAudio(): QuizAudioController {
  const context = new AudioContext();
  const activeCues = new Set<OscillatorNode>();

  function play(name: SoundCueName): void {
    if (context.state !== 'running') return;
    const { notes, duration, volume, type = 'sine', spacing = 0 } = CUES[name];
    const now = context.currentTime;
    notes.forEach((frequency, index) => {
      const start = now + index * spacing;
      const note = context.createOscillator();
      const gain = context.createGain();
      note.type = type;
      note.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      note.connect(gain).connect(context.destination);
      activeCues.add(note);
      note.onended = () => {
        activeCues.delete(note);
        note.disconnect();
        gain.disconnect();
      };
      note.start(start);
      note.stop(start + duration);
    });
  }

  return {
    resume: () => context.resume(),
    close: () => context.close(),
    stopCues() {
      for (const note of activeCues) note.stop();
    },
    play,
  };
}

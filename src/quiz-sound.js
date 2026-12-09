import { useCallback, useEffect, useRef, useState } from 'react';

const cues = {
  spin: { notes: [610], duration: .026, volume: .075, type: 'triangle' },
  stop: { notes: [293.66, 440], duration: .16, volume: .19, spacing: .04 },
  question: { notes: [523.25, 659.25, 783.99], duration: .15, volume: .16, spacing: .07 },
  tick: { notes: [880], duration: .115, volume: .21 },
  lastTick: { notes: [1174.66], duration: .23, volume: .22 },
  reveal: { notes: [659.25, 830.61, 1108.73], duration: .21, volume: .17, spacing: .08 },
  finished: { notes: [392, 523.25, 659.25, 783.99, 1046.5], duration: .33, volume: .16, spacing: .12 },
};

export function phaseCue(previous, state) {
  if (!previous || !state) return;
  if (previous.sessionId === state.sessionId && previous.phase === state.phase && previous.round?.id === state.round?.id) return;
  if (state.phase === 'question' || state.phase === 'reveal' || state.phase === 'finished') return state.phase;
}

function createAudio() {
  const context = new AudioContext();
  const activeCues = new Set();

  function play(name) {
    if (context.state !== 'running') return;
    const { notes, duration, volume, type = 'sine', spacing = 0 } = cues[name];
    const now = context.currentTime;
    notes.forEach((frequency, index) => {
      const start = now + index * spacing;
      const note = context.createOscillator();
      const gain = context.createGain();
      note.type = type;
      note.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + .008);
      gain.gain.exponentialRampToValueAtTime(.001, start + duration);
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

export function useScreenAudio(state) {
  const paused = state?.pausedAt != null;
  const audio = useRef(null);
  const previous = useRef(null);
  const [enabled, setEnabled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const playSound = useCallback(name => audio.current?.play(name), []);

  useEffect(() => {
    const cue = phaseCue(previous.current, state);
    previous.current = state;
    if (enabled && !paused && cue) playSound(cue);
  }, [enabled, paused, playSound, state]);

  useEffect(() => {
    if (paused) audio.current?.stopCues();
  }, [paused]);

  useEffect(() => () => {
    audio.current?.close();
    audio.current = null;
  }, []);

  async function toggle() {
    setError('');
    if (enabled) {
      audio.current.stopCues();
      setEnabled(false);
      return;
    }
    setStarting(true);
    try {
      audio.current ??= createAudio();
      await audio.current.resume();
      setEnabled(true);
    } catch {
      setError('Звук недоступен. Попробуйте включить его снова.');
    } finally {
      setStarting(false);
    }
  }

  return { enabled, starting, error, toggle, playSound: enabled && !paused ? playSound : undefined };
}

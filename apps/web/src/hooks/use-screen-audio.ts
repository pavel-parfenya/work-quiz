'use client';

import type { GameStateView } from '@work-quiz/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createQuizAudio, phaseCue, type QuizAudioController, type SoundCueName } from '@/lib/quiz-audio';

export interface UseScreenAudioResult {
  readonly enabled: boolean;
  readonly starting: boolean;
  readonly error: string;
  readonly toggle: () => Promise<void>;
  readonly playSound: ((name: SoundCueName) => void) | undefined;
}

export function useScreenAudio(state: GameStateView | null | undefined): UseScreenAudioResult {
  const paused = state?.pausedAt != null;
  const audio = useRef<QuizAudioController | null>(null);
  const previous = useRef<GameStateView | null | undefined>(null);
  const [enabled, setEnabled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const playSound = useCallback((name: SoundCueName) => {
    audio.current?.play(name);
  }, []);

  useEffect(() => {
    const cue = phaseCue(previous.current, state);
    previous.current = state;
    if (enabled && !paused && cue) playSound(cue);
  }, [enabled, paused, playSound, state]);

  useEffect(() => {
    if (paused) audio.current?.stopCues();
  }, [paused]);

  useEffect(
    () => () => {
      void audio.current?.close();
      audio.current = null;
    },
    [],
  );

  async function toggle(): Promise<void> {
    setError('');
    if (enabled) {
      audio.current?.stopCues();
      setEnabled(false);
      return;
    }
    setStarting(true);
    try {
      audio.current ??= createQuizAudio();
      await audio.current.resume();
      setEnabled(true);
    } catch {
      setError('Звук недоступен. Попробуйте включить его снова.');
    } finally {
      setStarting(false);
    }
  }

  return {
    enabled,
    starting,
    error,
    toggle,
    playSound: enabled && !paused ? playSound : undefined,
  };
}

'use client';

import {
  isQuestionBackground,
  isQuestionFormat,
  photoVoteTimeMs,
  questionTimeMs,
  revealTimeMs,
  videoAnswerDurationMs,
  videoQuestionDurationMs,
  type OpenAnswerType,
  type PhotoVoteView,
  type RoundView,
} from '@work-quiz/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gameNow, type GameSnapshot } from '@/lib/game-clock';
import type { PreviewDraftPayload } from '@/lib/question-draft';

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function isNullableStringArray(value: unknown): value is Array<string | null> {
  return Array.isArray(value) && value.every(item => item === null || typeof item === 'string');
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(item => typeof item === 'number');
}

function isOpenAnswerType(value: unknown): value is OpenAnswerType {
  return value === 'text' || value === 'photo';
}

function parsePreviewDraft(raw: unknown): PreviewDraftPayload | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = new Map(Object.entries(raw));
  const format = record.get('format');
  const text = record.get('text');
  const author = record.get('author');
  const media = record.get('media');
  const answerMedia = record.get('answerMedia');
  const videoDurationMs = record.get('videoDurationMs');
  const videoPauseAtMs = record.get('videoPauseAtMs');
  const background = record.get('background');
  const backgroundPhoto = record.get('backgroundPhoto');
  const answers = record.get('answers');
  const answerPhotos = record.get('answerPhotos');
  const multiple = record.get('multiple');
  const correct = record.get('correct');
  const answerMode = record.get('answerMode');
  const referenceText = record.get('referenceText');
  const referencePhoto = record.get('referencePhoto');

  if (
    !isQuestionFormat(format) ||
    typeof text !== 'string' ||
    typeof author !== 'string' ||
    (media !== null && typeof media !== 'string') ||
    (answerMedia !== undefined && answerMedia !== null && typeof answerMedia !== 'string') ||
    typeof videoDurationMs !== 'number' ||
    (videoPauseAtMs !== undefined && typeof videoPauseAtMs !== 'number') ||
    !isQuestionBackground(background) ||
    (backgroundPhoto !== null && typeof backgroundPhoto !== 'string') ||
    !isStringArray(answers) ||
    !isNullableStringArray(answerPhotos) ||
    typeof multiple !== 'boolean' ||
    !isNumberArray(correct)
  ) {
    return null;
  }

  return {
    format,
    text,
    author,
    media,
    ...(typeof answerMedia === 'string' && { answerMedia }),
    videoDurationMs,
    ...(videoPauseAtMs !== undefined && { videoPauseAtMs }),
    background,
    backgroundPhoto,
    answers,
    answerPhotos,
    multiple,
    correct,
    ...(isOpenAnswerType(answerMode) && { answerMode }),
    ...(typeof referenceText === 'string' && { referenceText }),
    ...(referencePhoto === null || typeof referencePhoto === 'string' ? { referencePhoto } : {}),
  };
}

export type PreviewRevealResponse = number[] | string | File;

export interface UsePreviewResult {
  readonly snapshot: GameSnapshot | null;
  readonly connection: string;
  readonly close: () => void;
  readonly reveal: (response: PreviewRevealResponse) => void;
  readonly finishPhotoVote: (selected: number | null) => void;
}

export function usePreview(enabled: boolean): UsePreviewResult {
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [standalone, setStandalone] = useState(false);
  const photoUrl = useRef<string | null>(null);

  useEffect(() => {
    setStandalone(enabled && window.parent === window);
  }, [enabled]);

  const close = useCallback(() => {
    if (window.parent === window) {
      window.location.assign('/');
      return;
    }
    window.parent.postMessage({ type: 'quiz-preview-close' }, window.location.origin);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    function receive(event: MessageEvent): void {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      if (typeof event.data !== 'object' || event.data === null) return;
      const entries = new Map(Object.entries(event.data));
      if (entries.get('type') !== 'quiz-preview-show') return;
      const draft = parsePreviewDraft(entries.get('draft'));
      if (!draft) return;

      const now = gameNow();
      const correctCount = !draft.answerMode && draft.correct.length > 1 ? draft.correct.length : undefined;
      const round: RoundView = {
        ...draft,
        ...(correctCount !== undefined && { correctCount }),
        id: 'preview',
        index: 1,
        total: 1,
        openedAt: now,
        selected: null,
      };
      const questionVideoMs = videoQuestionDurationMs(draft.videoDurationMs, draft.videoPauseAtMs);
      setSnapshot(
        previous =>
          previous ?? {
            receivedAt: now,
            state: {
              sessionId: 'preview',
              revision: 0,
              phase: 'question',
              players: [],
              player: { name: 'Игрок', score: 0 },
              serverTime: now,
              deadline: now + questionTimeMs + questionVideoMs,
              pausedAt: null,
              round,
            },
          },
      );
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    }

    window.addEventListener('message', receive);
    window.addEventListener('keydown', onKeyDown);
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'quiz-preview-ready' }, window.location.origin);
    }
    return () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('keydown', onKeyDown);
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
      photoUrl.current = null;
    };
  }, [enabled, close]);

  function reveal(response: PreviewRevealResponse): void {
    const now = gameNow();
    const isPhoto = response instanceof File;
    if (isPhoto) photoUrl.current ??= URL.createObjectURL(response);
    const photoVote: PhotoVoteView | undefined =
      isPhoto && photoUrl.current
        ? { selected: null, photoCount: 1, votedCount: 0, photos: [{ index: 0, url: photoUrl.current }] }
        : undefined;

    setSnapshot(previous => {
      if (!previous || previous.state.phase !== 'question' || !previous.state.round) return previous;
      const currentRound = previous.state.round;
      const roundUpdate: Partial<RoundView> = currentRound.answerMode
        ? { response: isPhoto ? true : typeof response === 'string' ? response : null }
        : { selected: Array.isArray(response) ? response : null };
      const answerVideoMs = isPhoto
        ? 0
        : videoAnswerDurationMs(currentRound.videoDurationMs, currentRound.videoPauseAtMs);

      return {
        receivedAt: now,
        state: {
          ...previous.state,
          phase: isPhoto ? 'photo-vote' : 'reveal',
          serverTime: now,
          deadline: now + (isPhoto ? photoVoteTimeMs : revealTimeMs + answerVideoMs),
          round: {
            ...currentRound,
            ...roundUpdate,
            ...(!isPhoto && { revealedAt: now }),
            photoVote,
          },
        },
      };
    });
  }

  function finishPhotoVote(selected: number | null): void {
    const now = gameNow();
    setSnapshot(previous => {
      const currentRound = previous?.state.round;
      const photoVote = currentRound?.photoVote;
      if (!previous || previous.state.phase !== 'photo-vote' || !currentRound || !photoVote) {
        return previous;
      }
      const voted = selected !== null;
      const firstPhoto = photoVote.photos?.[0];
      return {
        receivedAt: now,
        state: {
          ...previous.state,
          phase: 'reveal',
          serverTime: now,
          deadline: now + revealTimeMs,
          round: {
            ...currentRound,
            photoVote: {
              ...photoVote,
              selected,
              votedCount: voted ? 1 : 0,
              winners: voted ? [0] : [],
              photos: firstPhoto ? [{ ...firstPhoto, votes: voted ? 1 : 0 }] : [],
            },
          },
        },
      };
    });
  }

  const connection = standalone
    ? 'Открой предпросмотр из формы вопроса.'
    : snapshot
      ? ''
      : 'Открываем предпросмотр…';

  return { snapshot, connection, close, reveal, finishPhotoVote };
}

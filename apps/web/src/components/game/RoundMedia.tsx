'use client';

import { Button } from '@radix-ui/themes';
import { effectiveVideoPauseAtMs, type RoundView } from '@work-quiz/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { ImageSourceResolver } from '@/hooks/use-round-images';
import { gameTime, type GameSnapshot } from '@/lib/game-clock';
import { computeVideoPlaybackPlan, type VideoPlaybackPlan } from '@/lib/video-playback';

export interface RoundMediaProps {
  round: RoundView;
  revealed: boolean;
  snapshot: GameSnapshot;
  imageSource: ImageSourceResolver;
}

export function RoundMedia({ round, revealed, snapshot, imageSource }: RoundMediaProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resumeVideo = useRef(false);
  const stopTimerRef = useRef<number | null>(null);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState('');
  const paused = snapshot.state.pausedAt != null;
  const hasRevealContinuation =
    effectiveVideoPauseAtMs(round.videoDurationMs, round.videoPauseAtMs) !== undefined;

  function clearStopTimer(): void {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }

  function playbackPlan(video?: HTMLVideoElement | null): VideoPlaybackPlan {
    return computeVideoPlaybackPlan({
      revealed,
      nowMs: gameTime(snapshot),
      openedAtMs: round.openedAt ?? snapshot.state.serverTime,
      revealedAtMs: round.revealedAt ?? snapshot.state.serverTime,
      videoDurationMs: round.videoDurationMs,
      videoPauseAtMs: round.videoPauseAtMs,
      mediaDurationSec: video?.duration,
    });
  }

  function enforceQuestionLimit(video: HTMLVideoElement, toleranceSec = 0): boolean {
    if (revealed) return false;
    const { pauseAtSec } = playbackPlan(video);
    if (pauseAtSec === null || video.currentTime < pauseAtSec - toleranceSec) return false;
    clearStopTimer();
    if (!video.paused) video.pause();
    if (video.seekable.length && Math.abs(video.currentTime - pauseAtSec) > 0.01) {
      video.currentTime = pauseAtSec;
    }
    return true;
  }

  const onStopTimer = useEffectEvent(() => {
    stopTimerRef.current = null;
    const video = videoRef.current;
    if (!video || video.paused || revealed) return;
    if (enforceQuestionLimit(video, 0.03)) return;
    scheduleQuestionStop(video);
  });

  function scheduleQuestionStop(video: HTMLVideoElement): void {
    clearStopTimer();
    if (revealed || paused || video.paused) return;
    const { pauseAtSec } = playbackPlan(video);
    if (pauseAtSec === null) return;
    const remainingMs = Math.max(0, (pauseAtSec - video.currentTime) * 1000);
    stopTimerRef.current = window.setTimeout(onStopTimer, Math.ceil(remainingMs));
  }

  function syncVideo(video: HTMLVideoElement, force = false): void {
    if (video.seeking || !video.seekable.length) return;
    const plan = playbackPlan(video);
    if (plan.targetSec === null) return;
    if (revealed && plan.complete && !force) return;
    if (Math.abs(video.currentTime - plan.targetSec) >= 0.25) {
      video.currentTime = plan.targetSec;
    }
  }

  const handlePhaseOrPause = useEffectEvent(() => {
    const video = videoRef.current;
    if (!video) return;
    clearStopTimer();
    const plan = playbackPlan(video);

    if (revealed) {
      if (!hasRevealContinuation) {
        resumeVideo.current = false;
        video.pause();
        return;
      }
      if (video.readyState < 1) return;
      if (paused) {
        resumeVideo.current ||= !video.paused || !plan.complete;
        video.pause();
        syncVideo(video, true);
        return;
      }
      if (plan.complete) {
        resumeVideo.current = false;
        video.pause();
        syncVideo(video, true);
        return;
      }
      resumeVideo.current = false;
      syncVideo(video, true);
      void video.play().catch(() => {});
      return;
    }

    if (paused) {
      resumeVideo.current ||= !video.paused;
      video.pause();
      syncVideo(video);
      return;
    }

    if (resumeVideo.current) {
      resumeVideo.current = false;
      syncVideo(video);
      if (!plan.shouldPlay) return;
      void video.play().catch(() => {});
    }
  });

  const syncOnReturn = useEffectEvent(() => {
    const video = videoRef.current;
    if (!document.hidden && !paused && video && !video.paused) {
      syncVideo(video);
      if (!enforceQuestionLimit(video, 0.03)) scheduleQuestionStop(video);
    }
  });

  useEffect(() => {
    handlePhaseOrPause();
  }, [paused, revealed, hasRevealContinuation]);

  useEffect(() => clearStopTimer, []);

  useEffect(() => {
    if (round.format !== 'video') return;
    function onVisibilityChange(): void {
      syncOnReturn();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [round.format]);

  if (!round.media) return null;

  return (
    <div id="round-media" className="round-media">
      {round.format === 'video' ? (
        <>
          <video
            ref={videoRef}
            src={round.media}
            muted={muted}
            controls={!paused}
            playsInline
            aria-label="Видео вопроса"
            onError={() => setError('Видео не воспроизводится в этом браузере.')}
            onPlay={event => {
              const video = event.currentTarget;
              if (paused || enforceQuestionLimit(video, 0.03)) {
                video.pause();
                return;
              }
              scheduleQuestionStop(video);
            }}
            onPlaying={event => {
              const video = event.currentTarget;
              if (paused) {
                video.pause();
                return;
              }
              syncVideo(video);
              if (enforceQuestionLimit(video, 0.03)) return;
              scheduleQuestionStop(video);
            }}
            onPause={() => clearStopTimer()}
            onTimeUpdate={event => {
              const video = event.currentTarget;
              if (enforceQuestionLimit(video)) return;
              if (!video.paused) scheduleQuestionStop(video);
            }}
            onSeeking={event => {
              enforceQuestionLimit(event.currentTarget);
            }}
            onSeeked={event => {
              const video = event.currentTarget;
              if (enforceQuestionLimit(video)) return;
              if (!video.paused) scheduleQuestionStop(video);
            }}
            onVolumeChange={event => setMuted(event.currentTarget.muted)}
            onLoadedMetadata={event => {
              const video = event.currentTarget;
              const plan = playbackPlan(video);
              if (revealed) {
                if (!hasRevealContinuation) return;
                syncVideo(video, true);
                if (!plan.shouldPlay) return;
                if (paused) {
                  resumeVideo.current = true;
                  return;
                }
                void video.play().catch(() => {});
                return;
              }
              if (!plan.shouldPlay) {
                if (plan.pauseAtSec !== null) syncVideo(video, true);
                return;
              }
              syncVideo(video);
              if (paused) {
                resumeVideo.current = true;
                return;
              }
              void video.play().catch(() => {});
            }}
          />
          <Button
            type="button"
            className="sound-button"
            variant="soft"
            radius="large"
            disabled={paused}
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              video.muted = !video.muted;
              setMuted(video.muted);
              const plan = playbackPlan(video);
              if (!video.muted && !paused && plan.shouldPlay) {
                syncVideo(video);
                void video.play().catch(() => {});
              }
            }}
          >
            {muted ? 'Включить звук' : 'Выключить звук'}
          </Button>
        </>
      ) : (
        <img
          alt="Фото к вопросу"
          src={imageSource(round.media)}
          fetchPriority="high"
          decoding="async"
          onError={() => setError('Фото не загрузилось.')}
        />
      )}
      <ErrorMessage>{error}</ErrorMessage>
    </div>
  );
}

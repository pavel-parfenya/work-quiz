'use client';

import { Button } from '@radix-ui/themes';
import type { RoundView } from '@work-quiz/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { ImageSourceResolver } from '@/hooks/use-round-images';
import { gameTime, type GameSnapshot } from '@/lib/game-clock';

export interface RoundMediaProps {
  round: RoundView;
  revealed: boolean;
  snapshot: GameSnapshot;
  imageSource: ImageSourceResolver;
}

export function RoundMedia({ round, revealed, snapshot, imageSource }: RoundMediaProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resumeVideo = useRef(false);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState('');
  const paused = snapshot.state.pausedAt != null;

  function elapsedSeconds(): number {
    return Math.max(0, gameTime(snapshot) - (round.openedAt ?? snapshot.state.serverTime)) / 1000;
  }

  function syncVideo(video: HTMLVideoElement): void {
    if (revealed || video.seeking || !video.seekable.length) return;
    const target = Math.min(video.duration || Infinity, elapsedSeconds());
    if (Math.abs(video.currentTime - target) >= 0.25) video.currentTime = target;
  }

  const alignPlayback = useEffectEvent((video: HTMLVideoElement) => syncVideo(video));
  const syncOnReturn = useEffectEvent(() => {
    const video = videoRef.current;
    if (!document.hidden && !paused && video && !video.paused) syncVideo(video);
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (revealed) {
      resumeVideo.current = false;
      video.pause();
      return;
    }
    if (paused) {
      resumeVideo.current ||= !video.paused;
      video.pause();
      alignPlayback(video);
      return;
    }
    if (resumeVideo.current) {
      resumeVideo.current = false;
      alignPlayback(video);
      void video.play().catch(() => {});
    }
  }, [paused, revealed]);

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
              if (paused) event.currentTarget.pause();
            }}
            onPlaying={event => {
              if (!paused) syncVideo(event.currentTarget);
            }}
            onVolumeChange={event => setMuted(event.currentTarget.muted)}
            onLoadedMetadata={event => {
              if (revealed) return;
              const video = event.currentTarget;
              if (elapsedSeconds() >= (round.videoDurationMs ?? Infinity) / 1000) return;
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
              if (!video.muted && !revealed) void video.play().catch(() => {});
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

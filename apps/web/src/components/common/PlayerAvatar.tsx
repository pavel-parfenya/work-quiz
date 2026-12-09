'use client';

import { Avatar } from '@radix-ui/themes';
import { mascots, mascotUrl } from '@work-quiz/shared';

export interface PlayerAvatarProps {
  name: string;
  photo?: string | null;
  mascot?: string | null;
}

export function PlayerAvatar({ name, photo, mascot }: PlayerAvatarProps) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?';
  if (mascot && mascots.has(mascot)) {
    return (
      <span className="player-avatar mascot-avatar" aria-hidden="true">
        <Avatar
          className="mascot-face"
          radius="full"
          fallback={name ? initial : ''}
          src={photo || undefined}
        />
        <img className="mascot-frame" src={mascotUrl(mascot)} alt="" />
      </span>
    );
  }
  return (
    <Avatar
      className="player-avatar"
      radius="full"
      aria-hidden="true"
      fallback={initial}
      src={photo || undefined}
    />
  );
}

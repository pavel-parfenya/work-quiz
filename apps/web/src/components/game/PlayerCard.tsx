'use client';

import { Text } from '@radix-ui/themes';
import { PlayerAvatar } from '@/components/common/PlayerAvatar';

export interface PlayerCardProps {
  name: string;
  photo?: string | null;
  mascot?: string | null;
}

export function PlayerCard({ name, photo, mascot }: PlayerCardProps) {
  return (
    <span className="player-card">
      <PlayerAvatar name={name} photo={photo} mascot={mascot} />
      <Text className="player-card-name" weight="medium">
        {name}
      </Text>
    </span>
  );
}

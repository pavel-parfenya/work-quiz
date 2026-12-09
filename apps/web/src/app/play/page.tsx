import type { Metadata } from 'next';
import { GamePageClient } from '@/components/game/GamePageClient';

export const metadata: Metadata = {
  title: 'Игра · Новогодний квиз Foundevs',
};

export default function PlayPage() {
  return <GamePageClient screen={false} preview={false} />;
}

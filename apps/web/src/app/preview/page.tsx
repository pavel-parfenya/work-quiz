import type { Metadata } from 'next';
import { GamePageClient } from '@/components/game/GamePageClient';

export const metadata: Metadata = {
  title: 'Игра · Новогодний квиз Foundevs',
};

export default function PreviewPage() {
  return <GamePageClient screen={false} preview />;
}

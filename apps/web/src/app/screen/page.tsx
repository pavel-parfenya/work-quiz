import type { Metadata } from 'next';
import { GamePageClient } from '@/components/game/GamePageClient';

export const metadata: Metadata = {
  title: 'Общий экран · Новогодний квиз Foundevs',
};

export default function ScreenPage() {
  return <GamePageClient screen preview={false} />;
}

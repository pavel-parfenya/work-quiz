'use client';

import { useEffect, useState } from 'react';
import { GamePageClient } from '@/components/game/GamePageClient';
import { QuestionFormPage } from './QuestionFormPage';

export function HomePreviewGate() {
  const [embedded, setEmbedded] = useState<boolean | null>(null);

  useEffect(() => {
    setEmbedded(window.parent !== window);
  }, []);

  if (embedded === null) return null;
  if (embedded) return <GamePageClient screen={false} preview />;
  return <QuestionFormPage />;
}

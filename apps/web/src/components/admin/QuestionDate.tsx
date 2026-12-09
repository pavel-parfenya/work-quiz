'use client';

import { formatSubmittedDate } from '@/lib/format-score';

export interface QuestionDateProps {
  submittedAt: string;
}

export function QuestionDate({ submittedAt }: QuestionDateProps) {
  return <time dateTime={submittedAt}>{formatSubmittedDate(submittedAt)}</time>;
}

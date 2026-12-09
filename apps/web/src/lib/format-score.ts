const scoreNumberFormat = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
const dateTimeFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });

export function formatScore(score: number): string {
  return `$${scoreNumberFormat.format(score * 100)}`;
}

export function formatSubmittedDate(submittedAt: string): string {
  return dateTimeFormat.format(new Date(submittedAt));
}

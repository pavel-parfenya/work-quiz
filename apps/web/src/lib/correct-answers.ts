export function pluralizeCorrectAnswers(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} правильных ответов`;
  if (mod10 === 1) return `${count} правильный ответ`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} правильных ответа`;
  return `${count} правильных ответов`;
}

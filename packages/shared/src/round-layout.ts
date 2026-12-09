export function splitQuestion(text: string, fitsText: (candidate: string) => boolean): string[] {
  const parts: string[] = [];
  let remaining = Array.from(text);
  while (remaining.length) {
    let low = 1;
    let high = remaining.length;
    let length = 1;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if (fitsText(remaining.slice(0, middle).join(''))) {
        length = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    if (length < remaining.length && !/\s/.test(remaining[length])) {
      const boundary = remaining.slice(0, length).findLastIndex(character => /\s/.test(character));
      if (boundary > 0) length = boundary + 1;
    }
    parts.push(remaining.slice(0, length).join('').trim());
    remaining = remaining.slice(length);
    while (remaining.length && /\s/.test(remaining[0])) remaining.shift();
  }
  return parts;
}

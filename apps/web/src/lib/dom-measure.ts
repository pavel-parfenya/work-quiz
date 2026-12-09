export function measureHidden<T>(elements: readonly HTMLElement[], measure: () => T): T {
  const previous = elements.map(element => element.hidden);
  try {
    return measure();
  } finally {
    elements.forEach((element, index) => {
      element.hidden = previous[index];
    });
  }
}

export function showOnly(elements: readonly HTMLElement[], visible: readonly HTMLElement[]): void {
  for (const element of elements) {
    element.hidden = !visible.includes(element);
  }
}

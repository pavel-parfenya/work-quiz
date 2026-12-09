export const mobileQuestionForm = '(max-width: 760px), (max-width: 960px) and (any-pointer: coarse)';

export interface ViewportVisualLike {
  readonly scale: number;
  readonly height: number;
  readonly offsetTop: number;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface ViewportWindowLike {
  readonly document: {
    readonly documentElement: {
      readonly classList: { toggle(token: string, force?: boolean): boolean };
      readonly style: { setProperty(name: string, value: string): void };
    };
    readonly body: { readonly classList: { contains(token: string): boolean } } | null;
    readonly activeElement: {
      matches(selector: string): boolean;
      scrollIntoView(options?: ScrollIntoViewOptions): void;
    } | null;
  };
  readonly parent: { readonly innerHeight: number };
  readonly innerHeight: number;
  readonly visualViewport?: ViewportVisualLike | null;
  matchMedia(query: string): { readonly matches: boolean };
  requestAnimationFrame(callback: FrameRequestCallback): number;
  cancelAnimationFrame(handle: number): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  dispatchEvent(event: Event): boolean;
}

export function watchViewport(view: ViewportWindowLike): () => void {
  const { document, visualViewport } = view;
  const root = document.documentElement;
  const nativeFormScroll = document.body?.classList.contains('question-form-page')
    ? view.matchMedia(mobileQuestionForm)
    : null;
  let frame = 0;
  let previousHeight: number | undefined;
  let previousLayoutHeight: number | undefined;

  function update(): void {
    // The full-screen preview iframe also shrinks when the parent fits above the keyboard.
    const layoutHeight = view.parent.innerHeight;
    const zoomed = Boolean(visualViewport && visualViewport.scale !== 1);
    const height = zoomed ? view.innerHeight : Math.round(visualViewport?.height ?? view.innerHeight);
    const field = document.activeElement;
    const editing = Boolean(field?.matches('.rt-TextFieldInput, .rt-TextAreaInput'));
    const keyboardOpen = !zoomed && height < layoutHeight;

    // Keep the compact layout tied to the browser window while the keyboard covers part of it.
    root.classList.toggle('compact-height', layoutHeight <= 530);
    root.classList.toggle('short-height', layoutHeight <= 420);
    root.classList.toggle('keyboard-open', keyboardOpen);
    root.style.setProperty('--viewport-height', `${height}px`);
    root.style.setProperty('--viewport-offset', `${keyboardOpen ? Math.max(0, visualViewport?.offsetTop ?? 0) : 0}px`);

    if (editing && keyboardOpen && previousHeight !== undefined && height < previousHeight && !nativeFormScroll?.matches) {
      field?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }

    if (height !== previousHeight || layoutHeight !== previousLayoutHeight) {
      previousHeight = height;
      previousLayoutHeight = layoutHeight;
      view.dispatchEvent(new Event('quiz:viewport'));
    }
  }

  function schedule(): void {
    view.cancelAnimationFrame(frame);
    frame = view.requestAnimationFrame(update);
  }

  view.addEventListener('resize', schedule);
  visualViewport?.addEventListener('resize', schedule);
  visualViewport?.addEventListener('scroll', schedule);
  update();

  return () => {
    view.cancelAnimationFrame(frame);
    view.removeEventListener('resize', schedule);
    visualViewport?.removeEventListener('resize', schedule);
    visualViewport?.removeEventListener('scroll', schedule);
  };
}

export function packPages<T>(items: readonly T[], display: (candidate: T[]) => void, fits: () => boolean): T[][] {
  const pages: T[][] = [];
  let page: T[] = [];
  for (const item of items) {
    const candidate = [...page, item];
    display(candidate);
    if (page.length && !fits()) {
      pages.push(page);
      page = [item];
    } else {
      page = candidate;
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

export function containsContent(element: {
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}): boolean {
  return element.scrollHeight <= element.clientHeight + 1 && element.scrollWidth <= element.clientWidth + 1;
}

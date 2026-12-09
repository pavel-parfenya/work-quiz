export const mobileQuestionForm = '(max-width: 760px), (max-width: 960px) and (any-pointer: coarse)';

export function watchViewport(view) {
  const { document, visualViewport } = view;
  const root = document.documentElement;
  const nativeFormScroll = document.body?.classList.contains('question-form-page') && view.matchMedia(mobileQuestionForm);
  let frame;
  let previousHeight;
  let previousLayoutHeight;

  function update() {
    // The full-screen preview iframe also shrinks when the parent fits above the keyboard.
    const layoutHeight = view.parent.innerHeight;
    const zoomed = visualViewport && visualViewport.scale !== 1;
    const height = zoomed ? view.innerHeight : Math.round(visualViewport?.height ?? view.innerHeight);
    const field = document.activeElement;
    const editing = field?.matches('.rt-TextFieldInput, .rt-TextAreaInput');
    const keyboardOpen = !zoomed && height < layoutHeight;

    // Keep the compact layout tied to the browser window while the keyboard covers part of it.
    root.classList.toggle('compact-height', layoutHeight <= 530);
    root.classList.toggle('short-height', layoutHeight <= 420);
    root.classList.toggle('keyboard-open', keyboardOpen);
    root.style.setProperty('--viewport-height', `${height}px`);
    root.style.setProperty('--viewport-offset', `${keyboardOpen ? Math.max(0, visualViewport?.offsetTop ?? 0) : 0}px`);

    if (editing && keyboardOpen && height < previousHeight && !nativeFormScroll?.matches) {
      field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }

    if (height !== previousHeight || layoutHeight !== previousLayoutHeight) {
      previousHeight = height;
      previousLayoutHeight = layoutHeight;
      view.dispatchEvent(new Event('quiz:viewport'));
    }
  }

  function schedule() {
    view.cancelAnimationFrame(frame);
    frame = view.requestAnimationFrame(update);
  }

  view.addEventListener('resize', schedule);
  visualViewport?.addEventListener('resize', schedule);
  visualViewport?.addEventListener('scroll', schedule);
  update();
}

export function packPages(items, display, fits) {
  const pages = [];
  let page = [];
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

export function containsContent(element) {
  return element.scrollHeight <= element.clientHeight + 1 && element.scrollWidth <= element.clientWidth + 1;
}

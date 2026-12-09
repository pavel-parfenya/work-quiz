import { containsContent, packPages, splitQuestion } from '@work-quiz/shared';
import { measureHidden, showOnly } from './dom-measure';

export interface RoundPage {
  text?: string;
  visual?: boolean;
  choices?: number[];
  title: string;
}

function asHtmlElements(collection: HTMLCollection): HTMLElement[] {
  return Array.from(collection).filter((node): node is HTMLElement => node instanceof HTMLElement);
}

export function measureRound(panel: HTMLElement, text: string, visual: boolean): RoundPage[] {
  const content = panel.querySelector<HTMLElement>('.round-content');
  const heading = content?.querySelector<HTMLElement>('#round-question');
  const media = content?.querySelector<HTMLElement>('.round-visual');
  const options = content?.querySelector<HTMLElement>('.round-options');
  const navigation = panel.querySelector<HTMLElement>('.round-navigation');
  const answersRoot = options?.querySelector<HTMLElement>('#round-answers');
  if (!content || !heading || !media || !options || !navigation || !answersRoot) {
    return [{ text, visual, choices: [], title: 'Вопрос' }];
  }

  const rows = asHtmlElements(answersRoot.children);
  const choices = rows.map(row => Number(row.dataset.index));
  const full: RoundPage = { text, visual, choices, title: 'Вопрос' };
  const question: RoundPage = { text, visual, title: 'Вопрос' };
  const headingNode = heading.firstChild instanceof Text ? heading.firstChild : null;
  const originalText = headingNode?.data ?? '';
  const originalClass = content.className;

  function show({ text: nextText, visual: showVisual, choices: nextChoices = [] }: Omit<RoundPage, 'title'>): void {
    if (!heading || !media || !content || !options) return;
    heading.hidden = !nextText;
    if (nextText && headingNode) headingNode.data = nextText;
    media.hidden = !showVisual;
    content.classList.toggle('media-only', Boolean(showVisual && !nextText));
    options.hidden = !nextChoices.length;
    showOnly(
      rows,
      nextChoices.map(index => rows[index]).filter((row): row is HTMLElement => Boolean(row)),
    );
  }

  return measureHidden([navigation, heading, media, options, ...rows], () => {
    try {
      navigation.hidden = true;
      content.classList.remove('paged');
      show(full);
      const fits = (): boolean => containsContent(content);
      if (fits()) return [full];
      navigation.hidden = false;
      content.classList.add('paged');
      content.style.setProperty('--round-space', `${content.clientHeight}px`);
      show(question);
      const pages: RoundPage[] = fits()
        ? [question]
        : splitQuestion(text, part => {
            show({ text: part });
            return fits();
          }).map(part => ({ text: part, title: 'Вопрос' }));
      if (visual && pages[0] !== question) pages.push({ visual, title: 'Медиа' });
      const answerPages = packPages(choices, group => show({ choices: group }), fits);
      return [...pages, ...answerPages.map(group => ({ choices: group, title: 'Ответы' }))];
    } finally {
      if (headingNode) headingNode.data = originalText;
      content.className = originalClass;
    }
  });
}

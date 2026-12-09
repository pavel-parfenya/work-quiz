'use client';

import { Card } from '@radix-ui/themes';
import { containsContent, packPages } from '@work-quiz/shared';
import { useRef, useState, type ReactNode } from 'react';
import { useFit } from '@/hooks/use-fit';
import { measureHidden, showOnly } from '@/lib/dom-measure';
import { PageNavigation } from './PageNavigation';

export interface PagedListProps<T> {
  items: readonly T[];
  renderItem: (item: T) => ReactNode;
  label: string;
  navigationLabel: string;
  id: string;
  heading?: ReactNode;
}

export function PagedList<T>({
  items,
  renderItem,
  label,
  navigationLabel,
  id,
  heading,
}: PagedListProps<T>) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const navigationRef = useRef<HTMLDivElement | null>(null);
  const [pages, setPages] = useState<number[][]>([]);
  const [index, setIndex] = useState(0);
  const page = Math.max(0, Math.min(index, pages.length - 1));
  const visible = pages[page];

  useFit(panelRef, JSON.stringify(items), () => {
    const list = listRef.current;
    const navigation = navigationRef.current;
    if (!list || !navigation || !list.clientHeight) return;
    const rows = Array.from(list.children).filter((node): node is HTMLElement => node instanceof HTMLElement);
    const nextPages = measureHidden([navigation, ...rows], () => {
      navigation.hidden = true;
      showOnly(rows, rows);
      if (containsContent(list)) return [rows];
      navigation.hidden = false;
      return packPages(
        rows,
        group => showOnly(rows, group),
        () => containsContent(list),
      );
    }).map(group => group.map(row => Number(row.dataset.index)));

    setPages(previous => (JSON.stringify(previous) === JSON.stringify(nextPages) ? previous : nextPages));
    setIndex(current => Math.max(0, Math.min(current, nextPages.length - 1)));
  });

  return (
    <Card asChild className="panel">
      <section ref={panelRef} className="viewport-panel">
        {heading}
        <ul ref={listRef} className={id} id={id} aria-label={label}>
          {items.map((item, itemIndex) => (
            <li
              key={itemIndex}
              data-index={itemIndex}
              hidden={Boolean(visible && !visible.includes(itemIndex))}
            >
              {renderItem(item)}
            </li>
          ))}
        </ul>
        <PageNavigation
          navigationRef={navigationRef}
          id={`${id}-navigation`}
          label={navigationLabel}
          page={page}
          total={pages.length}
          onChange={setIndex}
        />
      </section>
    </Card>
  );
}

import { Card, IconButton, Text } from '@radix-ui/themes';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { containsContent, packPages } from '../public/viewport.js';

export function useFit(ref, version, fit) {
  const measure = useEffectEvent(fit);
  useLayoutEffect(() => {
    measure();
  }, [version]);

  useEffect(() => {
    const element = ref.current;
    let frame;
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure());
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    window.addEventListener('quiz:viewport', schedule);
    const events = ['load', 'error', 'loadedmetadata', 'change'];
    for (const event of events) element.addEventListener(event, schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('quiz:viewport', schedule);
      for (const event of events) element.removeEventListener(event, schedule, true);
    };
  }, [ref]);
}

export function measureHidden(elements, measure) {
  const previous = elements.map(element => element.hidden);
  try {
    return measure();
  } finally {
    elements.forEach((element, index) => { element.hidden = previous[index]; });
  }
}

export function showOnly(elements, visible) {
  for (const element of elements) element.hidden = !visible.includes(element);
}

export function PageNavigation({ id, className = '', label, page, total, title, onChange, navigationRef }) {
  return (
    <div ref={navigationRef} id={id} className={`page-navigation ${className}`} role="group" aria-label={label} hidden={total <= 1}>
      <IconButton type="button" variant="soft" radius="large" aria-label="Назад"
        disabled={page === 0} onClick={() => onChange(page - 1)}>‹</IconButton>
      <Text size="2" weight="medium" aria-live="polite">
        {title ? `${title} · ${page + 1}/${total}` : `${page + 1} из ${total}`}
      </Text>
      <IconButton type="button" variant="soft" radius="large" aria-label="Дальше"
        disabled={page >= total - 1} onClick={() => onChange(page + 1)}>›</IconButton>
    </div>
  );
}

export function PagedList({ items, renderItem, label, navigationLabel, id, heading }) {
  const listRef = useRef(null);
  const panelRef = useRef(null);
  const navigationRef = useRef(null);
  const [pages, setPages] = useState([]);
  const [index, setIndex] = useState(0);
  const page = Math.max(0, Math.min(index, pages.length - 1));
  const visible = pages[page];

  useFit(panelRef, JSON.stringify(items), () => {
    const list = listRef.current;
    const rows = [...list.children];
    const navigation = navigationRef.current;
    if (!list.clientHeight) return;
    const nextPages = measureHidden([navigation, ...rows], () => {
      navigation.hidden = true;
      showOnly(rows, rows);
      if (containsContent(list)) return [rows];
      navigation.hidden = false;
      return packPages(rows, group => showOnly(rows, group), () => containsContent(list));
    }).map(group => group.map(row => Number(row.dataset.index)));
    setPages(previous => JSON.stringify(previous) === JSON.stringify(nextPages) ? previous : nextPages);
    setIndex(current => Math.max(0, Math.min(current, nextPages.length - 1)));
  });

  return (
    <Card asChild className="panel">
      <section ref={panelRef} className="viewport-panel">
        {heading}
        <ul ref={listRef} className={id} id={id} aria-label={label}>
          {items.map((item, index) => <li key={index} data-index={index} hidden={visible && !visible.includes(index)}>{renderItem(item)}</li>)}
        </ul>
        <PageNavigation navigationRef={navigationRef} id={`${id}-navigation`} label={navigationLabel} page={page} total={pages.length} onChange={setIndex} />
      </section>
    </Card>
  );
}

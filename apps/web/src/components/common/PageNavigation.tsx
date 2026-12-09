'use client';

import { IconButton, Text } from '@radix-ui/themes';
import type { Ref } from 'react';

export interface PageNavigationProps {
  id?: string;
  className?: string;
  label: string;
  page: number;
  total: number;
  title?: string;
  onChange: (page: number) => void;
  navigationRef?: Ref<HTMLDivElement>;
}

export function PageNavigation({
  id,
  className = '',
  label,
  page,
  total,
  title,
  onChange,
  navigationRef,
}: PageNavigationProps) {
  return (
    <div
      ref={navigationRef}
      id={id}
      className={`page-navigation ${className}`}
      role="group"
      aria-label={label}
      hidden={total <= 1}
    >
      <IconButton
        type="button"
        variant="soft"
        radius="large"
        aria-label="Назад"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        ‹
      </IconButton>
      <Text size="2" weight="medium" aria-live="polite">
        {title ? `${title} · ${page + 1}/${total}` : `${page + 1} из ${total}`}
      </Text>
      <IconButton
        type="button"
        variant="soft"
        radius="large"
        aria-label="Дальше"
        disabled={page >= total - 1}
        onClick={() => onChange(page + 1)}
      >
        ›
      </IconButton>
    </div>
  );
}

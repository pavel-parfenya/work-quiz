'use client';

import { Callout } from '@radix-ui/themes';
import type { ReactNode } from 'react';

export interface ErrorMessageProps {
  children?: ReactNode;
  id?: string;
  className?: string;
}

export function ErrorMessage({ children, id, className = '' }: ErrorMessageProps) {
  if (!children) return null;
  return (
    <Callout.Root role="alert" id={id} className={`form-error ${className}`} color="red" size="1">
      <Callout.Text>{children}</Callout.Text>
    </Callout.Root>
  );
}

'use client';

import { Button } from '@radix-ui/themes';
import type { ComponentPropsWithoutRef, ReactNode, Ref } from 'react';

export interface FileButtonProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type'> {
  children: ReactNode;
  className?: string;
  variant?: 'classic' | 'solid' | 'soft' | 'surface' | 'outline' | 'ghost';
  ref?: Ref<HTMLInputElement>;
}

export function FileButton({
  children,
  className,
  variant = 'soft',
  ref,
  ...inputProps
}: FileButtonProps) {
  return (
    <Button asChild variant={variant} radius="large" className={className}>
      <label>
        <input ref={ref} type="file" {...inputProps} />
        {children}
      </label>
    </Button>
  );
}

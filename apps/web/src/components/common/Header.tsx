'use client';

import type { ReactNode } from 'react';
import { FoundevsLogo } from './FoundevsLogo';

export interface HeaderProps {
  form?: boolean;
  children?: ReactNode;
}

export function Header({ form = false, children }: HeaderProps) {
  return (
    <header className={form ? 'site-header form-header' : 'site-header'}>
      <div className="header-inner">
        <div className="identity">
          <FoundevsLogo />
          {form && <span>Новогодний квиз</span>}
        </div>
        {form ? (
          <div className="form-header-actions">
            {children}
            <span className="quiz-year">
              <span aria-hidden="true">❄︎</span> 2026
            </span>
          </div>
        ) : (
          children
        )}
      </div>
    </header>
  );
}

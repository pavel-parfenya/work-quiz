import type { Metadata, Viewport } from 'next';
import { Theme } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Новогодний квиз Foundevs',
  description: 'Новогодний квиз Foundevs',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-visual',
  themeColor: '#130b20',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <Theme appearance="dark" accentColor="violet" grayColor="mauve" hasBackground={false} className="quiz-root">
          {children}
        </Theme>
      </body>
    </html>
  );
}

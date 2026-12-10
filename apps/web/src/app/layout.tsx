import type { Metadata, Viewport } from 'next';
import { Theme } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import './globals.css';

const FAVICON_VERSION = '2';

export const metadata: Metadata = {
  title: 'Новогодний квиз Foundevs',
  description: 'Новогодний квиз Foundevs',
  icons: {
    icon: [
      { url: `/favicon.ico?v=${FAVICON_VERSION}`, sizes: 'any' },
      { url: `/favicon-32x32.png?v=${FAVICON_VERSION}`, type: 'image/png', sizes: '32x32' },
      { url: `/favicon.svg?v=${FAVICON_VERSION}`, type: 'image/svg+xml' },
    ],
    shortcut: [{ url: `/favicon.ico?v=${FAVICON_VERSION}` }],
    apple: [{ url: `/apple-touch-icon.png?v=${FAVICON_VERSION}`, sizes: '300x300', type: 'image/png' }],
    other: [{ rel: 'mask-icon', url: `/favicon.svg?v=${FAVICON_VERSION}`, color: '#5B00CE' }],
  },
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

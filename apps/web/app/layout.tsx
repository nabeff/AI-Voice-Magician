import type { Metadata, Viewport } from 'next';
import { Schibsted_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const face = Schibsted_Grotesk({
  subsets: ['latin'],
  variable: '--font-face',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'The Magician',
  description: 'A mind reading card trick, by voice.',
};

export const viewport: Viewport = {
  themeColor: '#0a110f',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={face.variable}>
      <body>{children}</body>
    </html>
  );
}

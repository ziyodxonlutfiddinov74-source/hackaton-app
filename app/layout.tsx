import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '1-HACKATHON | Marhamat — Ovozli AI Yordamchi',
  description:
    'Marhamat Tuman Hokimligi va Turon O\'quv Markazi tomonidan tashkil etilgan 1-HACKATHON tadbirining rasmiy ovozli yordamchisi. 12-Mart 2026.',
  keywords: ['hackathon', 'marhamat', 'turon', 'ai', 'o\'zbekiston', 'dasturlash'],
  icons: {
    icon: '/sayt_logo.png',
    shortcut: '/sayt_logo.png',
    apple: '/sayt_logo.png',
  },
  openGraph: {
    title: '1-HACKATHON | Marhamat',
    description: 'Real vaqt ovozli AI yordamchi — 12-Mart 2026',
    type: 'website',
  },
};


export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="uz">
      <body>{children}</body>
    </html>
  );
}

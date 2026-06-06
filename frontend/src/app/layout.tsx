import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'SOLWEN | Autonomous AI Trading Platform',
  description: 'Institutional-grade autonomous AI trading and portfolio management for Solana DeFi',
  keywords: 'Solana, AI trading, DeFi, Jupiter, Drift, autonomous agent',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="scanline">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

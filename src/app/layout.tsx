import type { Metadata } from 'next';
import {
  Dancing_Script,
  Cormorant_Garamond,
  Inter,
} from 'next/font/google';
import './globals.css';
import { ToastProvider } from '@/components/ui/Toast';
import { NavigationFeedback } from '@/components/ui/NavigationFeedback';

const dancingScript = Dancing_Script({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-dancing',
  display: 'swap',
});

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Velvet Hour — A little world, made for two.',
  description:
    'Every moment has a place in our story. A luxury, candlelit private sanctuary for couples.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${dancingScript.variable} ${cormorant.variable} ${inter.variable}`}
    >
      <body className="bg-surface text-on-surface font-body antialiased selection:bg-velvet-red selection:text-soft-ivory">
        <ToastProvider>
          <NavigationFeedback />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}

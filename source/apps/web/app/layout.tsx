// Root layout: Be Vietnam Pro (vietnamese subset), tokens, header, toast provider.
import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/app-header';
import { ToastProvider } from '@/components/ui/toast';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '700', '800'],
  display: 'swap',
  variable: '--font-be-vietnam',
});

export const metadata: Metadata = {
  title: 'Video Grow — Tạo video quảng cáo',
  description: 'Chọn mẫu, điền thông tin, nhận video quảng cáo cho cửa hàng của bạn.',
};

export const viewport: Viewport = {
  themeColor: '#0f1015',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-dvh bg-bg text-text antialiased">
        <ToastProvider>
          <AppHeader />
          <main className="mx-auto w-full max-w-app px-4 pb-16 pt-6">{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}

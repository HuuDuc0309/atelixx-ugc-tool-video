// Root layout: Be Vietnam Pro (vietnamese subset), tokens, left rail / bottom bar, toast provider.
import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppRail } from '@/components/layout/app-rail';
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
          <AppRail />
          <main className="min-h-dvh pb-24 pl-0 md:pb-10 md:pl-20">
            <div className="mx-auto w-full max-w-app px-4 pt-6 md:px-8 md:pt-8">{children}</div>
          </main>
        </ToastProvider>
      </body>
    </html>
  );
}

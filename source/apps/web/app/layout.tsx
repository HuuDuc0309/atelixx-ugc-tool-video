// Root layout: Be Vietnam Pro (vietnamese subset), tokens, left rail / bottom bar, toast provider.
import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/components/auth/auth-provider';
import { AppShell } from '@/components/layout/app-shell';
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
  // Lets the page reach under the notch / home indicator; the shell pads itself with env(safe-area-inset-*).
  viewportFit: 'cover',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-dvh bg-bg text-text antialiased">
        <ToastProvider>
          <AuthProvider>
            <AppShell>{children}</AppShell>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

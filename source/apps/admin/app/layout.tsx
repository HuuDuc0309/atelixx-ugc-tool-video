// Admin root layout: Be Vietnam Pro, tokens, nav shell, toast provider. Separate service from the
// customer web app (T-909): own URL/port, no customer header, no link to/from the customer app.
import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { AuthProvider } from '@/components/auth/auth-provider';
import { ToastProvider } from '@/components/ui/toast';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '700', '800'],
  display: 'swap',
  variable: '--font-be-vietnam',
});

export const metadata: Metadata = {
  title: 'Quản trị — Video Grow',
  description: 'Quản trị mẫu video, agent, file và lượt tạo video.',
  robots: { index: false, follow: false },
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
          <AuthProvider>
            <AdminShell>{children}</AdminShell>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

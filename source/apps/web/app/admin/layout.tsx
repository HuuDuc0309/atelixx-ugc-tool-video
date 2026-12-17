// Admin shell: nav (templates · files · agent · generations · credit) + content.
// The Agent / Generations / Credit screens are built by T-044.
import type { ReactNode } from 'react';
import { AdminNav } from '@/components/admin/admin-nav';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-app space-y-6 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-small font-semibold uppercase tracking-wide text-muted">Quản trị</p>
        <AdminNav />
      </header>
      {children}
    </div>
  );
}

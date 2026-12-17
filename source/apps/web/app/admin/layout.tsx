// Admin shell placeholder — the real admin layout/nav is built by T-044.
import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-app">{children}</div>;
}

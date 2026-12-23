// Signed-in admin name + "Đăng xuất" (T-933), shown in the header next to the nav.
'use client';

import { LogOut } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { Button } from '@/components/ui/button';

export function UserChip() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="max-w-[18ch] truncate text-small text-muted" title={user.email}>
        {user.name}
      </span>
      <Button variant="ghost" icon={<LogOut className="size-4" aria-hidden />} onClick={() => void logout()}>
        Đăng xuất
      </Button>
    </div>
  );
}

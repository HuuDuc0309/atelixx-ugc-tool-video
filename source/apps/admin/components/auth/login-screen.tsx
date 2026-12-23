// Admin login screen (T-933): name + ONE button. `?error=forbidden` = the Google account is not an admin.
'use client';

import { useSearchParams } from 'next/navigation';
import { authLoginErrorMessage, safeReturnTo } from '@ugc/core';
import { googleLoginUrl } from '@/lib/auth';
import { Button } from '@/components/ui/button';

export function LoginScreen() {
  const params = useSearchParams();
  const error = authLoginErrorMessage(params.get('error'));
  const returnTo = safeReturnTo(params.get('returnTo'));

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-page-title font-extrabold tracking-tight text-text">
        Quản trị <span className="text-primary">Video Grow</span>
      </h1>
      {error && (
        <p role="alert" className="max-w-[36ch] text-body text-danger">
          {error}
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        onClick={() => {
          window.location.href = googleLoginUrl(returnTo);
        }}
      >
        Đăng nhập bằng Google
      </Button>
    </div>
  );
}

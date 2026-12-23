// Login screen (T-933, contracts/13: tối giản): the product name + ONE button. `?error=` / `?returnTo=` come
// from the api redirect; only a short Vietnamese sentence is ever shown (never a code).
'use client';

import { useSearchParams } from 'next/navigation';
import { CircleAlert } from 'lucide-react';
import { authLoginErrorMessage, safeReturnTo } from '@ugc/core';
import { googleLoginUrl } from '@/lib/auth';
import { Button } from '@/components/ui/button';

// The Google "G" sits on a white disc: its red mark is unreadable on the orange button otherwise.
function GoogleMark() {
  return (
    <span className="flex size-7 items-center justify-center rounded-full bg-white">
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
        <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.7 2.3 2.4 6.6 2.4 12s4.3 9.7 9.6 9.7c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
      </svg>
    </span>
  );
}

export function LoginScreen() {
  const params = useSearchParams();
  const error = authLoginErrorMessage(params.get('error'));
  const returnTo = safeReturnTo(params.get('returnTo'));

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center gap-7 overflow-hidden px-6 pb-[max(1.5rem,var(--safe-bottom))] pt-[max(1.5rem,var(--safe-top))] text-center">
      {/* Soft orange glow behind the name: the only decoration, built from the primary token. */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[38%] size-[28rem] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/15 blur-3xl"
      />
      <h1 className="relative animate-fade-in text-[2.5rem] font-extrabold leading-none tracking-tight text-text sm:text-5xl">
        Video<span className="text-primary">Grow</span>
      </h1>
      {error && (
        <p
          role="alert"
          className="relative flex max-w-[32ch] items-start gap-2 rounded-field border border-danger/30 bg-danger/10 px-4 py-3 text-left text-body text-danger"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          <span>{error}</span>
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        fullWidth
        className="relative max-w-xs"
        icon={<GoogleMark />}
        onClick={() => {
          window.location.href = googleLoginUrl(returnTo);
        }}
      >
        Đăng nhập bằng Google
      </Button>
    </div>
  );
}

import { Suspense } from 'react';
import { LoginScreen } from '@/components/auth/login-screen';

export const metadata = { title: 'Đăng nhập — Video Grow' };

// useSearchParams needs a Suspense boundary for static rendering.
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginScreen />
    </Suspense>
  );
}

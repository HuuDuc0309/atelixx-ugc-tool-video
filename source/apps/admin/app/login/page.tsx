import { Suspense } from 'react';
import { LoginScreen } from '@/components/auth/login-screen';

export const metadata = { title: 'Đăng nhập — Quản trị Video Grow' };

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginScreen />
    </Suspense>
  );
}

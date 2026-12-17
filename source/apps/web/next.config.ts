import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // @ugc/core is a workspace package (ESM, built to dist). Let Next transpile it for the browser.
  transpilePackages: ['@ugc/core'],
  // Lint runs from the repo root (`pnpm lint`), not during `next build`.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;

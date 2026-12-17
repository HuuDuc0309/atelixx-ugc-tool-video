// Public runtime config. `process.env.NEXT_PUBLIC_*` must be referenced literally so Next can
// inline the values into the client bundle at build time.

/** Base URL of the api service (no trailing slash). */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

/** `NEXT_PUBLIC_USE_MOCK=1` → api client + events hook use in-memory mock data (no api needed). */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === '1';

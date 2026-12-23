// Build the AuthService from the api context (T-933). Used by bootstrap and, when a context has none yet
// (unit tests), by `createServer`.
import type { ApiContext } from '../server.js';
import { createGoogleOAuth, type GoogleOAuth } from './google.js';
import { createAuthService, type AuthService } from './service.js';
import { resolveAuthSettings } from './settings.js';

export function buildAuthService(
  ctx: Pick<ApiContext, 'config' | 'logger' | 'repos'>,
  overrides: { google?: GoogleOAuth | null } = {},
): AuthService {
  const { config, logger } = ctx;
  const settings = resolveAuthSettings(config, logger);
  let google: GoogleOAuth | null = overrides.google ?? null;
  if (overrides.google === undefined && config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET && config.GOOGLE_CALLBACK_URL) {
    google = createGoogleOAuth({
      clientId: config.GOOGLE_CLIENT_ID,
      clientSecret: config.GOOGLE_CLIENT_SECRET,
      callbackUrl: config.GOOGLE_CALLBACK_URL,
    });
  }
  if (settings.required && !google) {
    logger.warn({}, 'Google sign-in is not configured (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_CALLBACK_URL): nobody can log in');
  }
  return createAuthService({ repos: ctx.repos, settings, google, logger });
}

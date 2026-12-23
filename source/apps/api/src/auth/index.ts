// Auth module entry (T-933).
export { createAuthGuards, LOGIN_REQUIRED_MESSAGE, type AuthGuards } from './guards.js';
export { createGoogleOAuth, GoogleAuthError, type GoogleOAuth, type GoogleClaims } from './google.js';
export { createOriginGuard } from './origin.js';
export { registerAuthRoutes } from './routes.js';
export { createAuthService, type AuthService, type AuthServiceDeps } from './service.js';
export { resolveAuthSettings, originOf, type AuthSettings } from './settings.js';
export { LOCAL_PRINCIPAL, ownerOf, type AuthPrincipal, type ProjectOwner } from './types.js';
export { buildAuthService } from './build.js';

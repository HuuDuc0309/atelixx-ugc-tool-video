// Test harness for the sign-in tests (T-933): in-memory Mongo collections behind the REAL users/sessions repos,
// a fake Google (RSA key pair for id_tokens + a fetch for the token endpoint) and a Fastify server built with
// createServer. Nothing here talks to Google, Mongo or Redis.
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AppError,
  ProjectSchema,
  type CreditAccount,
  type LedgerEntry,
  type Project,
  type Session,
  type User,
} from '@ugc/core';
import { createSessionsRepo, createUsersRepo, newId, type DbCollections } from '@ugc/db';
import { SignJWT, generateKeyPair, type CryptoKey } from 'jose';
import type { FastifyInstance } from 'fastify';
import { vi } from 'vitest';
import { createServer, type ApiContext } from '../server.js';
import { createWorkspace } from '../workspace/index.js';
import { createAuthService, type AuthService } from './service.js';
import { createGoogleOAuth, type GoogleOAuth } from './google.js';
import { resolveAuthSettings, type AuthSettings } from './settings.js';

export const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
export const CLIENT_SECRET = 'test-client-secret-value';
export const CALLBACK_URL = 'http://localhost:4000/api/auth/google/callback';
export const WEB = 'http://localhost:3000';
export const ADMIN = 'http://localhost:3001';
export const SESSION_SECRET = 'unit-test-session-secret-0123456789abcdef';

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const dup = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 });

function matches(doc: object, query: Record<string, unknown>): boolean {
  return Object.entries(query).every(([key, cond]) => {
    const value = (doc as Record<string, unknown>)[key];
    if (cond && typeof cond === 'object' && '$gt' in (cond as object)) return (value as Date) > (cond as { $gt: Date }).$gt;
    if (cond && typeof cond === 'object' && '$ne' in (cond as object)) return value !== (cond as { $ne: unknown }).$ne;
    return value === cond;
  });
}

export type FakeDb = {
  users: User[];
  accounts: CreditAccount[];
  ledger: LedgerEntry[];
  sessions: Session[];
  projects: Project[];
  collections: DbCollections;
};

export function createFakeDb(): FakeDb {
  const users: User[] = [];
  const accounts: CreditAccount[] = [];
  const ledger: LedgerEntry[] = [];
  const sessions: Session[] = [];
  const projects: Project[] = [];
  const collections = {
    users: {
      async findOne(q: Record<string, unknown>) {
        await tick();
        return users.find((u) => matches(u, q)) ?? null;
      },
      async insertOne(doc: User) {
        await tick();
        if (users.some((u) => u.googleSub === doc.googleSub || u.emailLower === doc.emailLower)) throw dup();
        users.push(doc);
      },
      async updateOne(q: Record<string, unknown>, u: { $set: Partial<User> }) {
        await tick();
        const doc = users.find((d) => matches(d, q));
        if (doc) Object.assign(doc, u.$set);
        return { matchedCount: doc ? 1 : 0 };
      },
    },
    creditAccounts: {
      async updateOne(q: { _id: string }, u: { $setOnInsert: Omit<CreditAccount, '_id'> }) {
        await tick();
        if (accounts.some((a) => a._id === q._id)) return { upsertedCount: 0 };
        accounts.push({ _id: q._id, ...u.$setOnInsert });
        return { upsertedCount: 1 };
      },
      async findOne(q: { _id: string }) {
        return accounts.find((a) => a._id === q._id) ?? null;
      },
    },
    creditLedger: {
      async insertOne(doc: LedgerEntry) {
        ledger.push(doc);
      },
    },
    sessions: {
      async insertOne(doc: Session) {
        sessions.push(doc);
      },
      async findOne(q: Record<string, unknown>) {
        return sessions.find((s) => matches(s, q)) ?? null;
      },
      async deleteOne(q: { _id: string }) {
        const i = sessions.findIndex((s) => s._id === q._id);
        if (i >= 0) sessions.splice(i, 1);
        return { deletedCount: i >= 0 ? 1 : 0 };
      },
      async deleteMany() {
        return { deletedCount: 0 };
      },
    },
  };
  return { users, accounts, ledger, sessions, projects, collections: collections as unknown as DbCollections };
}

/** Repositories used by the routes under test: real users/sessions repos + minimal in-memory projects/credit. */
export function createFakeRepos(db: FakeDb): ApiContext['repos'] {
  const projects = {
    async create(input: { title: string; templateSlug: string; templateVersion: string | null; userId?: string | null; creditAccountId?: string }) {
      const now = new Date();
      const doc = ProjectSchema.parse({
        _id: newId(),
        title: input.title,
        templateSlug: input.templateSlug,
        templateVersion: input.templateVersion,
        status: 'draft',
        inputValues: {},
        note: '',
        referenceImages: [],
        creditAccountId: input.creditAccountId ?? 'default',
        userId: input.userId ?? null,
        activeRunId: null,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      });
      db.projects.push(doc);
      return doc;
    },
    async get(id: string) {
      return db.projects.find((p) => p._id === id) ?? null;
    },
    async getOrThrow(id: string) {
      const project = db.projects.find((p) => p._id === id);
      if (!project) throw new AppError('NOT_FOUND');
      return project;
    },
    async list(opts: { userId?: string; debug?: boolean; limit?: number }) {
      const items = db.projects.filter((p) => (opts.userId === undefined ? true : p.userId === opts.userId));
      return { items: items.slice(0, opts.limit ?? 20), nextCursor: null };
    },
  };
  return {
    users: createUsersRepo(db.collections),
    sessions: createSessionsRepo(db.collections),
    projects,
    messages: { listByProject: async () => [] },
    runs: { latestForProject: async () => null },
    generations: { latestForProject: async () => null },
    events: { lastSeq: async () => 0, listAfter: async () => [] },
    credit: {
      async getBalance(accountId: string) {
        const account = db.accounts.find((a) => a._id === accountId);
        if (!account) throw new AppError('NOT_FOUND');
        return account.balance;
      },
    },
  } as unknown as ApiContext['repos'];
}

// --- fake Google ------------------------------------------------------------------------

export type IdTokenOptions = {
  sub?: string;
  email?: string;
  emailVerified?: boolean | string;
  name?: string;
  picture?: string;
  nonce: string;
  audience?: string;
  issuer?: string;
  /** seconds from now; negative = already expired */
  expiresInSec?: number;
  key?: CryptoKey;
};

export type FakeGoogle = {
  oauth: GoogleOAuth;
  /** Sign an id_token like Google would. */
  idToken(options: IdTokenOptions): Promise<string>;
  /** What the next token-endpoint call answers: an id_token string, or a Response status to fail with. */
  respondWith(next: { idToken: string } | { status: number; error?: string }): void;
  tokenCalls: { url: string; body: URLSearchParams }[];
  /** A second, unrelated key (tokens signed with it must be rejected). */
  foreignKey: CryptoKey;
};

export async function createFakeGoogle(): Promise<FakeGoogle> {
  const pair = await generateKeyPair('RS256');
  const foreign = await generateKeyPair('RS256');
  let next: { idToken: string } | { status: number; error?: string } = { status: 500 };
  const tokenCalls: FakeGoogle['tokenCalls'] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    tokenCalls.push({ url: String(input), body: new URLSearchParams(String(init?.body ?? '')) });
    if ('idToken' in next) {
      return new Response(JSON.stringify({ access_token: 'at', id_token: next.idToken }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: next.error ?? 'invalid_grant' }), { status: next.status });
  };
  const oauth = createGoogleOAuth({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    callbackUrl: CALLBACK_URL,
    fetchImpl,
    getKey: async () => pair.publicKey,
  });
  return {
    oauth,
    foreignKey: foreign.privateKey,
    tokenCalls,
    respondWith(value) {
      next = value;
    },
    async idToken(o) {
      const jwt = new SignJWT({
        email: o.email ?? 'mai@example.com',
        email_verified: o.emailVerified ?? true,
        name: o.name ?? 'Mai Nguyen',
        picture: o.picture ?? 'https://lh3.googleusercontent.com/a/photo',
        nonce: o.nonce,
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setSubject(o.sub ?? 'google-sub-1')
        .setIssuer(o.issuer ?? 'https://accounts.google.com')
        .setAudience(o.audience ?? CLIENT_ID)
        .setIssuedAt()
        .setExpirationTime(Math.floor(Date.now() / 1000) + (o.expiresInSec ?? 3600));
      return jwt.sign(o.key ?? pair.privateKey);
    },
  };
}

// --- server -----------------------------------------------------------------------------

export type Harness = {
  app: FastifyInstance;
  db: FakeDb;
  google: FakeGoogle;
  auth: AuthService;
  settings: AuthSettings;
  logs: { level: string; args: unknown[] }[];
  clock: { now: Date };
  redisCounts: Map<string, number>;
  close(): Promise<void>;
};

export const TEMPLATE = {
  slug: 'counter-promo',
  name: 'Video giới thiệu tại quầy',
  description: 'Mẫu thử.',
  enabled: true,
  order: 1,
  inputSchema: {
    textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60 }],
    imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 0, max: 2 }],
  },
  video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
};

export async function createHarness(
  opts: {
    config?: Record<string, unknown>;
    adminEmails?: string[];
    google?: 'configured' | 'missing';
    cookieSecure?: boolean;
  } = {},
): Promise<Harness> {
  const db = createFakeDb();
  const repos = createFakeRepos(db);
  const google = await createFakeGoogle();
  const logs: Harness['logs'] = [];
  const log = (level: string) => (...args: unknown[]) => {
    logs.push({ level, args });
  };
  const logger = { info: log('info'), warn: log('warn'), error: log('error'), debug: log('debug'), fatal: log('fatal'), child: vi.fn() };
  const config = {
    NODE_ENV: 'development',
    WEB_ORIGIN: WEB,
    ADMIN_ORIGIN: ADMIN,
    SERVICE_TOKEN: 'internal-token',
    SESSION_SECRET,
    SESSION_TTL_DAYS: 14,
    NEW_USER_CREDIT: 5000,
    ADMIN_EMAILS: opts.adminEmails ?? ['boss@example.com'],
    COOKIE_SECURE: opts.cookieSecure ?? false,
    AUTH_REQUIRED: true,
    ...(opts.config ?? {}),
  };
  const clock = { now: new Date() };
  const settings = resolveAuthSettings(config as never, logger as never);
  const auth = createAuthService({
    repos: repos as never,
    settings,
    google: opts.google === 'missing' ? null : google.oauth,
    logger: logger as never,
    now: () => clock.now,
  });

  const redisCounts = new Map<string, number>();
  const redis = {
    ping: async () => 'PONG',
    incr: async (key: string) => {
      const n = (redisCounts.get(key) ?? 0) + 1;
      redisCounts.set(key, n);
      return n;
    },
    expire: async () => 1,
    ttl: async () => 30,
  };

  const root = await mkdtemp(join(tmpdir(), 'ugc-auth-'));
  await mkdir(join(root, 'templates', TEMPLATE.slug), { recursive: true });
  await writeFile(join(root, 'templates', TEMPLATE.slug, 'template.json'), JSON.stringify(TEMPLATE));

  const ctx = {
    config,
    logger,
    db: { command: async () => ({ ok: 1 }) },
    redis,
    repos,
    storage: {},
    workspace: createWorkspace(root),
    queues: { agentRun: { add: vi.fn().mockResolvedValue(undefined) }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
    auth,
  } as unknown as ApiContext;
  const app = createServer(ctx);
  await app.ready();
  return {
    app,
    db,
    google,
    auth,
    settings,
    logs,
    clock,
    redisCounts,
    async close() {
      await app.close();
      await rm(root, { recursive: true, force: true });
    },
  };
}

// --- helpers for driving the flow --------------------------------------------------------

export type SetCookie = { name: string; value: string; raw: string; attrs: string[] };

export function setCookies(res: { headers: Record<string, unknown> }): SetCookie[] {
  const header = res.headers['set-cookie'];
  const list = Array.isArray(header) ? (header as string[]) : typeof header === 'string' ? [header] : [];
  return list.map((raw) => {
    const [pair = '', ...attrs] = raw.split(';').map((s) => s.trim());
    const eq = pair.indexOf('=');
    return { name: pair.slice(0, eq), value: pair.slice(eq + 1), raw, attrs };
  });
}

export function cookieHeader(...cookies: SetCookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

export type StartedLogin = { location: URL; oauthCookie: SetCookie; state: string; nonce: string; challenge: string };

/** `GET /api/auth/google` → what the browser would carry to Google and back. */
export async function startLogin(h: Harness, query: string): Promise<StartedLogin> {
  const res = await h.app.inject({ method: 'GET', url: `/api/auth/google${query}` });
  if (res.statusCode !== 302) throw new Error(`expected 302, got ${res.statusCode}: ${res.body}`);
  const location = new URL(String(res.headers.location));
  const oauthCookie = setCookies(res).find((c) => c.name === 'ugc_oauth');
  if (!oauthCookie) throw new Error('no oauth cookie');
  const payload = JSON.parse(Buffer.from(oauthCookie.value.split('.')[0]!, 'base64url').toString('utf8')) as { n: string };
  return {
    location,
    oauthCookie,
    state: location.searchParams.get('state')!,
    nonce: payload.n,
    challenge: location.searchParams.get('code_challenge')!,
  };
}

export type LoginResult = { status: number; location: string; cookies: SetCookie[] };

/** Run a whole sign-in as a browser would: start → Google answers → callback. */
export async function signIn(
  h: Harness,
  options: { app?: 'web' | 'admin'; returnTo?: string; id?: Partial<IdTokenOptions>; callbackQuery?: (s: StartedLogin) => string } = {},
): Promise<LoginResult & { started: StartedLogin }> {
  const app = options.app ?? 'web';
  const started = await startLogin(h, `?app=${app}${options.returnTo ? `&returnTo=${encodeURIComponent(options.returnTo)}` : ''}`);
  h.google.respondWith({ idToken: await h.google.idToken({ nonce: started.nonce, ...(options.id ?? {}) }) });
  const query = options.callbackQuery ? options.callbackQuery(started) : `?code=auth-code-123&state=${encodeURIComponent(started.state)}`;
  const res = await h.app.inject({
    method: 'GET',
    url: `/api/auth/google/callback${query}`,
    headers: { cookie: cookieHeader(started.oauthCookie) },
  });
  return { started, status: res.statusCode, location: String(res.headers.location ?? ''), cookies: setCookies(res) };
}

/** PKCE: the challenge Google received must be SHA-256 of the verifier the callback sends. */
export function sha256Base64Url(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

import fs from 'node:fs';
import path from 'node:path';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createAuthMemoryDb, type MemoryCollection } from './authMemoryDb.js';

/**
 * Isolated E2E-only auth backend.
 *
 * Safety invariants (enforced before any server module is imported):
 *  - cwd must be the tests directory (which contains no .env), so dotenv.config()
 *    inside server/src/config/env.ts cannot read project/server production env files.
 *  - Every credential/DB/secret env var is overwritten with E2E-only sentinels.
 *  - The real production database connector (connectDatabase) is never called;
 *    the real Express app is wired to a disposable in-memory DB instead.
 *  - The server binds to loopback only and is never used by the app at runtime.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAFE_CWD = path.resolve(HERE, '..');

function normalizePath(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

if (normalizePath(process.cwd()) !== normalizePath(SAFE_CWD)) {
  throw new Error(
    `Refusing to start isolated E2E auth server from an unsafe cwd (${process.cwd()}). ` +
      `Run it with cwd set to ${SAFE_CWD} so dotenv cannot load a project .env file.`
  );
}
if (fs.existsSync(path.resolve(process.cwd(), '.env'))) {
  throw new Error('Refusing to start isolated E2E auth server: tests/.env exists.');
}

const E2E_HOST = '127.0.0.1';
const E2E_PORT = 4181;
const E2E_FRONTEND_ORIGIN = 'http://127.0.0.1:4182';
const DISABLED_MONGO_URI = 'mongodb://127.0.0.1:1/cadence_e2e_memory_only';
const E2E_ACCESS_SECRET = 'cadence-e2e-access-secret-not-for-production-01';
const E2E_REFRESH_SECRET = 'cadence-e2e-refresh-secret-not-for-production-02';

process.env.NODE_ENV = 'test';
process.env.PORT = String(E2E_PORT);
process.env.CORS_ORIGIN = E2E_FRONTEND_ORIGIN;
process.env.MONGODB_URI = DISABLED_MONGO_URI;
process.env.MONGODB_DB_NAME = 'cadence_e2e_memory_only';
process.env.JWT_ACCESS_SECRET = E2E_ACCESS_SECRET;
process.env.JWT_REFRESH_SECRET = E2E_REFRESH_SECRET;
process.env.JWT_ACCESS_TTL = '15m';
process.env.JWT_REFRESH_TTL_DAYS = '7';
process.env.YOUTUBE_CACHE_TTL_MS = '300000';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.YOUTUBE_API_KEY;

const [{ createApp }, { env }, { setDatabaseForTesting }, { initSocketServer }, { authRateLimiter }, crypto] =
  await Promise.all([
    import('../../server/src/app.js'),
    import('../../server/src/config/env.js'),
    import('../../server/src/database/mongo.js'),
    import('../../server/src/realtime/socketServer.js'),
    import('../../server/src/middleware/rateLimit.js'),
    import('../../server/src/utils/crypto.js'),
  ]);

if (
  env.NODE_ENV !== 'test' ||
  env.PORT !== E2E_PORT ||
  env.MONGODB_URI !== DISABLED_MONGO_URI ||
  env.MONGODB_DB_NAME !== 'cadence_e2e_memory_only' ||
  env.CORS_ORIGIN !== E2E_FRONTEND_ORIGIN ||
  env.SUPABASE_URL !== undefined ||
  env.SUPABASE_SERVICE_ROLE_KEY !== undefined ||
  env.YOUTUBE_API_KEY !== undefined ||
  env.JWT_ACCESS_SECRET !== E2E_ACCESS_SECRET ||
  env.JWT_REFRESH_SECRET !== E2E_REFRESH_SECRET
) {
  throw new Error('Isolated E2E auth server refused to start: environment was not isolated.');
}

const memoryDb = createAuthMemoryDb();
setDatabaseForTesting(
  memoryDb as unknown as Parameters<typeof setDatabaseForTesting>[0]
);

const app = createApp();
const RATE_LIMIT_KEYS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

function resetRateLimiters(): void {
  const limiter = authRateLimiter as unknown as { resetKey?: (key: string) => void };
  if (typeof limiter.resetKey !== 'function') {
    throw new Error('Auth rate limiter does not expose resetKey().');
  }
  for (const key of RATE_LIMIT_KEYS) {
    limiter.resetKey(key);
  }
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buffer.length;
    if (totalBytes > 16 * 1024) {
      throw new Error('Request body too large.');
    }
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
}

function usersCollection(): MemoryCollection {
  return memoryDb.collection('users');
}

async function handleTestControl(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string
): Promise<void> {
  if (req.method === 'GET' && pathname === '/__e2e__/health') {
    sendJson(res, 200, {
      ok: true,
      isolated: true,
      mode: 'isolated-auth-e2e',
      nodeEnv: env.NODE_ENV,
      database: 'in-memory',
      host: E2E_HOST,
      port: E2E_PORT,
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/__e2e__/reset') {
    memoryDb.reset();
    resetRateLimiters();
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'POST' && pathname === '/__e2e__/password-reset-token') {
    const body = await readJsonBody(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email) {
      sendJson(res, 400, { error: 'invalid_email' });
      return;
    }

    const users = usersCollection();
    const user = await users.findOne({ emailNormalized: email });
    if (!user) {
      sendJson(res, 404, { error: 'user_not_found' });
      return;
    }

    const existingReset = user.passwordResetToken;
    if (typeof existingReset !== 'object' || existingReset === null) {
      sendJson(res, 409, { error: 'no_reset_requested' });
      return;
    }

    // Controlled email-delivery test double: the real forgot-password endpoint
    // already stored a hashed token; we issue a known raw token whose hash
    // replaces it so the UI/API reset flow can be exercised without email.
    const token = crypto.generateOpaqueToken(32);
    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetToken: {
            ...(existingReset as Record<string, unknown>),
            tokenHash: crypto.hashToken(token),
          },
        },
      }
    );
    sendJson(res, 200, { token });
    return;
  }

  if (req.method === 'POST' && pathname === '/__e2e__/expire-password-reset') {
    const body = await readJsonBody(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email) {
      sendJson(res, 400, { error: 'invalid_email' });
      return;
    }

    const users = usersCollection();
    const user = await users.findOne({ emailNormalized: email });
    const existingReset = user?.passwordResetToken;
    if (!user || typeof existingReset !== 'object' || existingReset === null) {
      sendJson(res, 404, { error: 'no_reset_requested' });
      return;
    }

    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetToken: {
            ...(existingReset as Record<string, unknown>),
            expiresAt: new Date(Date.now() - 60_000).toISOString(),
          },
        },
      }
    );
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: 'not_found' });
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const url = new URL(req.url ?? '/', `http://${E2E_HOST}:${E2E_PORT}`);
    if (url.pathname.startsWith('/__e2e__/')) {
      await handleTestControl(req, res, url.pathname);
      return;
    }
    app(req, res);
  } catch (error) {
    if (!res.headersSent) {
      sendJson(res, 500, {
        error: 'e2e_server_error',
        message: error instanceof Error ? error.message : 'Unknown E2E server error.',
      });
    } else {
      res.end();
    }
  }
}

const httpServer = createServer((req, res) => {
  void handleRequest(req, res);
});
initSocketServer(httpServer as unknown as Server);

httpServer.listen(E2E_PORT, E2E_HOST, () => {
  console.log(`[auth-e2e] isolated backend listening on http://${E2E_HOST}:${E2E_PORT}`);
});

let shuttingDown = false;
function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

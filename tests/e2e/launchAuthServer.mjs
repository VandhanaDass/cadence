import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * E2E-only launcher for the isolated auth backend.
 *
 * The parent Playwright process may inherit production credentials from the
 * developer shell (MONGODB_URI, SUPABASE_*, JWT_*, etc.). This launcher never
 * forwards them: only benign OS/runtime variables are copied to the child, and
 * authServer.ts injects its own test-only sentinel configuration before any
 * server module is imported.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = path.resolve(HERE, '..');
const CADENCE_ROOT = path.resolve(TESTS_DIR, '..');
const TSX_CLI = path.resolve(CADENCE_ROOT, 'server', 'node_modules', 'tsx', 'dist', 'cli.mjs');
const SERVER_ENTRY = path.resolve(HERE, 'authServer.ts');

const ALLOWED_ENV_KEYS = [
  'PATH',
  'Path',
  'PATHEXT',
  'Pathext',
  'SystemRoot',
  'SYSTEMROOT',
  'windir',
  'WINDIR',
  'COMSPEC',
  'ComSpec',
  'TEMP',
  'TMP',
  'TMPDIR',
  'USERPROFILE',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramData',
  'PROGRAMDATA',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'CommonProgramFiles',
  'CommonProgramFiles(x86)',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'PROCESSOR_IDENTIFIER',
  'OS',
  'SESSIONNAME',
];

const childEnv = { NODE_ENV: 'test' };
for (const key of ALLOWED_ENV_KEYS) {
  const value = process.env[key];
  if (typeof value === 'string') {
    childEnv[key] = value;
  }
}

const child = spawn(process.execPath, [TSX_CLI, SERVER_ENTRY], {
  cwd: TESTS_DIR,
  env: childEnv,
  stdio: 'inherit',
  windowsHide: true,
});

let forwardingSignal = false;

function forwardSignal(signal) {
  if (forwardingSignal) return;
  forwardingSignal = true;
  if (child.exitCode === null) {
    child.kill(signal);
  }
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));
process.on('exit', () => {
  if (child.exitCode === null) {
    child.kill();
  }
});

child.on('error', (error) => {
  console.error(`[auth-e2e] failed to launch isolated backend: ${error.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (forwardingSignal) {
    process.exit(0);
  }
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});

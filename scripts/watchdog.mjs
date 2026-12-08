#!/usr/bin/env node
/**
 * OblivionOS 24/7 Auto-Restart Watchdog
 * Runs OblivionOS in a single lightweight process and automatically restarts it
 * with safe backoff if it ever exits unexpectedly. Zero external dependencies.
 */
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const headless = process.argv.includes('--headless') || process.env.HEADLESS === '1';

let restarts = 0;
let stopping = false;
let child = null;

function launch() {
  if (stopping) return;
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    HEADLESS: headless ? '1' : '0'
  };

  console.log(`[OblivionOS Watchdog] Starting system (${headless ? 'headless 24/7' : '24/7 web + runtime'})...`);
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  child = spawn(npxBin, ['tsx', 'server.ts'], {
    cwd: rootDir,
    env,
    stdio: 'inherit'
  });

  const startedAt = Date.now();

  child.on('exit', (code, signal) => {
    if (stopping) return;
    const ranMs = Date.now() - startedAt;
    if (ranMs > 30_000) {
      restarts = 0; // Reset backoff after stable run
    } else {
      restarts += 1;
    }
    const delayMs = Math.min(30_000, 1500 * Math.pow(2, Math.min(restarts, 4)));
    console.log(
      `[OblivionOS Watchdog] Process exited (code=${code}, signal=${signal}). Restarting in ${Math.round(delayMs / 1000)}s...`
    );
    setTimeout(launch, delayMs);
  });
}

function shutdown() {
  stopping = true;
  if (child && !child.killed) {
    child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

launch();

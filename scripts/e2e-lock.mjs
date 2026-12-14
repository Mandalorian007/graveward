#!/usr/bin/env node
// One browser run at a time on this machine, across every checkout and worktree.
//
// Why: seven lanes share one machine. Two Playwright runs at once starve each other's frames,
// the game clock slows, tests fail for the machine and not for the branch, and the reruns add
// more load (Hearthwild measured three suites at once at load 20, 62 browser processes).
//
// How: a lock file in the system temp folder holding the run's pid, its checkout, its command
// and when it began. `playwright.config.ts` takes it synchronously when it loads in the main
// Playwright process, before the web servers start, so the build, the servers and the browsers
// all run inside the turn. A run that finds the lock held by a live process waits in the queue
// and says who it is waiting for every 30 s. A lock is stale, and is taken over, when its
// holder is dead, when it is older than the stale limit, or when it cannot be read and is more
// than 10 s old (a half-written file). The lock is released when the process exits, however
// it exits; a SIGKILLed holder leaves a file whose pid is dead, which the next run takes over.
//
//   node scripts/e2e-lock.mjs status        who holds the lock, and for how long
//   node scripts/e2e-lock.mjs run -- <cmd>  wait for a turn, run <cmd> inside it, release
//
// Environment:
//   E2E_LOCK_FILE          the lock file (default <tmpdir>/graveward-e2e.lock)
//   E2E_LOCK_WAIT_MINUTES  the longest a run waits for its turn (default 40)
//   E2E_LOCK_STALE_MINUTES a held lock older than this is stale (default 45)
//   E2E_LOCK_OWNER         a pid whose lock counts as ours (set by `run` and the gate for the
//                          Playwright child they start)
//   E2E_NO_LOCK=1          skip the lock (CI, where the machine is the run's own)
import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {{ pid: number; checkout: string; since: number; cmd: string }} Holder */

export const LOCK_FILE = process.env.E2E_LOCK_FILE || resolve(tmpdir(), 'graveward-e2e.lock');

const minutesEnv = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const WAIT_MINUTES = minutesEnv('E2E_LOCK_WAIT_MINUTES', 40);
export const STALE_MINUTES = minutesEnv('E2E_LOCK_STALE_MINUTES', 45);
const HALF_WRITTEN_MS = 10_000;

/**
 * The holder written in `file`, or null when there is none or it cannot be read.
 * @param {string} file
 * @returns {Holder | null}
 */
export function readHolder(file = LOCK_FILE) {
  try {
    const h = JSON.parse(readFileSync(file, 'utf8'));
    return h && typeof h.pid === 'number' && typeof h.since === 'number' ? h : null;
  } catch {
    return null;
  }
}

/**
 * True when a process with this pid exists (ours to signal or not).
 * @param {number} pid
 */
export function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return /** @type {NodeJS.ErrnoException} */ (err).code !== 'ESRCH';
  }
}

/** Pids whose lock counts as this process's own: itself and the parent that queued for it. */
function ownPids(pid) {
  const owner = Number(process.env.E2E_LOCK_OWNER);
  return Number.isInteger(owner) && owner > 0 ? [pid, owner] : [pid];
}

/**
 * Why the lock in `file` may be taken over, or null when its holder is live and in time.
 * @param {string} file
 * @param {{ now?: number; staleMs?: number; isAlive?: (pid: number) => boolean }} [opts]
 * @returns {string | null}
 */
export function staleReason(file = LOCK_FILE, opts = {}) {
  const now = opts.now ?? Date.now();
  const staleMs = opts.staleMs ?? STALE_MINUTES * 60_000;
  const isAlive = opts.isAlive ?? alive;
  const h = readHolder(file);
  if (!h) {
    let age = Number.POSITIVE_INFINITY;
    try {
      age = now - statSync(file).mtimeMs;
    } catch {
      return 'gone';
    }
    return age > HALF_WRITTEN_MS ? 'unreadable' : null;
  }
  if (!isAlive(h.pid)) return `holder pid ${h.pid} is dead`;
  if (now - h.since > staleMs)
    return `held for ${((now - h.since) / 60_000).toFixed(1)} min (over the ${(staleMs / 60_000).toFixed(0)} min stale limit)`;
  return null;
}

/**
 * Take the lock if it is free, ours already, or stale. Returns null when this process holds
 * it, else the live holder in the way.
 * @param {{ file?: string; pid?: number; checkout?: string; cmd?: string; now?: number;
 *   staleMs?: number; isAlive?: (pid: number) => boolean }} [opts]
 * @returns {Holder | null}
 */
export function tryTake(opts = {}) {
  const file = opts.file ?? LOCK_FILE;
  const pid = opts.pid ?? process.pid;
  const mine = ownPids(pid);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const fd = openSync(file, 'wx');
      const holder = {
        pid,
        checkout: opts.checkout ?? basename(process.cwd()),
        since: opts.now ?? Date.now(),
        cmd: opts.cmd ?? process.argv.slice(1).join(' ').slice(0, 200),
      };
      writeSync(fd, JSON.stringify(holder));
      closeSync(fd);
      return null;
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'EEXIST') throw err;
    }
    const h = readHolder(file);
    if (h && mine.includes(h.pid)) return null;
    const why = staleReason(file, opts);
    if (!why) {
      if (h) return h;
      continue; // Being written right now: look again.
    }
    if (why !== 'gone') console.log(`e2e-lock: taking over a stale lock (${why}).`);
    try {
      unlinkSync(file);
    } catch {
      // Another run cleared it first.
    }
  }
  return readHolder(file) ?? { pid: -1, checkout: '?', since: Date.now(), cmd: '?' };
}

/**
 * Give the lock back, if this process holds it.
 * @param {string} [file]
 * @param {number} [pid]
 */
export function release(file = LOCK_FILE, pid = process.pid) {
  if (readHolder(file)?.pid !== pid) return;
  try {
    unlinkSync(file);
  } catch {
    // Already gone.
  }
}

const mins = (ms) => `${(ms / 60_000).toFixed(1)} min`;
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitingLine(h, waited) {
  return (
    `e2e-lock: waiting for a turn at the browser; pid ${h.pid} (${h.checkout}: ${h.cmd}) has ` +
    `held it for ${mins(Date.now() - h.since)}. Waited ${mins(waited)} of at most ${WAIT_MINUTES} min.`
  );
}

function timeoutError(h, waited) {
  return new Error(
    `e2e-lock: waited ${mins(waited)} for a turn at the browser; pid ${h.pid} (${h.checkout}) ` +
      `still holds ${LOCK_FILE}. Wait for it, or stop that run if it is yours. Never run beside ` +
      'it: both results would be worthless.',
  );
}

let releaseOnExit = false;
function holdUntilExit() {
  if (releaseOnExit) return;
  releaseOnExit = true;
  process.on('exit', () => release());
}

/**
 * Wait (blocking) for this process's turn, then hold the lock until the process exits. For
 * `playwright.config.ts`, which Playwright loads synchronously.
 */
export function takeTurnSync() {
  if (process.env.E2E_NO_LOCK) return;
  const t0 = Date.now();
  let said = 0;
  for (;;) {
    const h = tryTake();
    if (!h) break;
    const waited = Date.now() - t0;
    if (waited > WAIT_MINUTES * 60_000) throw timeoutError(h, waited);
    if (said === 0 || Date.now() - said >= 30_000) {
      said = Date.now();
      console.log(waitingLine(h, waited));
    }
    sleepSync(2000);
  }
  if (said) console.log(`e2e-lock: our turn, after ${mins(Date.now() - t0)}.`);
  holdUntilExit();
}

/** The same, without blocking the event loop (the gate and `run`). */
export async function takeTurn() {
  if (process.env.E2E_NO_LOCK) return;
  const t0 = Date.now();
  let said = 0;
  for (;;) {
    const h = tryTake();
    if (!h) break;
    const waited = Date.now() - t0;
    if (waited > WAIT_MINUTES * 60_000) throw timeoutError(h, waited);
    if (said === 0 || Date.now() - said >= 30_000) {
      said = Date.now();
      console.log(waitingLine(h, waited));
    }
    await sleep(2000);
  }
  if (said) console.log(`e2e-lock: our turn, after ${mins(Date.now() - t0)}.`);
  holdUntilExit();
}

/**
 * Run `cmd` inside a turn: its environment carries `E2E_LOCK_OWNER`, so a Playwright config
 * it loads counts this lock as its own. Resolves with the command's exit code.
 * @param {string} cmd
 * @param {string[]} args
 * @param {Record<string, string>} [env]
 */
export async function runLocked(cmd, args, env = {}) {
  await takeTurn();
  return new Promise((done) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      env: { ...process.env, ...env, E2E_LOCK_OWNER: String(process.pid) },
    });
    const forward = (sig) => () => child.kill(sig);
    const onInt = forward('SIGINT');
    const onTerm = forward('SIGTERM');
    process.on('SIGINT', onInt);
    process.on('SIGTERM', onTerm);
    child.on('close', (code) => {
      process.off('SIGINT', onInt);
      process.off('SIGTERM', onTerm);
      release();
      done(code ?? 1);
    });
  });
}

// ---------------------------------------------------------------------------------- CLI ----

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [verb, ...rest] = process.argv.slice(2);
  if (verb === 'status') {
    const h = readHolder();
    if (!h) console.log(`e2e-lock: free (${LOCK_FILE})`);
    else {
      const why = staleReason();
      console.log(
        `e2e-lock: held by pid ${h.pid} (${h.checkout}: ${h.cmd}) for ${mins(Date.now() - h.since)}` +
          (why ? `; stale: ${why}` : ''),
      );
    }
  } else if (verb === 'run') {
    const argv = rest[0] === '--' ? rest.slice(1) : rest;
    if (argv.length === 0) {
      console.error('usage: node scripts/e2e-lock.mjs run -- <command> [args…]');
      process.exit(2);
    }
    runLocked(argv[0], argv.slice(1)).then(
      (code) => process.exit(code),
      (err) => {
        console.error(err instanceof Error ? err.message : err);
        process.exit(1);
      },
    );
  } else {
    console.error('usage: node scripts/e2e-lock.mjs status | run -- <command> [args…]');
    process.exit(2);
  }
}

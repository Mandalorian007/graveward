#!/usr/bin/env node
// `pnpm gate`: everything a branch must pass before it merges, in one command.
//
//   1. build   pnpm build (typecheck, vite build, check-dist)
//   2. check   pnpm check (typecheck, lint, boundaries, public, unit tests)
//   3. e2e     the Playwright suite against that build, inside the machine-wide e2e lock
//
// It stops at the first failure. The e2e step queues for the lock before it starts (so the
// queue wait is not counted against the suite) and reuses the build from step 1.
// Extra arguments go to Playwright: `pnpm gate tests/e2e/boot.spec.ts`.
import { spawnSync } from 'node:child_process';
import { runLocked } from './e2e-lock.mjs';

const extra = process.argv.slice(2);
const results = [];

function step(name, cmd, args, env = {}) {
  const t0 = Date.now();
  console.log(`\ngate: ${name} (${[cmd, ...args].join(' ')})`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  const ok = r.status === 0;
  results.push({ name, ok, s: (Date.now() - t0) / 1000 });
  return ok;
}

function summary() {
  console.log('\ngate summary');
  for (const r of results)
    console.log(`  ${r.ok ? 'pass' : 'FAIL'}  ${r.name}  ${r.s.toFixed(0)} s`);
  const ok = results.every((r) => r.ok);
  console.log(ok ? 'gate: green' : 'gate: red');
  process.exit(ok ? 0 : 1);
}

if (!step('build', 'pnpm', ['build'])) summary();
if (!step('check', 'pnpm', ['check'])) summary();

const t0 = Date.now();
console.log('\ngate: e2e (inside the e2e lock)');
const code = await runLocked('pnpm', ['exec', 'playwright', 'test', ...extra], {
  E2E_SKIP_BUILD: '1',
});
results.push({ name: 'e2e', ok: code === 0, s: (Date.now() - t0) / 1000 });
summary();

/**
 * E2E server ports, shared by playwright.config.ts and the specs. Always inside 5300-5399.
 *
 * Several checkouts (agent worktrees) may run `pnpm test:e2e` at once, and
 * `reuseExistingServer` would silently test whichever build already holds a port. So each run
 * picks its own offset: `E2E_PORT_OFFSET` if set (used as given), else a start offset (0 for the
 * main checkout, a stable hash of the root path for a git worktree) moved along to the first
 * offset whose two ports are free. The choice is written back to `process.env.E2E_PORT_OFFSET`
 * so Playwright workers and the webServer commands, which inherit the environment, agree.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Base ports at offset 0: vite preview, vite dev. Offsets step by 2: 0, 2, … 98. */
const BASES = [5300, 5301] as const;
const SLOTS = 50;
const WORKTREES = '/.claude/worktrees/';

const slot = (key: string): number =>
  (createHash('sha1').update(key).digest().readUInt16BE(0) % SLOTS) * 2;

/** 0 for the main checkout; a stable hash of the worktree root for a git worktree. */
function startOffset(cwd: string): number {
  const i = cwd.indexOf(WORKTREES);
  if (i >= 0) {
    const name = cwd.slice(i + WORKTREES.length).split('/')[0];
    return slot(`${cwd.slice(0, i)}${WORKTREES}${name}`);
  }
  for (let dir = cwd; ; dir = dirname(dir)) {
    const git = join(dir, '.git');
    if (existsSync(git)) return statSync(git).isFile() ? slot(dir) : 0;
    if (dirname(dir) === dir) return 0;
  }
}

/**
 * Runs in a child process (Playwright loads its config synchronously). A port is free when
 * nothing answers on 127.0.0.1 or ::1 and a bind on 127.0.0.1 succeeds. Prints the first offset
 * whose ports are all free, or the first candidate if none is (the webServer then reports it).
 */
const PROBE = `
const net = require('node:net');
const [bases, offsets] = JSON.parse(process.argv[1]);
const connects = (host, port) => new Promise((done) => {
  const s = net.connect({ host, port });
  const end = (v) => { s.destroy(); done(v); };
  s.setTimeout(300, () => end(false));
  s.once('connect', () => end(true));
  s.once('error', () => end(false));
});
const binds = (port) => new Promise((done) => {
  const srv = net.createServer();
  srv.once('error', () => done(false));
  srv.listen({ host: '127.0.0.1', port, exclusive: true }, () => srv.close(() => done(true)));
});
const free = async (port) =>
  !(await connects('127.0.0.1', port)) && !(await connects('::1', port)) && (await binds(port));
(async () => {
  for (const o of offsets) {
    let ok = true;
    for (const b of bases) if (!(await free(b + o))) { ok = false; break; }
    if (ok) { process.stdout.write(String(o)); return; }
  }
  process.stdout.write(String(offsets[0]));
})();
`;

function chooseOffset(): number {
  const given = process.env.E2E_PORT_OFFSET;
  if (given !== undefined && given !== '') return Number(given);
  const start = startOffset(process.cwd());
  const offsets = Array.from({ length: SLOTS }, (_, k) => (start + k * 2) % (SLOTS * 2));
  let chosen = start;
  try {
    const out = execFileSync(process.execPath, ['-e', PROBE, JSON.stringify([BASES, offsets])], {
      encoding: 'utf8',
      timeout: 20_000,
    }).trim();
    if (out !== '' && Number.isInteger(Number(out))) chosen = Number(out);
  } catch {
    // The probe could not run: keep the start offset.
  }
  console.log(
    `e2e ports: E2E_PORT_OFFSET=${chosen} (preview ${BASES[0] + chosen}, dev ${BASES[1] + chosen})`,
  );
  process.env.E2E_PORT_OFFSET = String(chosen);
  return chosen;
}

export const PORT_OFFSET = chooseOffset();
export const PREVIEW_PORT = BASES[0] + PORT_OFFSET;
export const DEV_PORT = BASES[1] + PORT_OFFSET;

/** The production build (vite preview): what players get. Dev routes are inert here. */
export const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}/`;
/** The dev server: dev routes (`?scene=`, `?bot=1`) and `window.__gw` work here. */
export const DEV_URL = `http://127.0.0.1:${DEV_PORT}/`;

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

/** The short commit this build is made from: CI's `GITHUB_SHA`, else git, else "dev". */
function commit(): string {
  const sha = process.env.GITHUB_SHA;
  if (sha && /^[0-9a-f]{7,40}$/i.test(sha)) return sha.slice(0, 7).toLowerCase();
  try {
    const out = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (/^[0-9a-f]{7,40}$/.test(out)) return out;
  } catch {
    // No git here (a source archive): the build still works.
  }
  return 'dev';
}

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  version: string;
};
const APP_COMMIT = commit();
/** "0.1.0+abc1234": package.json version, then the short commit. Typed in globals.d.ts. */
const APP_VERSION = `${version}+${APP_COMMIT}`;

// GitHub Pages serves the game from a sub-path (/graveward/): every asset URL must be
// relative (base: './').
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_COMMIT__: JSON.stringify(APP_COMMIT),
  },
  resolve: {
    alias: {
      '@game': fileURLToPath(new URL('./games/graveward', import.meta.url)),
    },
  },
  server: {
    watch: { ignored: ['**/.claude/**', '**/test-results/**', '**/docs/**', '**/dist/**'] },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 4096,
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Three scripts, fetched in parallel, none of them imported late:
          //  engine  over half the code; changes only when the dependency is bumped, so a
          //          returning player keeps it cached across game releases;
          //  rules   the sims and the data tables (they import nothing outside themselves);
          //  index   the scenes, art and UI.
          groups: [
            { name: 'engine', test: /node_modules[\\/]@thunderclap-engine[\\/]/ },
            { name: 'rules', test: /games[\\/]graveward[\\/](?:rules|content)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    include: ['games/**/*.test.ts', 'tests/unit/**/*.test.ts', 'scripts/**/*.test.ts'],
    testTimeout: 30_000,
  },
});

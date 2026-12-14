#!/usr/bin/env node
// What the production build must and must not contain. Run at the end of `pnpm build` (and by
// hand: `pnpm check:dist`), against dist/.
//
// Must not: any dev-only code. Dev routes (`?scene=`, `?nogpu`, `?bot=`, `?seed=`, `?speed=`),
// the dev scenes (games/graveward/scenes/dev/*.ts, whatever lanes add there) and the dev handle
// (`window.__gw`) all sit behind `import.meta.env.DEV`, so the bundler drops them. A marker
// found here means some code reads a dev route or sets a dev handle outside that guard.
//
// Must: the app version (`__APP_VERSION__`, vite.config.ts) is baked in, no placeholder of a
// build-time global is left unreplaced, and nothing is fetched from the network at runtime
// (fonts included: they are bundled).
//
// Exit 1 and print every problem as `file: what`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, process.argv[2] ?? 'dist');
const devScenesDir = join(root, 'games', 'graveward', 'scenes', 'dev');

/** Dev-only things, by what they leave in a bundle. `__gwOverflows` is in every build (e2e). */
const FORBIDDEN_TEXT = [
  [/__gw(?!Overflows\b)\w*/g, 'a dev handle on window'],
  [/\.(?:get|has)\(\s*["'`](?:scene|nogpu|bot|seed|speed)["'`]\s*\)/g, 'a dev route query read'],
  [/scenes\/dev\//g, 'a dev scene path'],
  [/__APP_(?:VERSION|COMMIT)__/g, 'a build-time global left unreplaced'],
  [/fonts\.(?:googleapis|gstatic)\.com/g, 'a font fetched from the network'],
];

/** The dev scenes by file name: none of them may become a chunk of the build. */
const devScenes = existsSync(devScenesDir)
  ? readdirSync(devScenesDir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => basename(f, '.ts'))
  : [];
const TEXT_FILE = /\.(?:js|mjs|css|html|json|map|txt|svg)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error(`check-dist: no build at ${relative(root, dist) || dist} (run pnpm build)`);
  process.exit(1);
}

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const versionText = new RegExp(
  `["'\`]${version.replaceAll('.', '\\.')}\\+(?:[0-9a-f]{7}|dev)["'\`]`,
);

const problems = [];
const files = walk(dist);
let scripts = 0;
let hasVersion = false;
for (const file of files) {
  const rel = relative(dist, file);
  const stem = basename(rel).replace(/-[\w-]{8}\.\w+$/, '');
  if (devScenes.includes(stem)) problems.push(`${rel}: a dev scene chunk`);
  if (!TEXT_FILE.test(rel)) continue;
  const text = readFileSync(file, 'utf8');
  if (rel.endsWith('.js')) {
    scripts++;
    if (versionText.test(text)) hasVersion = true;
  }
  for (const [re, what] of FORBIDDEN_TEXT) {
    const found = new Set(text.match(re) ?? []);
    for (const hit of found) problems.push(`${rel}: ${what} (${hit})`);
  }
}
if (scripts === 0) problems.push('no script in the build');
else if (!hasVersion) problems.push(`no script holds the app version (${version}+<commit>)`);

if (problems.length > 0) {
  console.error(`check-dist: ${problems.length} problem(s) in ${relative(root, dist)}/`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(
  `check-dist: ok (${files.length} files, ${scripts} scripts; no dev routes, scenes or handles; version ${version}+<commit> baked in)`,
);

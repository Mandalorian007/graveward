#!/usr/bin/env node
// Import-boundary check (architecture.md "Layering rules", CLAUDE.md non-negotiable 5). Run by
// `pnpm check`. Every code file of this repo (game, tests, scripts, tools, root configs):
//
//   1. reaches the engine only through its public entry points: `<pkg>` or `<pkg>/<subpath>`
//      where <subpath> is a key of the installed package's package.json "exports". No deep
//      `dist/` or `src/` import, no path into node_modules, no old `@thunderclap/*` or `@engine/*`
//      name (the engine README, "Import only from the public entry points"; last-rune's check);
//   2. games/*/rules/ imports nothing from the engine, and nothing that imports it, however
//      indirectly (a rules file that reaches the engine through content/ or a helper fails too);
//   3. games/*/rules/ imports nothing from art/, scenes/, ui/, game/ or audio/ (rule 1);
//   4. games/*/rules/ (outside tests and the `*-print.ts` command-line reports) reads no wall clock,
//      no unseeded randomness and no browser global: `Math.random`, `Date.now`, `new Date`,
//      `performance`, `window`, `document`, `navigator`, `localStorage`, `sessionStorage`,
//      `requestAnimationFrame`, `setTimeout`, `setInterval` (rule 4: deterministic, runs in Node);
//   5. games/*/content/ data files import only content/ and rules/types.ts, plus the one
//      exception content/lines/index.ts → ui/lines.ts (rule 2), and never reach the engine;
//   6. no game file outside tests touches `localStorage` or `sessionStorage` itself: saves go
//      through the engine save store (CLAUDE.md non-negotiable 6; engine save README);
//   7. the network (CLAUDE.md rule 6, amended for Stormwatch: docs/stormwatch.md): only
//      games/*/stormwatch/ imports the engine's network entries (`stormwatch`, `events`, `net`,
//      `analytics`); no game file outside tests opens a connection by hand (`fetch`,
//      `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `RTCPeerConnection`), the
//      stormwatch folder included; and games/*/rules/ never imports stormwatch/.
//
// Exit 1 and print every violation as `file:line  specifier  reason`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));

/** The public specifiers of an installed package: its name and each exports-map subpath. */
function publicSpecifiers(pkg) {
  const exportsMap = JSON.parse(readFileSync(require.resolve(`${pkg}/package.json`), 'utf8'))
    .exports ?? { '.': true };
  return new Set(
    Object.keys(exportsMap)
      .filter((k) => k !== './package.json')
      .map((k) => (k === '.' ? pkg : `${pkg}/${k.replace(/^\.\//, '')}`)),
  );
}

export const ENGINE = '@thunderclap-engine/engine';

const CODE = /\.(m?[jt]s|tsx?)$/;
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.claude',
  'test-results',
  'playwright-report',
  'out',
]);

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile() && CODE.test(e.name)) out.push(p);
  }
  return out;
}

// `from 'x'`, `import 'x'`, `import('x')`, `export … from 'x'`.
const SPEC = /\bfrom\s*['"]([^'"\n]+)['"]|\bimport\s*\(?\s*['"]([^'"\n]+)['"]/g;

/** @param {string} text @returns {{ spec: string; line: number }[]} */
export function importsOf(text) {
  /** @type {{ spec: string; line: number }[]} */
  const out = [];
  for (const m of text.matchAll(SPEC)) {
    const spec = m[1] ?? m[2];
    const line = text.slice(0, m.index).split('\n').length;
    out.push({ spec, line });
  }
  return out;
}

/** The text with comments blanked out (line count kept), for the token rules. Crude but enough. */
export function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

/** Tokens a rules file must not use: the wall clock, unseeded randomness, the browser. */
export const RULES_FORBIDDEN = [
  [/\bMath\.random\b/, 'unseeded randomness; use the seeded Rng in the state'],
  [/\bDate\.now\b|\bnew Date\b/, 'the wall clock; rules take time as dt'],
  [/\bperformance\s*\./, 'the wall clock; rules take time as dt'],
  [
    /\b(?:window|document|navigator|localStorage|sessionStorage|requestAnimationFrame)\b/,
    'a browser global; rules run in Node',
  ],
  [/\b(?:setTimeout|setInterval)\b/, 'a timer; rules are stepped by the caller'],
];

const STORAGE = /\b(?:localStorage|sessionStorage)\b/;

/**
 * The network. The one exception to "no runtime network calls" is Stormwatch, and it goes
 * through the engine's client: only games/<game>/stormwatch/ may import the engine's network
 * entries, and no game file opens a connection by hand.
 */
export const NETWORK =
  /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bRTCPeerConnection\b/;
export const NETWORK_ENTRIES = new Set([
  `${ENGINE}/stormwatch`,
  `${ENGINE}/events`,
  `${ENGINE}/net`,
  `${ENGINE}/analytics`,
]);

/** Where a file sits: `{ game, area }` for games/<game>/<area>/…, else null. */
export function placeOf(rel) {
  const parts = rel.split(/[/\\]/);
  if (parts[0] !== 'games' || parts.length < 3) return null;
  return { game: parts[1], area: parts.length > 3 ? parts[2] : '' };
}

const isTest = (rel) => /\.test\.[cm]?[jt]s$/.test(rel) || /(^|[/\\])tests?[/\\]/.test(rel);

/**
 * Resolve a relative or `@game/` specifier to a repo-relative file in `known`, or null.
 * @param {string} fromRel @param {string} spec @param {Set<string>} known
 */
export function resolveLocal(fromRel, spec, known) {
  const bare = spec.split('?')[0];
  let base;
  if (bare.startsWith('.')) base = join(dirname(fromRel), bare);
  else if (bare.startsWith('@game/')) {
    const place = placeOf(fromRel);
    base = join('games', place?.game ?? 'graveward', bare.slice('@game/'.length));
  } else return null;
  const stem = base.replace(/\.(m?js|ts)$/, '');
  for (const c of [base, `${stem}.ts`, `${stem}.mjs`, `${stem}.js`, join(base, 'index.ts')]) {
    const n = c.split(sep).join('/');
    if (known.has(n)) return n;
  }
  return null;
}

const BANNED_FOR_RULES = new Set(['art', 'scenes', 'ui', 'game', 'audio', 'stormwatch']);

/**
 * Check a set of files. Pure: the caller reads the tree.
 * @param {{ rel: string; text: string }[]} files repo-relative paths with `/` separators
 * @param {Set<string>} engineEntryPoints
 * @returns {string[]} `file:line  'spec'  reason`
 */
export function checkFiles(files, engineEntryPoints) {
  /** @type {string[]} */
  const problems = [];
  const report = (rel, line, spec, why) => problems.push(`${rel}:${line}  '${spec}'  ${why}`);
  const known = new Set(files.map((f) => f.rel));
  /** rel → local files it imports, and whether it imports the engine itself. */
  const graph = new Map();

  for (const { rel, text } of files) {
    const place = placeOf(rel);
    const isRules = place?.area === 'rules';
    const isContent = place?.area === 'content';
    const test = isTest(rel);
    const edges = [];
    let engine = false;
    for (const { spec, line } of importsOf(text)) {
      const bare = spec.split('?')[0];
      if (bare === '@engine' || bare.startsWith('@engine/') || /^@thunderclap\//.test(bare)) {
        report(rel, line, spec, 'old name; import from @thunderclap-engine/<package>');
        continue;
      }
      if (/(^|[/\\])node_modules[/\\]/.test(bare) || /(^|[/\\])packages[/\\]engine/.test(bare)) {
        report(rel, line, spec, 'reaches into a package by path; use its public entry points');
        continue;
      }
      if (bare === ENGINE || bare.startsWith(`${ENGINE}/`)) {
        engine = true;
        if (!engineEntryPoints.has(bare)) {
          report(rel, line, spec, `not a public entry point of ${ENGINE}`);
        } else if (isRules) {
          report(rel, line, spec, 'rules/ must not import the engine');
        } else if (isContent && !test) {
          report(rel, line, spec, 'content/ must not import the engine');
        }
        if (NETWORK_ENTRIES.has(bare) && place && place.area !== 'stormwatch') {
          report(rel, line, spec, 'the network entries are for stormwatch/ only');
        }
        continue;
      }
      const target = resolveLocal(rel, spec, known);
      if (!target) continue;
      edges.push({ target, line, spec });
      const to = placeOf(target);
      if (!place || !to || to.game !== place.game) continue;
      if (isRules && BANNED_FOR_RULES.has(to.area)) {
        report(rel, line, spec, `rules/ must not import ${to.area}/`);
      }
      if (isContent && !test && to.area !== 'content') {
        const typesOk = to.area === 'rules' && /[/\\]rules[/\\]types\.ts$/.test(target);
        const linesOk = /content\/lines\/index\.ts$/.test(rel) && /ui\/lines\.ts$/.test(target);
        if (!typesOk && !linesOk) {
          report(rel, line, spec, 'content/ imports only content/ and rules/types.ts');
        }
      }
    }
    graph.set(rel, { edges, engine });

    if (place && !test) {
      const code = stripComments(text).split('\n');
      code.forEach((src, i) => {
        if (isRules && !/-print\.ts$/.test(rel)) {
          for (const [re, why] of RULES_FORBIDDEN) {
            const m = src.match(re);
            if (m) report(rel, i + 1, m[0], `rules/ ${why}`);
          }
        } else if (STORAGE.test(src)) {
          report(rel, i + 1, src.match(STORAGE)?.[0] ?? '', 'storage only through the save store');
        }
        const net = src.match(NETWORK);
        if (net) {
          report(rel, i + 1, net[0], 'no runtime network calls; Stormwatch uses the engine client');
        }
      });
    }
  }

  // Rules and content must not reach the engine through anything they import.
  /** @type {Map<string, string[] | null>} rel → a path to an engine import, or null */
  const memo = new Map();
  const reach = (rel, seen) => {
    if (memo.has(rel)) return memo.get(rel);
    if (seen.has(rel)) return null;
    seen.add(rel);
    const node = graph.get(rel);
    let found = node?.engine ? [rel] : null;
    for (const e of node?.edges ?? []) {
      if (found) break;
      const sub = reach(e.target, seen);
      if (sub) found = [rel, ...sub];
    }
    memo.set(rel, found);
    return found;
  };
  for (const [rel, node] of graph) {
    const area = placeOf(rel)?.area;
    if (area !== 'rules' && !(area === 'content' && !isTest(rel))) continue;
    for (const e of node.edges) {
      const path = reach(e.target, new Set([rel]));
      if (path) {
        report(rel, e.line, e.spec, `${area}/ reaches the engine through ${path.join(' → ')}`);
      }
    }
  }
  return problems;
}

function main() {
  const allowed = publicSpecifiers(ENGINE);
  const paths = [
    ...walk(join(root, 'games')),
    ...walk(join(root, 'tests')),
    ...walk(join(root, 'scripts')),
    ...walk(join(root, 'tools')),
    ...readdirSync(root)
      .filter((n) => CODE.test(n) && statSync(join(root, n)).isFile())
      .map((n) => join(root, n)),
  ].filter((p) => existsSync(p));
  const files = paths.map((p) => ({
    rel: relative(root, resolve(p)).split(sep).join('/'),
    text: readFileSync(p, 'utf8'),
  }));
  const problems = checkFiles(files, allowed);
  if (problems.length) {
    console.error(`check-boundaries: ${problems.length} violation(s)\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(
    `check-boundaries: ok (${files.length} game/tooling files; ${ENGINE}: ${allowed.size} entry points; rules and content layering held)`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

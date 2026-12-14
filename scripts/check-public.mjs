#!/usr/bin/env node
// Public-repo guard (CLAUDE.md rule 6). Run by `pnpm check`.
//
// Every file git tracks (and every new file not ignored) is read as text and fails the check if
// it holds:
//   1. an email address, other than noreply@anthropic.com and <anything>@users.noreply.github.com;
//   2. a home-directory path: /Users/<name> or /home/<name> (a placeholder in angle brackets,
//      braces or a `$VAR` is not a name);
//   3. something shaped like a credential: a GitHub, npm, Anthropic, OpenAI, AWS, Google or Slack
//      token, a JSON web token, or a private key block.
//
// Exit 1 and print every finding as `file:line  kind  text` (a credential is printed cut short).
// There is no allow-list of files on purpose: fix the file.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const EMAIL_OK = /^(?:noreply@anthropic\.com|[A-Za-z0-9._%+-]+@users\.noreply\.github\.com)$/i;
const HOME = /\/(?:Users|home)\/[A-Za-z0-9._-]+/g;
/** Not somebody's directory: macOS's shared folder. */
const HOME_OK = /^\/Users\/Shared$/;

/** [kind, pattern]. Written so that this file does not match itself. */
const TOKENS = [
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g],
  ['GitHub token', /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['API key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/g],
  ['AWS key id', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/g],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/g],
  ['private key', /-{5}BEGIN [A-Z ]*PRIVATE KEY-{5}/g],
];

const short = (s) => (s.length > 16 ? `${s.slice(0, 8)}…(${s.length} chars)` : s);

/**
 * The findings in one file's text.
 * @param {string} text
 * @returns {{ line: number; kind: string; text: string }[]}
 */
export function scan(text) {
  /** @type {{ line: number; kind: string; text: string }[]} */
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i];
    for (const m of s.matchAll(EMAIL)) {
      if (!EMAIL_OK.test(m[0])) out.push({ line: i + 1, kind: 'email', text: m[0] });
    }
    for (const m of s.matchAll(HOME)) {
      if (!HOME_OK.test(m[0])) out.push({ line: i + 1, kind: 'home path', text: m[0] });
    }
    for (const [kind, re] of TOKENS) {
      for (const m of s.matchAll(re)) out.push({ line: i + 1, kind, text: short(m[0]) });
    }
  }
  return out;
}

/** Tracked files plus new files git would add (not ignored). */
function files() {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return out.split('\0').filter(Boolean);
}

function main() {
  let list;
  try {
    list = files();
  } catch (err) {
    console.error(`check-public: cannot list files with git (${err.message.split('\n')[0]})`);
    process.exit(1);
  }
  const problems = [];
  let read = 0;
  for (const file of list) {
    let buf;
    try {
      buf = readFileSync(join(root, file));
    } catch {
      continue; // Deleted in the working tree.
    }
    if (buf.includes(0)) continue; // Binary.
    read++;
    for (const f of scan(buf.toString('utf8'))) {
      problems.push(`${file}:${f.line}  ${f.kind}  ${f.text}`);
    }
  }
  if (problems.length > 0) {
    console.error(`check-public: ${problems.length} finding(s). This repo is public: remove them.`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`check-public: ok (${read} text files: no emails, home paths or credentials)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

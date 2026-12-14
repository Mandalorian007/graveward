import { describe, expect, it } from 'vitest';
import { scan } from './check-public.mjs';

// Every bad example is built from pieces, so this file itself passes the check.
const at = '@';
const kinds = (text: string) => scan(text).map((f) => f.kind);

describe('check-public scan', () => {
  it('flags an email address, with its line', () => {
    const found = scan(`first line\nwrite to someone${at}example.com today`);
    expect(found).toEqual([{ line: 2, kind: 'email', text: `someone${at}example.com` }]);
  });

  it('lets the two no-reply addresses through', () => {
    expect(scan(`Co-Authored-By: Claude <noreply${at}anthropic.com>`)).toEqual([]);
    expect(scan(`12345+someone${at}users.noreply.github.com`)).toEqual([]);
  });

  it('does not take package versions or scoped packages for emails', () => {
    expect(scan(`"packageManager": "pnpm${at}10.27.0"`)).toEqual([]);
    expect(scan(`'${at}playwright/test${at}1.66.0': uses: actions/checkout${at}v7`)).toEqual([]);
  });

  it('flags home directory paths and leaves placeholders alone', () => {
    expect(kinds(['', 'Users', 'someone', 'repos'].join('/'))).toEqual(['home path']);
    expect(kinds(['', 'home', 'someone', '.config'].join('/'))).toEqual(['home path']);
    expect(scan(['', 'Users', '<name>'].join('/'))).toEqual([]);
    expect(scan(['', 'home', '$USER'].join('/'))).toEqual([]);
    expect(scan('~/repos/thunderclap-engine')).toEqual([]);
  });

  it('flags credential shapes and prints them cut short', () => {
    const body = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
    const github = `ghp${'_'}${body}`;
    const found = scan(`token = "${github}"`);
    expect(found).toHaveLength(1);
    expect(found[0]?.kind).toBe('GitHub token');
    expect(found[0]?.text).not.toContain(body);
    expect(kinds(`sk${'-'}ant-${body}`)).toEqual(['API key']);
    expect(kinds(`AKIA${'ABCDEFGHIJKLMNOP'}`)).toEqual(['AWS key id']);
    expect(kinds(`${'-'.repeat(5)}BEGIN OPENSSH PRIVATE KEY${'-'.repeat(5)}`)).toEqual([
      'private key',
    ]);
  });

  it('finds nothing in ordinary code and copy', () => {
    expect(scan("const FROST = '#bfeee6';\nimport { line } from '@game/content/lines';")).toEqual(
      [],
    );
  });
});

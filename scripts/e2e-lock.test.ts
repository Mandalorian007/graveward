import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readHolder, release, staleReason, tryTake } from './e2e-lock.mjs';

let dir = '';
let file = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gw-lock-'));
  file = join(dir, 'e2e.lock');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const live = () => true;
const dead = () => false;

describe('e2e lock', () => {
  it('takes a free lock and writes who holds it', () => {
    expect(tryTake({ file, pid: 111, checkout: 'a', cmd: 'test', isAlive: live })).toBeNull();
    const h = readHolder(file);
    expect(h).toMatchObject({ pid: 111, checkout: 'a', cmd: 'test' });
  });

  it('is re-entrant for the same pid', () => {
    tryTake({ file, pid: 111, isAlive: live });
    expect(tryTake({ file, pid: 111, isAlive: live })).toBeNull();
  });

  it('makes a second live run wait (returns the holder)', () => {
    tryTake({ file, pid: 111, checkout: 'a', isAlive: live });
    const h = tryTake({ file, pid: 222, isAlive: live });
    expect(h?.pid).toBe(111);
    expect(readHolder(file)?.pid).toBe(111);
  });

  it('takes over a lock whose holder is dead', () => {
    tryTake({ file, pid: 111, isAlive: live });
    expect(tryTake({ file, pid: 222, isAlive: dead })).toBeNull();
    expect(readHolder(file)?.pid).toBe(222);
  });

  it('takes over a lock held past the stale limit', () => {
    const now = Date.now();
    tryTake({ file, pid: 111, now: now - 60 * 60_000, isAlive: live });
    expect(staleReason(file, { now, staleMs: 45 * 60_000, isAlive: live })).toMatch(/stale/);
    expect(tryTake({ file, pid: 222, now, staleMs: 45 * 60_000, isAlive: live })).toBeNull();
    expect(readHolder(file)?.pid).toBe(222);
  });

  it('waits on an unreadable lock only while it may still be being written', () => {
    writeFileSync(file, '{"pid":');
    expect(staleReason(file, { isAlive: live })).toBeNull();
    const old = (Date.now() - 60_000) / 1000;
    utimesSync(file, old, old);
    expect(staleReason(file, { isAlive: live })).toBe('unreadable');
    expect(tryTake({ file, pid: 333, isAlive: live })).toBeNull();
  });

  it('releases only its own lock', () => {
    tryTake({ file, pid: 111, isAlive: live });
    release(file, 222);
    expect(existsSync(file)).toBe(true);
    release(file, 111);
    expect(existsSync(file)).toBe(false);
  });

  it('counts the queuing parent (E2E_LOCK_OWNER) as its own', () => {
    tryTake({ file, pid: 111, isAlive: live });
    const before = process.env.E2E_LOCK_OWNER;
    process.env.E2E_LOCK_OWNER = '111';
    try {
      expect(tryTake({ file, pid: 999, isAlive: live })).toBeNull();
      expect(JSON.parse(readFileSync(file, 'utf8')).pid).toBe(111);
    } finally {
      if (before === undefined) delete process.env.E2E_LOCK_OWNER;
      else process.env.E2E_LOCK_OWNER = before;
    }
  });
});

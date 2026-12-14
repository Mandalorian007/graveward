import { describe, expect, it } from 'vitest';
import { createRandom } from './rng';

describe('createRandom', () => {
  it('is deterministic per seed', () => {
    const a = createRandom('night-1');
    const b = createRandom('night-1');
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('forks independent, stable streams', () => {
    const a = createRandom(7).fork('cards');
    const b = createRandom(7).fork('cards');
    const c = createRandom(7).fork('spawns');
    expect(a.next()).toBe(b.next());
    expect(a.next()).not.toBe(c.next());
  });
  it('keeps int within bounds', () => {
    const r = createRandom(1);
    for (let i = 0; i < 1000; i++) {
      const n = r.int(2, 5);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
    }
  });
});

/**
 * Seeded RNG for the rules (C1b, PM-owned). mulberry32 over a 32-bit state; string seeds hash
 * with FNV-1a. `fork(label)` gives an independent stream so adding a draw in one system (cards)
 * never shifts another (spawns). Never use Math.random in rules/.
 */
export interface Random {
  /** Float in [0, 1). */
  next(): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  chance(p: number): boolean;
  /** A random element; the array must not be empty. */
  pick<T>(items: readonly T[]): T;
  /** An independent stream derived from this one's seed and a label. */
  fork(label: string): Random;
  /** The current 32-bit state (for snapshots and tests). */
  state(): number;
}

export function hashSeed(seed: string | number): number {
  if (typeof seed === 'number') return seed >>> 0 || 1;
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0 || 1;
}

export function createRandom(seed: string | number): Random {
  const origin = hashSeed(seed);
  let s = origin;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r: Random = {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => Math.floor(min + (max - min + 1) * next()),
    chance: (p) => next() < p,
    pick: (items) => items[Math.floor(next() * items.length)]!,
    fork: (label) => createRandom(`${origin}:${label}`),
    state: () => s,
  };
  return r;
}

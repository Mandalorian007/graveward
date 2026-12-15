import { describe, expect, it } from 'vitest';
import { ENEMY_KINDS } from '../rules/types';
import { CODEX_COPY, CODEX_SECTIONS, deadLore } from './codex';

describe('codex content', () => {
  it('has words for every one of the dead, with no numbers in them', () => {
    for (const kind of ENEMY_KINDS) {
      const l = deadLore(kind);
      for (const line of [l.rank, l.lore, l.does, l.hurts, l.handle, ...Object.values(l.marks)]) {
        expect(line.length, kind).toBeGreaterThan(3);
        expect(line, kind).not.toMatch(/\d/);
      }
      expect(l.lore.length, kind).toBeLessThan(160);
    }
  });

  it('names five pages and how each kind of find is found', () => {
    expect(CODEX_SECTIONS.map((s) => s.id)).toEqual([
      'dead',
      'skills',
      'things',
      'yard',
      'records',
    ]);
    for (const how of Object.values(CODEX_COPY.unseenHow)) expect(how.length).toBeGreaterThan(10);
  });
});

// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { GEAR, GEAR_IDS } from '../content/gear';
import { GLYPH_GEAR, gearGlyph, gearItemGlyph } from './glyphs';

describe('gear glyphs', () => {
  it('draws every piece of gear with a mark of its own', () => {
    expect([...GLYPH_GEAR].sort()).toEqual([...GEAR_IDS].sort());
    const seen = new Set<string>();
    for (const id of GEAR_IDS) {
      const svg = gearItemGlyph(document, id, GEAR[id].slot);
      const body = svg.innerHTML;
      expect(body.length, id).toBeGreaterThan(40);
      // Not the slot's plain mark, and not another item's.
      expect(body, id).not.toBe(gearGlyph(document, GEAR[id].slot).innerHTML);
      expect(seen.has(body), id).toBe(false);
      seen.add(body);
    }
  });

  it('falls back to the slot mark for an unknown id', () => {
    const svg = gearItemGlyph(document, 'nothing' as never, 'helm');
    expect(svg.innerHTML).toBe(gearGlyph(document, 'helm').innerHTML);
  });
});

import { describe, expect, it } from 'vitest';
import { NIGHT_STAGES } from '../content/night';
import type { MusicMood } from './index';
import {
  barSeconds,
  dangerOf,
  degreeToMidi,
  hash01,
  layerGains,
  NIGHT_SECONDS,
  nightShape,
  planBar,
  tensionOf,
} from './score';

const MOODS: MusicMood[] = ['title', 'night', 'elite', 'boss', 'dawn', 'silent'];
const D_MINOR_PCS = new Set([2, 4, 5, 7, 9, 10, 0, 3]); // aeolian + the phrygian flat second

describe('music score', () => {
  it('is deterministic', () => {
    for (const m of MOODS) {
      for (let bar = 0; bar < 40; bar++) {
        expect(planBar(m, bar, 0.6, 0.3, 7)).toEqual(planBar(m, bar, 0.6, 0.3, 7));
      }
    }
  });

  it('keeps every note inside the bar and the mix', () => {
    for (const m of MOODS) {
      for (let bar = 0; bar < 200; bar++) {
        for (const n of planBar(m, bar, (bar % 11) / 10, (bar % 7) / 6, 3)) {
          expect(n.beat).toBeGreaterThanOrEqual(0);
          expect(n.beat).toBeLessThan(4);
          expect(n.gain).toBeGreaterThan(0);
          expect(n.gain).toBeLessThanOrEqual(1);
          expect(Math.abs(n.pan)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('the night stays in D minor (with the flat second when it presses in)', () => {
    for (let bar = 0; bar < 300; bar++) {
      for (const n of planBar('night', bar, (bar % 10) / 9, 0, 5)) {
        if (n.inst === 'bell' || n.inst === 'glass') {
          expect(D_MINOR_PCS.has(((n.midi % 12) + 12) % 12)).toBe(true);
        }
      }
    }
  });

  it('dawn is major: an F sharp, never an F', () => {
    const pcs = new Set<number>();
    for (let bar = 0; bar < 400; bar++) {
      for (const n of planBar('dawn', bar, 0.2, 0, 9)) {
        if (n.inst === 'bell' || n.inst === 'glass') pcs.add(n.midi % 12);
      }
    }
    expect(pcs.has(5)).toBe(false);
  });

  it('silent plays nothing', () => {
    for (let bar = 0; bar < 20; bar++) expect(planBar('silent', bar, 1, 1)).toEqual([]);
  });

  it('does not repeat itself over ten minutes', () => {
    // Ten minutes at the slowest night tempo is about 140 bars; count distinct 8-bar phrases.
    // Some phrases rest (the bells breathe); none of the others may repeat another.
    const phrases = new Set<string>();
    let sung = 0;
    for (let p = 0; p < 18; p++) {
      const bars: string[] = [];
      for (let b = 0; b < 8; b++) {
        bars.push(
          planBar('night', p * 8 + b, 0.4, 0, 11)
            .filter((n) => n.inst === 'bell')
            .map((n) => `${n.midi}@${n.beat}`)
            .join(','),
        );
      }
      const key = bars.join('|');
      if (key.replaceAll('|', '') === '') continue;
      sung++;
      phrases.add(key);
    }
    expect(sung).toBeGreaterThanOrEqual(8);
    expect(phrases.size).toBe(sung);
  });

  it('the toll and the drums thicken with tension', () => {
    const count = (t: number, inst: string) => {
      let n = 0;
      for (let bar = 0; bar < 64; bar++) {
        n += planBar('night', bar, t, 0, 2).filter((x) => x.inst === inst).length;
      }
      return n;
    };
    expect(count(0.9, 'toll')).toBeGreaterThan(count(0.1, 'toll'));
    expect(count(0.9, 'drum')).toBeGreaterThan(count(0.1, 'drum'));
  });

  it('a heartbeat only when life runs low', () => {
    const beats = (danger: number) =>
      planBar('night', 3, 0.5, danger, 1).filter((n) => n.inst === 'heart').length;
    expect(beats(0)).toBe(0);
    expect(beats(0.5)).toBe(2);
    expect(beats(1)).toBe(4);
    expect(dangerOf(1)).toBe(0);
    expect(dangerOf(0.6)).toBe(0);
    expect(dangerOf(0.1)).toBe(1);
  });

  it('tension climbs with the night and with hurt', () => {
    expect(tensionOf(0, 1)).toBeLessThan(tensionOf(0.5, 1));
    expect(tensionOf(0.5, 1)).toBeLessThan(tensionOf(0.5, 0.2));
    expect(tensionOf(1, 0)).toBe(1);
    expect(tensionOf(-1, 2)).toBeGreaterThanOrEqual(0);
  });

  it('tension follows the shape of the night: each minute higher, each lull a breath', () => {
    const at = (sec: number) => nightShape(sec);
    // Mid-minute, the night only climbs.
    for (let m = 1; m < NIGHT_STAGES.length; m++) {
      expect(at(m * 60 + 30), `minute ${m}`).toBeGreaterThan(at((m - 1) * 60 + 30));
    }
    expect(at(9 * 60 + 30)).toBeGreaterThan(0.9);
    // Each stage ends in its lull, quieter than the fight before it.
    for (let m = 1; m < NIGHT_STAGES.length; m++) {
      const lull = (NIGHT_STAGES[m] as (typeof NIGHT_STAGES)[number]).lull;
      if (!(lull > 2)) continue;
      expect(at((m + 1) * 60 - lull / 2), `lull ${m}`).toBeLessThan(at(m * 60 + 30));
    }
    for (let s = 0; s <= NIGHT_SECONDS + 30; s += 1) {
      expect(at(s)).toBeGreaterThanOrEqual(0);
      expect(at(s)).toBeLessThanOrEqual(1);
    }
  });

  it('tempo rises with tension and bars stay musical', () => {
    expect(barSeconds('night', 1)).toBeLessThan(barSeconds('night', 0));
    for (const m of MOODS) {
      expect(barSeconds(m, 0.5)).toBeGreaterThan(2);
      expect(barSeconds(m, 0.5)).toBeLessThan(5);
    }
  });

  it('layer gains: dread grows with tension; dawn drops the dread', () => {
    const g = new Float32Array(4);
    layerGains('night', 0.1, g);
    const calm = g[1] as number;
    layerGains('night', 0.95, g);
    expect(g[1]).toBeGreaterThan(calm);
    layerGains('dawn', 0.9, g);
    expect(g[1]).toBe(0);
    expect(g[2]).toBe(1);
    layerGains('silent', 0.5, g);
    expect([...g]).toEqual([0, 0, 0, 0]);
  });

  it('scale degrees wrap by octaves', () => {
    const aeolian = [0, 2, 3, 5, 7, 8, 10];
    expect(degreeToMidi(aeolian, 0)).toBe(62);
    expect(degreeToMidi(aeolian, 7)).toBe(74);
    expect(degreeToMidi(aeolian, -1)).toBe(60);
  });

  it('hash is in [0, 1)', () => {
    for (let i = 0; i < 1000; i++) {
      const h = hash01(i, i * 7, i * 13);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });
});

/**
 * Every skill has its own look (w14: "a lot of white bars, and those match the map buffs"): a
 * silhouette, a motion and a material that together belong to it alone, and the shrines share
 * one family look that no skill uses. Colour backs shape up and never borrows a meaning: a state
 * hue only on a skill that really leaves or uses that state, never the yard's cyan, gold, the
 * warning violet or a near-white.
 */
import { hex } from '@thunderclap-engine/engine/render';
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../content/skills';
import { type SkillId, STATE_COLOR, type StateId, UI_GOLD } from '../rules/types';
import { SHAPE_RUNE } from './glow';
import { shapeAlpha } from './hero';
import fxSource from './index.ts?raw';
import { STATE_IDS, TINT_HEX, WARN_HEX, YARD_HEX } from './palette';
import { SHRINE_SIGNATURE, SIGNATURE, type SigTint } from './signature';
import vowsSource from './vows.ts?raw';
import wave4Source from './wave4.ts?raw';

/** OKLCh of an sRGB hex: lightness, chroma, hue in degrees. */
function oklch(h: string): [number, number, number] {
  const [r, g, b] = hex(h);
  const l = Math.cbrt(0.4122214708 * r! + 0.5363325363 * g! + 0.0514459929 * b!);
  const m = Math.cbrt(0.2119034982 * r! + 0.6806995451 * g! + 0.1073969566 * b!);
  const s = Math.cbrt(0.0883024619 * r! + 0.2817188376 * g! + 0.6299787005 * b!);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((((Math.atan2(B, A) * 180) / Math.PI) % 360) + 360) % 360];
}
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};
/** fx's "white": all three linear channels high and close (white-patch.test.ts). */
const isWhite = (h: string) => {
  const c = hex(h);
  return Math.min(c[0]!, c[1]!, c[2]!) > 0.6 * Math.max(c[0]!, c[1]!, c[2]!) && oklch(h)[0] > 0.7;
};

const skills = Object.keys(SIGNATURE) as SkillId[];
const isState = (t: SigTint): t is StateId => (STATE_IDS as readonly string[]).includes(t);

describe('skill signatures', () => {
  it('covers every skill in content', () => {
    expect(new Set(skills)).toEqual(new Set(Object.keys(SKILLS)));
  });

  it('no two skills share shape, motion and tint; none shares even shape and motion', () => {
    const triple = new Set<string>();
    const pair = new Set<string>();
    for (const k of skills) {
      const s = SIGNATURE[k];
      triple.add(`${s.shape}|${s.motion}|${s.tint}`);
      pair.add(`${s.shape}|${s.motion}`);
    }
    expect(triple.size).toBe(skills.length);
    expect(pair.size).toBe(skills.length);
  });

  it('no skill wears the shrine family: not its shape, nor its tint', () => {
    for (const k of skills) {
      expect(SIGNATURE[k].shape, k).not.toBe(SHRINE_SIGNATURE.shape);
      expect(SIGNATURE[k].tint, k).not.toBe(SHRINE_SIGNATURE.tint);
    }
  });

  it('a state hue only on a skill that leaves or uses that state', () => {
    for (const k of skills) {
      const t = SIGNATURE[k].tint;
      if (!isState(t)) continue;
      const def = SKILLS[k];
      const touches = [...def.leaves, ...def.uses];
      expect(touches, k).toContain(t);
    }
  });

  it('every material tint is muted or dark, never white, and far from every reserved hue', () => {
    const reserved = [...STATE_IDS.map((s) => STATE_COLOR[s]), UI_GOLD];
    const [, , warnH] = oklch(WARN_HEX);
    const [, , yardH] = oklch(YARD_HEX);
    for (const [name, h] of Object.entries(TINT_HEX)) {
      const [, C, H] = oklch(h);
      expect(isWhite(h), name).toBe(false);
      // Muted (a material, not a colour), or else well apart from every hue with a meaning.
      if (C >= 0.07)
        for (const r of reserved) expect(hueGap(H, oklch(r)[2]), name).toBeGreaterThan(30);
      expect(C, `${name} chroma`).toBeLessThan(0.1);
      if (C >= 0.03) {
        expect(hueGap(H, warnH), name).toBeGreaterThan(45);
        expect(hueGap(H, yardH), name).toBeGreaterThan(60);
      }
    }
  });

  it("the yard's cyan sits apart from the states, gold and the warning", () => {
    const [, C, H] = oklch(YARD_HEX);
    expect(C).toBeGreaterThan(0.06);
    for (const s of STATE_IDS) expect(hueGap(H, oklch(STATE_COLOR[s])[2]), s).toBeGreaterThan(40);
    expect(hueGap(H, oklch(UI_GOLD)[2])).toBeGreaterThan(90);
    expect(hueGap(H, oklch(WARN_HEX)[2])).toBeGreaterThan(90);
  });
});

describe('the shrine family is the shrines alone', () => {
  /** The source of fx's skill drawing: drawActor, and the wave-4 and vow actors. */
  const actorSrc = (() => {
    const a = fxSource.indexOf('const drawActor = ');
    const e = fxSource.indexOf('const hazardDraw');
    return [fxSource.slice(a, e), wave4Source, vowsSource];
  })();

  it("no skill actor draws the yard sigil or the yard's colour", () => {
    for (const src of actorSrc) {
      expect(src.length).toBeGreaterThan(100);
      expect(src).not.toMatch(/SHAPE_RUNE|NEUTRAL\.yard|pYard/);
    }
  });

  it('no skill actor draws a white-hot silver or storm bar', () => {
    for (const src of actorSrc) expect(src).not.toMatch(/NEUTRAL\.(silver|storm|white)/);
  });

  it('shrines draw in the yard family: no old silver, storm or ember there', () => {
    const a = fxSource.indexOf('const drawShrines = ');
    const e = fxSource.indexOf('The Bell-Eater. Risen');
    const src = fxSource.slice(a, e);
    expect(src).toMatch(/SHAPE_RUNE/);
    expect(src).not.toMatch(/NEUTRAL\.(silver|storm|ember|emberCore)/);
    const ev = fxSource.slice(
      fxSource.indexOf("case 'shrine': {"),
      fxSource.indexOf("case 'grave-sealed'"),
    );
    expect(ev).toMatch(/NEUTRAL\.yard/);
    expect(ev).not.toMatch(/NEUTRAL\.(silver|storm|ember)/);
  });

  it('the yard sigil is two whole rings joined by spokes: never dashed, never filled', () => {
    const at = (x: number, y: number) =>
      shapeAlpha(SHAPE_RUNE, 0.3, 0, 6, x * 0.5 + 0.5, y * 0.5 + 0.5);
    // Whole round both rings.
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      expect(at(0.93 * Math.sin(a), 0.93 * Math.cos(a))).toBeGreaterThan(0.9);
      expect(at(0.62 * Math.sin(a), 0.62 * Math.cos(a))).toBeGreaterThan(0.7);
    }
    // Empty in the middle and between the spokes; a spoke at angle 0.
    expect(at(0, 0)).toBeLessThan(0.01);
    expect(at(Math.sin(0.5) * 0.78, Math.cos(0.5) * 0.78)).toBeLessThan(0.05);
    expect(at(Math.sin(Math.PI / 3) * 0.78, Math.cos(Math.PI / 3) * 0.78)).toBeGreaterThan(0.8);
  });
});

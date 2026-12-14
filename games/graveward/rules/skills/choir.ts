/**
 * Ossuary Choir (vow). Skeletal choristers stand behind you and repeat every Candle skill you
 * cast, a beat later, from where they stand, each at a share of its strength.
 *
 * Ranks (content/skills.ts): 1 two choristers at 50% · 2 75% · 3 a third chorister · 4 full
 * strength · 5 a fourth chorister. Black Ribbon adds one more per rank (they are summons).
 * With no Candle skill in the build there is nothing to repeat, so they toll a small bell of
 * their own (the vow card says so).
 */
import { SKILLS } from '../../content/skills';
import type { OwnedSkill, SkillId } from '../types';
import type { World } from '../world';
import { endlessOf, rankOf, type SkillRuntime } from './common';
import { Rings } from './rings';

export const CHOIR = {
  /** Seconds after your cast that the choir repeats it. */
  delay: 0.6,
  /** Behind you, and between choristers in the row. */
  back: 1.8,
  gap: 1.3,
  count: 2,
  /** Strength of each repeat by rank (index 0 is rank 1). */
  strength: [0.5, 0.75, 0.75, 1, 1] as readonly number[],
  /** With no Candle skill owned: each chorister tolls every n seconds, this hard, this wide. */
  soloEvery: 5,
  soloDamage: 7,
  soloRadius: 6,
} as const;

const QUEUE = 16;
const MAX = 8;

export function choirCount(w: World, s: OwnedSkill): number {
  const rank = rankOf(s);
  const n = CHOIR.count + (rank >= 3 ? 1 : 0) + (rank >= 5 ? 1 : 0) + w.mods.extraSummons;
  return Math.min(MAX, n);
}

export function choirStrength(s: OwnedSkill): number {
  return CHOIR.strength[Math.min(rankOf(s), 5) - 1]!;
}

export function createChoir(): SkillRuntime {
  const ids = new Uint32Array(MAX);
  const cx = new Float32Array(MAX);
  const cz = new Float32Array(MAX);
  const placed = new Uint8Array(MAX);
  const qSkill: (SkillId | null)[] = new Array(QUEUE).fill(null);
  const qT = new Float32Array(QUEUE);
  const qYaw = new Float32Array(QUEUE);
  const rings = new Rings('ossuary-choir');
  let solo: number = CHOIR.soloEvery;
  let singT = 1;
  let next = 0;

  const rt: SkillRuntime = {
    id: 'ossuary-choir',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const h = w.hero;
      const count = choirCount(w, s);
      const strength = choirStrength(s);
      for (let c = 0; c < count; c++) {
        if (ids[c] === 0) ids[c] = w.uid();
        const side = (c - (count - 1) / 2) * CHOIR.gap;
        const tx = h.x - Math.sin(h.yaw) * CHOIR.back + Math.cos(h.yaw) * side;
        const tz = h.z - Math.cos(h.yaw) * CHOIR.back - Math.sin(h.yaw) * side;
        if (!placed[c]) {
          placed[c] = 1;
          cx[c] = tx;
          cz[c] = tz;
        }
        const k = 1 - Math.exp(-6 * dt);
        cx[c]! += (tx - cx[c]!) * k;
        cz[c]! += (tz - cz[c]!) * k;
      }
      // Hear this step's Candle casts.
      for (let k = 0; k < w.candleCastCount; k++) {
        const cast = w.candleCasts[k]!;
        qSkill[next] = cast.skill;
        qT[next] = CHOIR.delay;
        qYaw[next] = cast.yaw;
        next = (next + 1) % QUEUE;
      }
      // Sing what is due: every chorister repeats it from where it stands.
      for (let q = 0; q < QUEUE; q++) {
        const sk = qSkill[q];
        if (!sk) continue;
        qT[q]! -= dt;
        if (qT[q]! > 0) continue;
        qSkill[q] = null;
        for (let c = 0; c < count; c++) {
          w.echoCast?.(sk, cx[c]!, cz[c]!, qYaw[q]!, strength);
          w.cast('ossuary-choir', cx[c]!, cz[c]!, qYaw[q]!);
        }
        singT = 0;
      }
      // Nothing to repeat at all: a small toll of their own, so the vow is never an empty slot.
      let candle = false;
      for (let k = 0; k < w.build.skills.length; k++) {
        if (SKILLS[w.build.skills[k]!.id].school === 'candle') candle = true;
      }
      if (candle) {
        solo = CHOIR.soloEvery;
        rt.cooldown01 = 0;
      } else {
        solo -= dt;
        if (solo <= 0) {
          solo = CHOIR.soloEvery;
          const dmg =
            CHOIR.soloDamage * strength * 2 * w.power(SKILLS['ossuary-choir'].traits, endlessOf(s));
          for (let c = 0; c < count; c++) {
            rings.add(w, cx[c]!, cz[c]!, CHOIR.soloRadius, dmg);
            w.cast('ossuary-choir', cx[c]!, cz[c]!, h.yaw);
          }
          singT = 0;
        }
        rt.cooldown01 = solo / CHOIR.soloEvery;
      }
      rings.step(w, dt);
      if (singT < 1) singT += dt / 0.8;
      const t = Math.min(singT, 1);
      for (let c = 0; c < count; c++) {
        w.actors.put(ids[c]!, 'ossuary-choir', 'chorister', cx[c]!, 0, cz[c]!, h.yaw, t, 1);
      }
    },
    dispose() {
      rings.clear();
      for (let q = 0; q < QUEUE; q++) qSkill[q] = null;
    },
  };
  return rt;
}

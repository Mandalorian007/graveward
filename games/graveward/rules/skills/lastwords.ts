/**
 * Last Words (Candle, mark). Carves an epitaph on the strongest enemy nearby; it is Named until
 * it dies, and the Named take more damage from everything.
 *
 * Ranks (rules-core's reading until content lands): 2 +50% carve damage · 3 the Named take
 * twice the extra damage · 4 +50% carve damage · 5 two Named at once.
 * Oath, Epitaph: when the Named dies its epitaph bursts, and the name passes at once to the
 * strongest enemy nearby.
 */
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const LAST_WORDS = {
  damage: 24,
  cooldown: 4.5,
  range: 12,
  /** Extra damage the Named take from everything (rank 3 doubles it). */
  namedBonus: 0.25,
  namedBonusHigh: 0.5,
  /** Epitaph: the burst's radius, share of the Named's max life, and the cap. */
  burstRadius: 4,
  burstShare: 0.25,
  burstCap: 260,
  /** The name passes within this range. */
  passRange: 10,
  carveTime: 0.5,
} as const;

const RANK_DAMAGE = [
  [2, 1.5],
  [4, 1.5],
] as const;

export function createLastWords(): SkillRuntime {
  const timer = new Timer(1.5);
  const carves = [
    { id: 0, t: 1, x: 0, z: 0, enemyId: 0 },
    { id: 0, t: 1, x: 0, z: 0, enemyId: 0 },
    { id: 0, t: 1, x: 0, z: 0, enemyId: 0 },
  ];
  let next = 0;

  const name = (w: World, s: OwnedSkill, x: number, z: number, range: number): boolean => {
    let i = w.strongest(x, z, range, STATE_BIT.named);
    if (i < 0) return false;
    const v = w.en.view;
    // The carve strikes first. If it kills, the name passes to the next strongest unhurt, so
    // a Named always lives long enough to be cashed in.
    const dmg = LAST_WORDS.damage * harder(s, RANK_DAMAGE) * w.power(['mark'], endlessOf(s));
    if (w.hit(i, dmg, 'last-words')) {
      i = w.strongest(x, z, range, STATE_BIT.named);
      if (i < 0) return true;
    }
    v.states[i]! |= STATE_BIT.named;
    w.emit({ type: 'state', state: 'named', enemyId: v.id[i]!, x: v.x[i]!, z: v.z[i]! });
    const c = carves[next++ % carves.length]!;
    c.id = w.uid();
    c.t = 0;
    c.enemyId = v.id[i]!;
    c.x = v.x[i]!;
    c.z = v.z[i]!;
    return true;
  };

  const rt: SkillRuntime = {
    id: 'last-words',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      w.namedBonus = rank >= 3 ? LAST_WORDS.namedBonusHigh : LAST_WORDS.namedBonus;
      const max = rank >= 5 ? 2 : 1;
      const v = w.en.view;
      const h = w.hero;

      // Epitaph: the Named that died this step burst and pass the name on.
      if (oath) {
        for (let d = 0; d < w.namedDeathCount; d++) {
          const nd = w.namedDeaths[d]!;
          const burst = Math.min(LAST_WORDS.burstCap, nd.hpMax * LAST_WORDS.burstShare);
          const n = w.grid.query(w.en, nd.x, nd.z, LAST_WORDS.burstRadius, w.q0);
          for (let k = 0; k < n; k++) w.hit(w.q0[k]!, burst * w.power(['mark']), 'last-words');
          name(w, s, nd.x, nd.z, LAST_WORDS.passRange);
        }
      }
      w.namedDeathCount = 0;

      let named = 0;
      for (let i = 0; i < v.count; i++) if (v.states[i]! & STATE_BIT.named) named++;
      const cd = LAST_WORDS.cooldown * w.mods.cooldown;
      if (named < max) {
        if (timer.tick(dt, cd)) {
          if (name(w, s, h.x, h.z, LAST_WORDS.range)) {
            w.emit({ type: 'cast', skill: 'last-words', x: h.x, z: h.z, yaw: h.yaw });
            w.candleCasts.push({ skill: 'last-words', x: h.x, z: h.z, yaw: h.yaw });
          } else {
            timer.t = 0.3; // nobody in reach: look again soon
          }
        }
      } else if (timer.t > 0) {
        timer.t = Math.max(0, timer.t - dt);
      }
      rt.cooldown01 = named >= max ? 1 : timer.frac(cd);

      for (const c of carves) {
        if (c.t >= 1) continue;
        c.t += dt / LAST_WORDS.carveTime;
        const i = w.en.find(c.enemyId);
        if (i >= 0) {
          c.x = v.x[i]!;
          c.z = v.z[i]!;
        }
        const tall = i >= 0 && w.en.flags[i]! & F_ELITE ? 3.6 : 2.2;
        w.actors.put(c.id, 'last-words', 'epitaph', c.x, tall, c.z, 0, c.t, 1);
      }
    },
    echo(w: World, s: OwnedSkill, x: number, z: number) {
      name(w, s, x, z, LAST_WORDS.range);
    },
    dispose(w: World) {
      const v = w.en.view;
      for (let i = 0; i < v.count; i++) v.states[i]! &= ~STATE_BIT.named;
    },
  };
  return rt;
}

/**
 * Last Words (Candle, mark). Carves an epitaph on the strongest enemy nearby; it is Named until
 * it dies, and the Named take more damage from everything.
 *
 * Ranks (content/skills.ts): 2 +50% carving damage · 3 two enemies are Named at once · 4 the
 * Named take 50% more damage, up from 25% · 5 when the Named dies, the name passes to the
 * strongest enemy near it.
 * Oath, Here Lies: when the Named dies it bursts, hitting everything near it for a quarter of
 * its full life (elites and the Bell-Eater take a heavy blow instead).
 * Gear, Epitaph Mask: an elite is named first whenever one is near.
 * Awakened Oath, Roll Call (Whetstone): three enemies are Named at once, and each carve cuts every
 * Named in reach.
 * If the carve itself kills, the name goes to the next strongest at once (any rank), so a cast
 * is never wasted on a weak one.
 */
import { GEAR } from '../../content/gear';
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import { HEAVY_BLOW, type World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const LAST_WORDS = {
  damage: 40,
  cooldown: 4.5,
  range: 12,
  /** Extra damage the Named take from everything (rank 4 doubles it). */
  namedBonus: 0.25,
  namedBonusHigh: 0.5,
  /** Here Lies: the burst's radius and its share of the Named's full life. */
  burstRadius: 4,
  burstShare: 0.25,
  /** Epitaph Mask: an elite this near is named first. */
  maskRange: GEAR['epitaph-mask'].params.range ?? 20,
  /** The name passes within this range. */
  passRange: 10,
  carveTime: 0.5,
  /** With every name given, the carve cuts a Named again if one is this near. */
  recarveRange: 16,
  /** Roll Call: how many are Named at once. */
  rollCall: 3,
} as const;

const RANK_DAMAGE = [[2, 1.5]] as const;

export function createLastWords(): SkillRuntime {
  const timer = new Timer(1.5);
  const carves = Array.from({ length: 6 }, () => ({ id: 0, t: 1, x: 0, z: 0, enemyId: 0 }));
  let next = 0;
  let max = 1;

  /** The epitaph that hangs over a carved enemy for a moment. */
  const showCarve = (w: World, enemyId: number, x: number, z: number): void => {
    const c = carves[next++ % carves.length]!;
    c.id = w.uid();
    c.t = 0;
    c.enemyId = enemyId;
    c.x = x;
    c.z = z;
  };

  /** The one to name: an elite first with the Epitaph Mask, otherwise the strongest in range. */
  const pick = (w: World, x: number, z: number, range: number): number => {
    if (w.flags.epitaphMask) {
      const e = w.nearestElite(x, z, LAST_WORDS.maskRange);
      if (e >= 0 && !(w.en.view.states[e]! & STATE_BIT.named)) return e;
    }
    return w.strongest(x, z, range, STATE_BIT.named);
  };

  /**
   * Carves (at `strength` of the carve's damage) and names. `mark` false only carves (the
   * Ossuary Choir's repeat when every name is already given).
   */
  const name = (
    w: World,
    s: OwnedSkill,
    x: number,
    z: number,
    range: number,
    strength: number,
    mark: boolean,
  ): boolean => {
    let i = pick(w, x, z, range);
    if (i < 0) return false;
    const v = w.en.view;
    // The carve strikes first. If it kills, the name passes to the next strongest unhurt, so
    // a Named always lives long enough to be cashed in.
    const dmg =
      LAST_WORDS.damage * strength * harder(s, RANK_DAMAGE) * w.power(['mark'], endlessOf(s));
    if (dmg > 0 && w.hit(i, dmg, 'last-words')) {
      i = pick(w, x, z, range);
      if (i < 0) return true;
    }
    if (!mark) return true;
    v.states[i]! |= STATE_BIT.named;
    w.state('named', v.id[i]!, v.x[i]!, v.z[i]!);
    showCarve(w, v.id[i]!, v.x[i]!, v.z[i]!);
    return true;
  };

  /** Carves the Named nearest you again (no new name). False when none is in reach. */
  const recarve = (w: World, s: OwnedSkill, strength: number): boolean => {
    const v = w.en.view;
    const h = w.hero;
    let best = -1;
    let bestD = LAST_WORDS.recarveRange * LAST_WORDS.recarveRange;
    for (let i = 0; i < v.count; i++) {
      if (!(v.states[i]! & STATE_BIT.named) || !w.en.alive(i)) continue;
      const d = (v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) return false;
    const dmg =
      LAST_WORDS.damage * strength * harder(s, RANK_DAMAGE) * w.power(['mark'], endlessOf(s));
    showCarve(w, v.id[best]!, v.x[best]!, v.z[best]!);
    w.hit(best, dmg, 'last-words');
    return true;
  };

  /** Roll Call: one carve on every Named in reach. True if any was cut. */
  const cutAll = (w: World, s: OwnedSkill): boolean => {
    const v = w.en.view;
    const h = w.hero;
    const dmg = LAST_WORDS.damage * harder(s, RANK_DAMAGE) * w.power(['mark'], endlessOf(s));
    const r2 = LAST_WORDS.recarveRange * LAST_WORDS.recarveRange;
    let any = false;
    for (let i = 0; i < v.count; i++) {
      if (!(v.states[i]! & STATE_BIT.named) || !w.en.alive(i)) continue;
      if ((v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2 > r2) continue;
      showCarve(w, v.id[i]!, v.x[i]!, v.z[i]!);
      w.hit(i, dmg, 'last-words');
      any = true;
    }
    return any;
  };

  const rt: SkillRuntime = {
    id: 'last-words',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      w.namedBonus = rank >= 4 ? LAST_WORDS.namedBonusHigh : LAST_WORDS.namedBonus;
      max = oath === 'awakened' ? LAST_WORDS.rollCall : rank >= 3 ? 2 : 1;
      const v = w.en.view;
      const h = w.hero;

      // The Named that died since the last step. Rank 5: the name passes to the strongest near
      // it. Here Lies: it bursts for a quarter of its full life (a heavy blow to elites).
      const deaths = w.namedDeathCount;
      w.namedDeathCount = 0;
      for (let d = 0; d < deaths; d++) {
        const nd = w.namedDeaths[d]!;
        const nx = nd.x;
        const nz = nd.z;
        if (oath === 'oath') {
          const burst = nd.hpMax * LAST_WORDS.burstShare;
          const n = w.grid.query(w.en, nx, nz, LAST_WORDS.burstRadius, w.q0);
          for (let k = 0; k < n; k++) {
            const i = w.q0[k]!;
            const elite = (w.en.flags[i]! & F_ELITE) !== 0;
            w.hit(i, elite ? Math.min(burst, HEAVY_BLOW) : burst, 'last-words');
          }
          w.cast('last-words', nx, nz, 0);
        }
        if (rank >= 5) name(w, s, nx, nz, LAST_WORDS.passRange, 0, true);
      }

      let named = 0;
      for (let i = 0; i < v.count; i++) if (v.states[i]! & STATE_BIT.named) named++;
      const cd = LAST_WORDS.cooldown * w.cdMul;
      if (timer.tick(dt, cd)) {
        // A free name goes to the strongest; with every name given, the carve cuts a Named
        // again, so the skill never sits idle while its mark lives.
        let done = named < max ? name(w, s, h.x, h.z, LAST_WORDS.range, 1, true) : recarve(w, s, 1);
        // Roll Call: every free name is given at once.
        if (oath === 'awakened' && done) {
          for (let k = named + 1; k < max; k++) {
            if (!name(w, s, h.x, h.z, LAST_WORDS.range, 1, true)) break;
          }
        }
        // Roll Call: the carve cuts every Named in reach.
        if (oath === 'awakened' && cutAll(w, s)) done = true;
        if (done) {
          w.cast('last-words', h.x, h.z, h.yaw);
          w.noteCandleCast('last-words', h.x, h.z, h.yaw);
        } else {
          timer.t = 0.3; // nobody in reach: look again soon
        }
      }
      rt.cooldown01 = timer.frac(cd);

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
    echo(w: World, s: OwnedSkill, x: number, z: number, _yaw: number, strength: number) {
      // The choir's repeat carves again; it gives a name only if one is still free.
      const v = w.en.view;
      let named = 0;
      for (let i = 0; i < v.count; i++) if (v.states[i]! & STATE_BIT.named) named++;
      if (named < max) name(w, s, x, z, LAST_WORDS.range, strength, true);
      else recarve(w, s, strength);
    },
    dispose(w: World) {
      const v = w.en.view;
      for (let i = 0; i < v.count; i++) v.states[i]! &= ~STATE_BIT.named;
    },
  };
  return rt;
}

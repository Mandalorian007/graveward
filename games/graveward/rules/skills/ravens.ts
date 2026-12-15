/**
 * Murder of Ravens (Bone, summon). Ravens circle over you and dive on the dead.
 * Uses Named: the ravens dive at the Named first ("Carrion call").
 * Uses Pinned: the ravens hit the Pinned twice as hard ("Pecked where they stand").
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 two more ravens · 4 +40% damage, and dives on
 * the Pinned hit three times as hard, up from twice · 5 each dive also hits a second enemy
 * close by.
 * Oath, Unkindness: the flock leaves you and circles the Named, diving at it without pause
 * until it dies.
 * Awakened Oath, Feast (Black Ribbon): each kill by the flock calls another raven for eight
 * seconds, up to twelve in all.
 */
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime } from './common';

export const RAVENS = {
  count: 3,
  countMore: 2,
  max: 8,
  damage: 34,
  cooldown: 1.7,
  orbit: 1.8,
  orbitSpeed: 2.6,
  height: 3.2,
  /** Dive and return speed, metres per second. */
  diveSpeed: 18,
  reach: 10,
  pinnedMul: 2,
  /** Rank 4. */
  pinnedMulHigh: 3,
  /** Rank 5: the second enemy is within this of the first. */
  secondReach: 2.5,
  /** Unkindness: seconds a raven waits between dives at the Named, and how far the flock goes. */
  unkindPause: 0.3,
  unkindReach: 26,
  /** Feast: seconds a called raven stays, and the most ravens there can be. */
  feastFor: 8,
  feastMax: 12,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

const MAX = RAVENS.feastMax;

export function createRavens(): SkillRuntime {
  const id = new Uint32Array(MAX);
  const x = new Float32Array(MAX);
  const y = new Float32Array(MAX);
  const z = new Float32Array(MAX);
  const yaw = new Float32Array(MAX);
  const timer = new Float32Array(MAX);
  /** 0 circling, 1 diving, 2 returning. */
  const mode = new Uint8Array(MAX);
  const target = new Uint32Array(MAX);
  let n = 0;
  let angle = 0;
  /** Feast: seconds left for each raven a kill called (0 is a free place). */
  const feastT = new Float32Array(MAX);
  let feasting = false;

  /** One raven strikes enemy i: Named are called out, the Pinned are pecked harder. */
  const strike = (w: World, i: number, dmg: number, pinnedMul: number): boolean => {
    const v = w.en.view;
    const states = v.states[i]!;
    const ex = v.x[i]!;
    const ez = v.z[i]!;
    let amount = dmg;
    let crit = false;
    if (states & STATE_BIT.named) {
      w.chain('carrion-call', 'last-words', 'murder-of-ravens', ex, ez, w.hero.x, w.hero.z);
    }
    if (states & STATE_BIT.pinned) {
      amount *= pinnedMul;
      crit = true;
      w.chain(
        'pecked-where-they-stand',
        w.pinner(i),
        'murder-of-ravens',
        ex,
        ez,
        w.hero.x,
        w.hero.z,
      );
    }
    const killed = w.hit(i, amount, 'murder-of-ravens', crit);
    if (killed && feasting) {
      for (let k = 0; k < MAX; k++) {
        if (feastT[k]! <= 0) {
          feastT[k] = RAVENS.feastFor;
          break;
        }
      }
    }
    return killed;
  };

  /** The Named nearest the hero within the flock's reach, or -1. */
  const findNamed = (w: World): number => {
    const v = w.en.view;
    const h = w.hero;
    let best = -1;
    let bestD = RAVENS.unkindReach * RAVENS.unkindReach;
    for (let i = 0; i < v.count; i++) {
      if (!(v.states[i]! & STATE_BIT.named) || !w.en.alive(i)) continue;
      const d = (v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const pick = (w: World, hx: number, hz: number): number => {
    const v = w.en.view;
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    const c = w.grid.query(w.en, hx, hz, RAVENS.reach, w.q2);
    for (let k = 0; k < c; k++) {
      const i = w.q2[k]!;
      const d = (v.x[i]! - hx) ** 2 + (v.z[i]! - hz) ** 2;
      const st = v.states[i]!;
      const score = st & STATE_BIT.named ? d - 1e4 : st & STATE_BIT.pinned ? d - 1e3 : d;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  };

  const rt: SkillRuntime = {
    id: 'murder-of-ravens',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const h = w.hero;
      feasting = oath === 'awakened';
      let called = 0;
      for (let k = 0; k < MAX; k++) {
        if (feastT[k]! > 0) {
          feastT[k]! -= dt;
          called++;
        }
      }
      const want = Math.min(
        MAX,
        Math.min(
          RAVENS.max,
          RAVENS.count + (rank >= 3 ? RAVENS.countMore : 0) + w.mods.extraSummons,
        ) + (feasting ? called : 0),
      );
      while (n < want) {
        id[n] = w.uid();
        x[n] = h.x;
        y[n] = RAVENS.height;
        z[n] = h.z;
        timer[n] = 0.5 + (n * RAVENS.cooldown) / want;
        mode[n] = 0;
        n++;
      }
      if (n > want) n = want;
      const cd = RAVENS.cooldown * w.cdMul;
      const dmg = RAVENS.damage * harder(s, RANK_DAMAGE) * w.power(['summon'], endlessOf(s));
      const pinnedMul = rank >= 4 ? RAVENS.pinnedMulHigh : RAVENS.pinnedMul;
      const v = w.en.view;
      // Unkindness: while something is Named the flock circles it, not you.
      const prey = oath === 'oath' ? findNamed(w) : -1;
      const cx = prey >= 0 ? v.x[prey]! : h.x;
      const cz = prey >= 0 ? v.z[prey]! : h.z;
      angle += RAVENS.orbitSpeed * dt;
      let ready = 1;
      for (let r = 0; r < n; r++) {
        const a = angle + (r * Math.PI * 2) / n;
        const ox = cx + Math.sin(a) * RAVENS.orbit;
        const oz = cz + Math.cos(a) * RAVENS.orbit;
        if (mode[r] === 0) {
          // Glide to the circle (the flock crosses the yard when it leaves you for the Named).
          const gx = ox - x[r]!;
          const gz = oz - z[r]!;
          const gd = Math.hypot(gx, gz);
          const gs = RAVENS.diveSpeed * dt;
          if (gd <= gs) {
            x[r] = ox;
            z[r] = oz;
          } else {
            x[r]! += (gx / gd) * gs;
            z[r]! += (gz / gd) * gs;
          }
          y[r] = RAVENS.height;
          yaw[r] = a + Math.PI / 2;
          if (prey >= 0 && timer[r]! > RAVENS.unkindPause) timer[r] = RAVENS.unkindPause;
          timer[r]! -= dt;
          if (timer[r]! <= 0) {
            const t = prey >= 0 ? prey : pick(w, h.x, h.z);
            if (t >= 0) {
              mode[r] = 1;
              target[r] = v.id[t]!;
              timer[r] = cd;
            } else {
              timer[r] = 0.25;
            }
          }
          ready = Math.min(ready, timer[r]! / cd);
        } else {
          let tx = ox;
          let ty: number = RAVENS.height;
          let tz = oz;
          let ti = -1;
          if (mode[r] === 1) {
            ti = w.en.find(target[r]!);
            if (ti < 0 || !w.en.alive(ti)) mode[r] = 2;
            else {
              tx = v.x[ti]!;
              tz = v.z[ti]!;
              ty = 0.8;
            }
          }
          const dx = tx - x[r]!;
          const dy = ty - y[r]!;
          const dz = tz - z[r]!;
          const d = Math.hypot(dx, dy, dz);
          const st = RAVENS.diveSpeed * dt;
          if (d > 0.01) yaw[r] = Math.atan2(dx, dz);
          if (d <= st + 0.3) {
            if (mode[r] === 1 && ti >= 0) {
              const ex = v.x[ti]!;
              const ez = v.z[ti]!;
              const tid = v.id[ti]!;
              strike(w, ti, dmg, pinnedMul);
              if (rank >= 5) {
                // The dive also hits a second enemy close by.
                const c = w.grid.query(w.en, ex, ez, RAVENS.secondReach, w.q2);
                let second = -1;
                let secondD = Number.POSITIVE_INFINITY;
                for (let k = 0; k < c; k++) {
                  const j = w.q2[k]!;
                  if (v.id[j] === tid) continue;
                  const d = (v.x[j]! - ex) ** 2 + (v.z[j]! - ez) ** 2;
                  if (d < secondD) {
                    secondD = d;
                    second = j;
                  }
                }
                if (second >= 0) strike(w, second, dmg, pinnedMul);
              }
              w.cast('murder-of-ravens', ex, ez, yaw[r]!);
              mode[r] = 2;
            } else {
              mode[r] = 0;
            }
          } else {
            x[r]! += (dx / d) * st;
            y[r]! += (dy / d) * st;
            z[r]! += (dz / d) * st;
          }
        }
        const t = mode[r] === 0 ? 0 : mode[r] === 1 ? 0.5 : 1;
        w.actors.put(id[r]!, 'murder-of-ravens', 'raven', x[r]!, y[r]!, z[r]!, yaw[r]!, t, 1);
      }
      rt.cooldown01 = Math.max(ready, 0);
    },
    dispose() {
      n = 0;
      feastT.fill(0);
    },
  };
  return rt;
}

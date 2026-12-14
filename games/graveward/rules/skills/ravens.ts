/**
 * Murder of Ravens (Bone, summon). Ravens circle over you and dive on the dead.
 * Uses Named: they go for the Named first, and strike them harder ("Carrion call").
 * Uses Pinned: a raven pecks the pinned for a critical hit ("Pecked where they stand").
 *
 * Ranks (rules-core's reading until content lands): 2 +40% damage · 3 two more ravens ·
 * 4 +40% damage · 5 each dive strikes twice.
 * Oath, Unkindness: a raven that kills dives again at once.
 */
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime } from './common';

export const RAVENS = {
  count: 3,
  countMore: 2,
  max: 8,
  damage: 13,
  cooldown: 2.0,
  orbit: 1.8,
  orbitSpeed: 2.6,
  height: 3.2,
  /** Dive and return speed, metres per second. */
  diveSpeed: 18,
  reach: 10,
  namedMul: 1.5,
  pinnedMul: 2,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

const MAX = RAVENS.max;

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
      const want = Math.min(
        MAX,
        RAVENS.count + (rank >= 3 ? RAVENS.countMore : 0) + w.mods.extraSummons,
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
      const cd = RAVENS.cooldown * w.mods.cooldown;
      const dmg = RAVENS.damage * harder(s, RANK_DAMAGE) * w.power(['summon'], endlessOf(s));
      const strikes = rank >= 5 ? 2 : 1;
      const v = w.en.view;
      angle += RAVENS.orbitSpeed * dt;
      let ready = 1;
      for (let r = 0; r < n; r++) {
        const a = angle + (r * Math.PI * 2) / n;
        const ox = h.x + Math.sin(a) * RAVENS.orbit;
        const oz = h.z + Math.cos(a) * RAVENS.orbit;
        if (mode[r] === 0) {
          x[r] = ox;
          z[r] = oz;
          y[r] = RAVENS.height;
          yaw[r] = a + Math.PI / 2;
          timer[r]! -= dt;
          if (timer[r]! <= 0) {
            const t = pick(w, h.x, h.z);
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
              const states = v.states[ti]!;
              const ex = v.x[ti]!;
              const ez = v.z[ti]!;
              let amount = dmg;
              let crit = false;
              if (states & STATE_BIT.named) {
                amount *= RAVENS.namedMul;
                w.chain('carrion-call', 'last-words', 'murder-of-ravens', ex, ez);
              } else if (states & STATE_BIT.pinned) {
                amount *= RAVENS.pinnedMul;
                crit = true;
                w.chain('pecked-where-they-stand', w.pinner(ti), 'murder-of-ravens', ex, ez);
              }
              let killed = false;
              for (let k = 0; k < strikes && !killed; k++) {
                killed = w.hit(ti, amount, 'murder-of-ravens', crit);
              }
              w.emit({ type: 'cast', skill: 'murder-of-ravens', x: ex, z: ez, yaw: yaw[r]! });
              const again = killed && oath !== null ? pick(w, ex, ez) : -1;
              if (again >= 0) target[r] = v.id[again]!;
              else mode[r] = 2;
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
    },
  };
  return rt;
}

/**
 * Carrion Verdict (Bone, summon + mark). The union of Last Words and Murder of Ravens.
 *
 * The flock carries the name: one enemy at a time is Named (the strongest near you; an elite
 * first). Every `volley` seconds the whole flock falls on it together. The Pinned take three
 * times the damage, and each raven also pecks one of the dead beside the Named (the Pinned first, for three times the damage). The moment the
 * Named dies, the strongest near where it fell is Named at once and the flock turns to it
 * ("Carrion call" fires from the dead to the next).
 *
 * Actors: 'raven' (as Murder of Ravens draws it) and 'epitaph' (as Last Words draws its carve).
 */
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { endlessOf, type SkillRuntime } from './common';

export const VERDICT = {
  /** Ravens in the flock (Black Ribbon's extra summons add to it). */
  count: 6,
  max: 10,
  damage: 50,
  /** Seconds between the flock's volleys at the Named. */
  volley: 1.4,
  orbit: 2,
  orbitSpeed: 2.4,
  height: 3.4,
  diveSpeed: 22,
  /** The Named is chosen within this of you (an elite first). */
  range: 14,
  /** When the Named dies, the next is chosen within this of where it fell, then of you. */
  passRange: 10,
  namedBonus: 0.5,
  pinnedMul: 3,
  /** Each raven also pecks one of the dead this close to the Named (the Pinned first). */
  peckReach: 3,
  carveTime: 0.6,
} as const;

const MAX = VERDICT.max;

export function createVerdict(): SkillRuntime {
  const id = new Uint32Array(MAX);
  const x = new Float32Array(MAX);
  const y = new Float32Array(MAX);
  const z = new Float32Array(MAX);
  const yaw = new Float32Array(MAX);
  /** 0 circling, 1 diving, 2 returning. */
  const mode = new Uint8Array(MAX);
  let n = 0;
  let angle = 0;
  let volleyT = 1;
  let peckTurn = 0;
  /** The enemy the verdict has Named (by id), 0 for none. */
  let preyId = 0;
  const carve = { id: 0, t: 1, x: 0, z: 0, enemyId: 0 };

  /** Names enemy i (it is already alive and in reach). */
  const name = (w: World, i: number) => {
    const v = w.en.view;
    v.states[i]! |= STATE_BIT.named;
    preyId = v.id[i]!;
    w.state('named', preyId, v.x[i]!, v.z[i]!);
    carve.id = w.uid();
    carve.t = 0;
    carve.enemyId = preyId;
    carve.x = v.x[i]!;
    carve.z = v.z[i]!;
  };

  /** The one to name near (x, z): an elite first, else the strongest. -1 for none. */
  const pick = (w: World, x0: number, z0: number, r: number): number => {
    const e = w.nearestElite(x0, z0, r);
    if (e >= 0) return e;
    return w.strongest(x0, z0, r, STATE_BIT.named);
  };

  /** One raven lands on the Named: a blow, and a peck at one of the Pinned beside it. */
  const strike = (w: World, i: number, dmg: number) => {
    const v = w.en.view;
    const ex = v.x[i]!;
    const ez = v.z[i]!;
    w.chain('carrion-call', 'carrion-verdict', 'carrion-verdict', ex, ez, w.hero.x, w.hero.z);
    const pinned = (v.states[i]! & STATE_BIT.pinned) !== 0;
    w.hit(i, pinned ? dmg * VERDICT.pinnedMul : dmg, 'carrion-verdict', pinned);
    // The peck: one of the Pinned beside the Named if there is one, else any one of the dead,
    // taken in turn so the flock spreads its pecks.
    const c = w.grid.query(w.en, ex, ez, VERDICT.peckReach, w.q2);
    let any = -1;
    for (let k = 0; k < c; k++) {
      const j = w.q2[(k + peckTurn) % c]!;
      if (j === i) continue;
      if (v.states[j]! & STATE_BIT.pinned) {
        w.chain(
          'pecked-where-they-stand',
          w.pinner(j),
          'carrion-verdict',
          v.x[j]!,
          v.z[j]!,
          ex,
          ez,
        );
        w.hit(j, dmg * VERDICT.pinnedMul, 'carrion-verdict', true);
        any = -2;
        break;
      }
      if (any === -1) any = j;
    }
    peckTurn++;
    if (any >= 0) w.hit(any, dmg, 'carrion-verdict');
  };

  const rt: SkillRuntime = {
    id: 'carrion-verdict',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const h = w.hero;
      const v = w.en.view;
      w.namedBonus = VERDICT.namedBonus;
      const want = Math.min(MAX, VERDICT.count + w.mods.extraSummons);
      while (n < want) {
        id[n] = w.uid();
        x[n] = h.x;
        y[n] = VERDICT.height;
        z[n] = h.z;
        mode[n] = 0;
        n++;
      }
      if (n > want) n = want;

      // The Named that died: the next is Named at once, from where it fell.
      const deaths = w.namedDeathCount;
      w.namedDeathCount = 0;
      let prey = preyId ? w.en.find(preyId) : -1;
      if (prey >= 0 && (!w.en.alive(prey) || !(v.states[prey]! & STATE_BIT.named))) prey = -1;
      if (prey < 0) {
        let fx = h.x;
        let fz = h.z;
        let fromDeath = false;
        if (deaths > 0) {
          const d = w.namedDeaths[deaths - 1]!;
          fx = d.x;
          fz = d.z;
          fromDeath = true;
        }
        let i = fromDeath ? pick(w, fx, fz, VERDICT.passRange) : -1;
        if (i < 0) i = pick(w, h.x, h.z, VERDICT.range);
        if (i >= 0) {
          name(w, i);
          prey = i;
          if (fromDeath) {
            // The verdict passes: the arc runs from the fallen to the next.
            w.chain('carrion-call', 'carrion-verdict', 'carrion-verdict', v.x[i]!, v.z[i]!, fx, fz);
            // The flock turns at once.
            volleyT = Math.min(volleyT, 0.15);
          }
        } else preyId = 0;
      }

      const cd = VERDICT.volley * w.cdMul;
      volleyT -= dt;
      if (volleyT <= 0) {
        if (prey >= 0) {
          for (let r = 0; r < n; r++) mode[r] = 1;
          w.cast('carrion-verdict', v.x[prey]!, v.z[prey]!, h.yaw);
          volleyT = cd;
        } else volleyT = 0.25;
      }
      rt.cooldown01 = Math.max(0, Math.min(1, volleyT / cd));

      const dmg = VERDICT.damage * w.power(['summon', 'mark'], endlessOf(s));
      angle += VERDICT.orbitSpeed * dt;
      const cx = h.x;
      const cz = h.z;
      for (let r = 0; r < n; r++) {
        const a = angle + (r * Math.PI * 2) / n;
        const ox = cx + Math.sin(a) * VERDICT.orbit;
        const oz = cz + Math.cos(a) * VERDICT.orbit;
        let tx = ox;
        let ty: number = VERDICT.height;
        let tz = oz;
        if (mode[r] === 1) {
          if (prey < 0) mode[r] = 2;
          else {
            tx = v.x[prey]!;
            tz = v.z[prey]!;
            ty = 0.8;
          }
        }
        const dx = tx - x[r]!;
        const dy = ty - y[r]!;
        const dz = tz - z[r]!;
        const d = Math.hypot(dx, dy, dz);
        const st = VERDICT.diveSpeed * dt;
        if (d > 0.01) yaw[r] = mode[r] === 0 ? a + Math.PI / 2 : Math.atan2(dx, dz);
        if (d <= st + 0.3) {
          x[r] = tx;
          y[r] = ty;
          z[r] = tz;
          if (mode[r] === 1 && prey >= 0) {
            strike(w, prey, dmg);
            mode[r] = 2;
            // The Named may have died under this raven: the rest of the flock turns back.
            if (!w.en.alive(prey) || !(v.states[prey]! & STATE_BIT.named)) prey = -1;
          } else if (mode[r] === 2) mode[r] = 0;
        } else {
          x[r]! += (dx / d) * st;
          y[r]! += (dy / d) * st;
          z[r]! += (dz / d) * st;
        }
        const t = mode[r] === 0 ? 0 : mode[r] === 1 ? 0.5 : 1;
        w.actors.put(id[r]!, 'carrion-verdict', 'raven', x[r]!, y[r]!, z[r]!, yaw[r]!, t, 1);
      }

      if (carve.t < 1) {
        carve.t += dt / VERDICT.carveTime;
        const i = w.en.find(carve.enemyId);
        if (i >= 0) {
          carve.x = v.x[i]!;
          carve.z = v.z[i]!;
        }
        const tall = i >= 0 && w.en.flags[i]! & F_ELITE ? 3.6 : 2.2;
        w.actors.put(carve.id, 'carrion-verdict', 'epitaph', carve.x, tall, carve.z, 0, carve.t, 1);
      }
    },
    dispose(w: World) {
      n = 0;
      preyId = 0;
      const v = w.en.view;
      for (let i = 0; i < v.count; i++) v.states[i]! &= ~STATE_BIT.named;
    },
  };
  return rt;
}

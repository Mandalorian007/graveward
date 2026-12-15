/**
 * Deathwatch (Candle, summon). A vow, earned by a full minute inside candlelight.
 *
 * A swarm of deathwatch beetles leaves you and hunts the nearest elite (the thickest crowd when
 * there is none). On it, the swarm bites on every tick of its clock, and the clock ticks faster
 * and louder the weaker the elite gets: a slow knock on a fresh Grave Knight, a rattle on a
 * dying one. Each bite is a `cast` event, which audio plays as the tick.
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 a second swarm · 4 +40% damage · 5 bites twice as
 * fast below half life.
 *
 * Actor 'swarm': t is the tick's phase (0 at a bite, rising to 1), scale is how weak its prey is
 * (0 fresh .. 1 nearly dead), which fx draws as the bone-white pulse.
 */
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { endlessOf, harder, rankOf, type SkillRuntime } from './common';

export const DEATHWATCH = {
  damage: 16,
  /** Seconds between bites on a fresh elite, and on a nearly dead one. */
  slow: 0.9,
  fast: 0.18,
  /** Rank 5: below half life, the bites come twice as fast. */
  frenzy: 0.5,
  speed: 7,
  /** The swarm hunts within this of you; it bites within `bite` of its prey. */
  reach: 22,
  bite: 1.2,
  /** Common dead a bite also hits around a non-elite target. */
  splash: 1.6,
  height: 0.5,
  /** Seconds between looking for prey. */
  look: 0.4,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

const SWARMS = 2;

export function createDeathwatch(): SkillRuntime {
  const id = new Uint32Array(SWARMS);
  const x = new Float32Array(SWARMS);
  const z = new Float32Array(SWARMS);
  const yaw = new Float32Array(SWARMS);
  const preyId = new Uint32Array(SWARMS);
  const clock = new Float32Array(SWARMS);
  const phase = new Float32Array(SWARMS);
  const weak = new Float32Array(SWARMS);
  const look = new Float32Array(SWARMS);
  let n = 0;

  const rt: SkillRuntime = {
    id: 'deathwatch',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const h = w.hero;
      const v = w.en.view;
      const rank = rankOf(s);
      const want = rank >= 3 ? 2 : 1;
      while (n < want) {
        id[n] = w.uid();
        x[n] = h.x + (n ? -1 : 1);
        z[n] = h.z;
        preyId[n] = 0;
        clock[n] = DEATHWATCH.slow;
        look[n] = 0;
        n++;
      }
      const dmg = DEATHWATCH.damage * harder(s, RANK_DAMAGE) * w.power(['summon'], endlessOf(s));
      let minFrac = 1;
      for (let k = 0; k < n; k++) {
        let i = preyId[k] ? w.en.find(preyId[k]!) : -1;
        if (i >= 0 && !w.en.alive(i)) i = -1;
        look[k]! -= dt;
        if (i < 0 || (look[k]! <= 0 && !(w.en.flags[i]! & F_ELITE))) {
          look[k] = DEATHWATCH.look;
          // An elite first; the second swarm takes another elite if there is one.
          i = w.nearestElite(x[k]!, z[k]!, DEATHWATCH.reach);
          if (k === 1 && n > 1 && i >= 0 && v.id[i] === preyId[0]) {
            // No other elite: the second swarm takes the crowd instead.
            i = otherElite(w, x[k]!, z[k]!, preyId[0]!);
          }
          if (i < 0) i = w.densest(h.x, h.z, DEATHWATCH.reach * 0.6);
          preyId[k] = i >= 0 ? v.id[i]! : 0;
        }

        let tx = h.x + Math.sin(k * 3) * 1.2;
        let tz = h.z + Math.cos(k * 3) * 1.2;
        const elite = i >= 0 && (w.en.flags[i]! & F_ELITE) !== 0;
        weak[k] = elite ? 1 - v.hp01[i]! : 0;
        if (i >= 0) {
          tx = v.x[i]!;
          tz = v.z[i]!;
        }
        const dx = tx - x[k]!;
        const dz = tz - z[k]!;
        const d = Math.hypot(dx, dz);
        const st = DEATHWATCH.speed * dt;
        if (d > 0.05) yaw[k] = Math.atan2(dx, dz);
        if (d > st) {
          x[k]! += (dx / d) * st;
          z[k]! += (dz / d) * st;
        } else {
          x[k] = tx;
          z[k] = tz;
        }

        // The clock: slower on the fresh, a rattle on the dying.
        const hp = elite ? v.hp01[i]! : 1;
        let every = DEATHWATCH.fast + (DEATHWATCH.slow - DEATHWATCH.fast) * hp;
        if (rank >= 5 && elite && hp < DEATHWATCH.frenzy) every *= 0.5;
        every *= w.cdMul;
        clock[k]! -= dt;
        if (clock[k]! <= 0) {
          // Carry the remainder, so the beat holds its tempo whatever the step length.
          clock[k] = Math.max(clock[k]! + every, every * 0.5);
          if (i >= 0 && d <= DEATHWATCH.bite + 0.5) {
            w.cast('deathwatch', x[k]!, z[k]!, yaw[k]!);
            if (elite) w.hit(i, dmg, 'deathwatch');
            else {
              const c = w.grid.query(w.en, x[k]!, z[k]!, DEATHWATCH.splash, w.q1);
              for (let q = 0; q < c; q++) w.hit(w.q1[q]!, dmg * 0.5, 'deathwatch');
            }
          }
        }
        phase[k] = 1 - Math.max(0, Math.min(1, clock[k]! / every));
        if (elite) minFrac = Math.min(minFrac, clock[k]! / every);
        w.actors.put(
          id[k]!,
          'deathwatch',
          'swarm',
          x[k]!,
          DEATHWATCH.height,
          z[k]!,
          yaw[k]!,
          Math.min(phase[k]!, 0.999),
          weak[k]!,
        );
      }
      rt.cooldown01 = Math.max(0, Math.min(1, minFrac));
    },
    dispose() {
      n = 0;
    },
  };
  return rt;
}

/** The nearest elite to (x, z) other than the one with id `skip`. */
function otherElite(w: World, x: number, z: number, skip: number): number {
  const v = w.en.view;
  let best = -1;
  let bd = DEATHWATCH.reach * DEATHWATCH.reach;
  for (let i = 0; i < v.count; i++) {
    if (!(w.en.flags[i]! & F_ELITE) || v.id[i] === skip || !w.en.alive(i)) continue;
    const d = (v.x[i]! - x) ** 2 + (v.z[i]! - z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

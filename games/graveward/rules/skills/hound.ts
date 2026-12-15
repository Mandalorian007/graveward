/**
 * Restless Hound (Bone, summon). A bone hound keeps at your heel. Each hunt it runs down one of
 * the dead, bites it and drags it back to you; between hunts it guards your feet (it snaps at one
 * of the dead within `guard` of you, at most every `snap` seconds) and fetches soul shards (a
 * shard the hound reaches flies to you).
 * Uses Fresh graves: one more hound claws out of a fresh grave near you for each hunt, and
 * crumbles when its hunt is done ("Up from the grave").
 * Uses Named: the hound goes for the Named first and bites them twice as hard ("Run to ground").
 *
 * It drags the common dead only: an elite, the Bell-Eater or anything Pinned is bitten where it
 * stands. It picks the toughest of the common dead in reach (so a brute before a shambler).
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 a second hound · 4 +40% damage, and the hound
 * bites again as it lets go · 5 each hound drags two more of the dead along with its prey.
 * Oath, Marrow Pack: whatever a hound kills gets up as one more hound for a single hunt.
 * Awakened Oath, Wild Hunt (Black Ribbon): the hounds stop dragging. Each hunt, a hound runs
 * down `wild` of the dead in turn, biting each, then comes back to heel.
 *
 * Actors: 'hound'. x,z, y = 0, yaw = heading, scale = 0..1 as it claws out or crumbles (else 1),
 * t = what it is doing: 0 standing at heel, 0.2 trotting, 0.4 running prey down, 0.6 dragging,
 * 0.8 clawing out of the ground, 1 crumbling.
 */
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const HOUND = {
  count: 1,
  /** Hounds that stay (rank 3 and Black Ribbon add to `count`). */
  most: 5,
  /** Every hound at once, the ones that rise for a single hunt included. */
  max: 10,
  bite: 115,
  cooldown: 2.6,
  speed: 13,
  dragSpeed: 9,
  /** Prey is picked within this of you. */
  reach: 11,
  /** Where a hound waits, and how near you it lets its prey go. */
  heel: 1.5,
  drop: 3.2,
  jaws: 0.7,
  namedMul: 2,
  /** Rank 5: the two more are within this of the prey. */
  pack: 2,
  packReach: 1.9,
  /** A shard within `grab` of a hound flies to you; a hound at heel goes out this far for one. */
  grab: 1.5,
  fetchReach: 15,
  /** Up from the grave. */
  graveReach: 9,
  rise: 0.45,
  crumble: 0.4,
  /** Seconds dropped prey stays dazed in front of you. */
  daze: 2,
  /** Wild Hunt: the dead each hound bites in one hunt. */
  wild: 8,
  /**
   * At heel: one of the dead within `guard` metres of you is snapped at (bitten as in a hunt,
   * dragged off you if it lives), by one hound at a time, no sooner than `snap` seconds after the
   * last snap. A hunt that falls due takes a snapping hound with it.
   */
  guard: 1.8,
  snap: 0.8,
  /** Wild Hunt: a snap runs on, like the hunt, through this many of the dead. */
  wildSnap: 3,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

/** A grave the hound has risen from (a bit on `Ground.used`, beside the candle's and the plot's). */
export const USED_BY_HOUND = 4;

const MAX = HOUND.max;
const HELD = 1 + HOUND.pack;
const WILD = HOUND.wild;

const IDLE = 0;
const CHASE = 1;
const DRAG = 2;
const RISE = 3;
const CRUMBLE = 4;

export function createHound(): SkillRuntime {
  const timer = new Timer(1.2);
  const live = new Uint8Array(MAX);
  /** 1: it rose for a single hunt and crumbles after it. */
  const temp = new Uint8Array(MAX);
  const id = new Uint32Array(MAX);
  const x = new Float32Array(MAX);
  const z = new Float32Array(MAX);
  const yaw = new Float32Array(MAX);
  const mode = new Uint8Array(MAX);
  const t = new Float32Array(MAX);
  const moving = new Uint8Array(MAX);
  /** Wild Hunt: bites left in this hunt, and the dead already bitten in it (never twice). */
  const left = new Uint8Array(MAX);
  const ran = new Uint32Array(MAX * WILD);
  /** Enemy ids in its jaws (0 = none); the first is the prey it chases. */
  const prey = new Uint32Array(MAX * HELD);
  /** Hound k is on a snap (a guard bite), not a hunt: a hunt that falls due takes it over. */
  const snapping = new Uint8Array(MAX);
  /** Seconds until a hound may snap again at the dead that reach you (one for the pack). */
  let snapT = 0;

  const spawn = (w: World, px: number, pz: number, single: boolean): number => {
    for (let k = 0; k < MAX; k++) {
      if (live[k]) continue;
      live[k] = 1;
      temp[k] = single ? 1 : 0;
      id[k] = w.uid();
      x[k] = px;
      z[k] = pz;
      yaw[k] = w.hero.yaw;
      mode[k] = single ? RISE : IDLE;
      t[k] = single ? HOUND.rise : 0;
      left[k] = HOUND.wild;
      snapping[k] = 0;
      for (let p = 0; p < HELD; p++) prey[k * HELD + p] = 0;
      return k;
    }
    return -1;
  };

  /** Its hunt is over: a hound that stays goes to heel, one that rose for the hunt crumbles. */
  const rest = (k: number) => {
    snapping[k] = 0;
    for (let p = 0; p < HELD; p++) prey[k * HELD + p] = 0;
    if (temp[k]) {
      mode[k] = CRUMBLE;
      t[k] = HOUND.crumble;
    } else mode[k] = IDLE;
  };

  const bitten = (k: number, eid: number): boolean => {
    for (let p = 0; p < HOUND.wild - left[k]!; p++) if (ran[k * WILD + p] === eid) return true;
    return false;
  };

  const claimed = (eid: number): boolean => {
    for (let k = 0; k < MAX; k++) {
      if (!live[k]) continue;
      for (let p = 0; p < HELD; p++) if (prey[k * HELD + p] === eid) return true;
    }
    return false;
  };

  /**
   * The prey for a hound at (fx, fz): the Named first, then the toughest of the common dead
   * within reach of you (the nearest of equals), then an elite if nothing else stands.
   */
  const pick = (w: World, fx: number, fz: number, hunter = -1): number => {
    const v = w.en.view;
    const h = w.hero;
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    const c = w.grid.query(w.en, h.x, h.z, HOUND.reach, w.q2);
    for (let q = 0; q < c; q++) {
      const i = w.q2[q]!;
      if (claimed(v.id[i]!) || (hunter >= 0 && bitten(hunter, v.id[i]!))) continue;
      const d = Math.hypot(v.x[i]! - fx, v.z[i]! - fz);
      let score = d - Math.min(w.en.hpMax[i]!, 400) * 0.5;
      if (w.en.flags[i]! & F_ELITE) score = d + 1e4;
      if (v.states[i]! & STATE_BIT.named) score = d - 1e5;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  };

  /** The nearest of the dead within `guard` of you that no hound has in its jaws, or -1. */
  const guardTarget = (w: World): number => {
    const v = w.en.view;
    const h = w.hero;
    let best = -1;
    let bd = Number.POSITIVE_INFINITY;
    const c = w.grid.query(w.en, h.x, h.z, HOUND.guard, w.q2);
    for (let q = 0; q < c; q++) {
      const i = w.q2[q]!;
      if (claimed(v.id[i]!)) continue;
      const d = (v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };

  /** Moves hound k toward (tx, tz) at `speed`; true when it has arrived within `near`. */
  const run = (k: number, tx: number, tz: number, speed: number, near: number, dt: number) => {
    const dx = tx - x[k]!;
    const dz = tz - z[k]!;
    const d = Math.hypot(dx, dz);
    if (d <= near) return true;
    const st = Math.min(d - near, speed * dt);
    x[k]! += (dx / d) * st;
    z[k]! += (dz / d) * st;
    yaw[k] = Math.atan2(dx, dz);
    moving[k] = 1;
    return d - st <= near + 1e-3;
  };

  let biteDmg = 0;
  let biteOath = false;
  /** Hound k bites enemy i. Returns true if the bite killed it. */
  const bite = (w: World, k: number, i: number): boolean => {
    const v = w.en.view;
    let amount = biteDmg;
    let crit = false;
    const ex = v.x[i]!;
    const ez = v.z[i]!;
    if (v.states[i]! & STATE_BIT.named) {
      amount *= HOUND.namedMul;
      crit = true;
      w.chain('run-to-ground', 'last-words', 'restless-hound', ex, ez, x[k]!, z[k]!);
    }
    const dead = w.hit(i, amount, 'restless-hound', crit);
    // Marrow Pack: what a hound kills gets up as one more hound, for a single hunt.
    if (dead && biteOath) spawn(w, ex, ez, true);
    return dead;
  };

  const rt: SkillRuntime = {
    id: 'restless-hound',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s) === 'oath';
      const wild = oathOf(s) === 'awakened';
      const h = w.hero;
      const en = w.en;
      const v = en.view;
      const dmg = HOUND.bite * harder(s, RANK_DAMAGE) * w.power(['summon'], endlessOf(s));
      const cd = HOUND.cooldown * w.cdMul;

      biteDmg = dmg;
      biteOath = oath;
      snapT = Math.max(0, snapT - dt);

      // The hounds that stay: one, a second at rank 3, and Black Ribbon's.
      const want = Math.min(HOUND.most, HOUND.count + (rank >= 3 ? 1 : 0) + w.mods.extraSummons);
      let have = 0;
      for (let k = 0; k < MAX; k++) if (live[k] && !temp[k]) have++;
      for (; have < want; have++) {
        const side = have % 2 === 0 ? 1 : -1;
        if (spawn(w, h.x + Math.cos(h.yaw) * side * HOUND.heel, h.z, false) < 0) break;
      }
      for (let k = MAX - 1; k >= 0 && have > want; k--) {
        if (live[k] && !temp[k]) {
          live[k] = 0;
          have--;
        }
      }

      // A hunt: every hound at heel goes for prey, and one more claws out of a fresh grave.
      if (timer.tick(dt, cd)) {
        let hunting = false;
        for (let k = 0; k < MAX; k++) {
          if (!live[k] || temp[k] || (mode[k] !== IDLE && !snapping[k])) {
            if (live[k] && !temp[k]) hunting = true;
            continue;
          }
          const i = pick(w, x[k]!, z[k]!);
          if (i < 0) {
            if (snapping[k]) hunting = true;
            continue;
          }
          // A hound on a snap lets go of what it holds and starts the hunt.
          for (let p = 0; p < HELD; p++) prey[k * HELD + p] = 0;
          snapping[k] = 0;
          prey[k * HELD] = v.id[i]!;
          mode[k] = CHASE;
          left[k] = HOUND.wild;
          hunting = true;
          w.cast('restless-hound', x[k]!, z[k]!, yaw[k]!);
        }
        if (!hunting) {
          // Nothing to hunt: try again shortly.
          timer.t = 0.25;
        } else if (w.nearest(h.x, h.z, HOUND.reach) >= 0) {
          const list = w.ground.live;
          let grave = -1;
          let bd = HOUND.graveReach * HOUND.graveReach;
          for (let gi = 0; gi < list.length; gi++) {
            const g = list[gi]!;
            if (g.kind !== 'grave' || g.used & USED_BY_HOUND) continue;
            const d = (g.x - h.x) ** 2 + (g.z - h.z) ** 2;
            if (d < bd) {
              bd = d;
              grave = gi;
            }
          }
          if (grave >= 0) {
            const g = list[grave]!;
            if (spawn(w, g.x, g.z, true) >= 0) {
              g.used |= USED_BY_HOUND;
              w.chain(
                'up-from-the-grave',
                'gravediggers-arc',
                'restless-hound',
                g.x,
                g.z,
                h.x,
                h.z,
                g.skill,
                g.keeper,
              );
            }
          }
        }
      }
      rt.cooldown01 = timer.frac(cd);

      const sh = w.shards.view;
      let slot = 0;
      for (let k = 0; k < MAX; k++) {
        if (!live[k]) continue;
        moving[k] = 0;
        const base = k * HELD;
        switch (mode[k]) {
          case RISE: {
            t[k]! -= dt;
            if (t[k]! <= 0) {
              const i = pick(w, x[k]!, z[k]!);
              if (i < 0) rest(k);
              else {
                prey[base] = v.id[i]!;
                mode[k] = CHASE;
              }
            }
            break;
          }
          case CRUMBLE: {
            t[k]! -= dt;
            if (t[k]! <= 0) live[k] = 0;
            break;
          }
          case CHASE: {
            const i = en.find(prey[base]!);
            if (i < 0 || !en.alive(i)) {
              rest(k);
              break;
            }
            if (!run(k, v.x[i]!, v.z[i]!, HOUND.speed, HOUND.jaws + en.r[i]!, dt)) break;
            if (wild) {
              // Wild Hunt: bite, and run on to the next (never the same one again).
              ran[k * WILD + HOUND.wild - left[k]!] = v.id[i]!;
              left[k] = left[k]! - 1;
              bite(w, k, i);
              prey[base] = 0;
              const next = left[k]! > 0 ? pick(w, x[k]!, z[k]!, k) : -1;
              if (next < 0) rest(k);
              else prey[base] = v.id[next]!;
              break;
            }
            if (bite(w, k, i) || en.flags[i]! & F_ELITE || en.pinT[i]! > 0) {
              rest(k);
              break;
            }
            mode[k] = DRAG;
            if (rank >= 5) {
              // Two more of the dead beside the prey come along.
              let held = 1;
              const c = w.grid.query(en, v.x[i]!, v.z[i]!, HOUND.packReach, w.q2);
              for (let q = 0; q < c && held < HELD; q++) {
                const j = w.q2[q]!;
                if (j === i || en.flags[j]! & F_ELITE || en.pinT[j]! > 0) continue;
                if (claimed(v.id[j]!)) continue;
                prey[base + held++] = v.id[j]!;
              }
            }
            break;
          }
          case DRAG: {
            const there = run(k, h.x, h.z, HOUND.dragSpeed, HOUND.drop, dt);
            // Its prey trails behind it, held by the jaws.
            const bx = -Math.sin(yaw[k]!);
            const bz = -Math.cos(yaw[k]!);
            let held = 0;
            for (let p = 0; p < HELD; p++) {
              const pid = prey[base + p]!;
              if (pid === 0) continue;
              const i = en.find(pid);
              if (i < 0 || !en.alive(i) || en.pinT[i]! > 0) {
                prey[base + p] = 0;
                continue;
              }
              // The prey behind the jaws; the two more at its shoulders.
              const back = HOUND.jaws + en.r[i]! + (held === 0 ? 0 : 0.55);
              const side = held === 0 ? 0 : held === 1 ? 0.85 : -0.85;
              v.x[i] = x[k]! + bx * back + bz * side;
              v.z[i] = z[k]! + bz * back - bx * side;
              en.kx[i] = 0;
              en.kz[i] = 0;
              held++;
              if (there) {
                w.stun(i, HOUND.daze);
                // Rank 4: it bites again as it lets go.
                if (rank >= 4 && p === 0) bite(w, k, i);
              } else w.stun(i, 0.2);
            }
            if (there || held === 0) rest(k);
            break;
          }
          default: {
            // At heel. One of the dead at your feet is snapped at (a short hunt of one bite).
            if (snapT <= 0 && !temp[k]) {
              const i = guardTarget(w);
              if (i >= 0) {
                prey[base] = v.id[i]!;
                mode[k] = CHASE;
                left[k] = wild ? HOUND.wildSnap : 1;
                snapping[k] = 1;
                snapT = HOUND.snap * w.cdMul;
                break;
              }
            }
            // A shard lying out of your reach is fetched; otherwise it keeps beside you.
            let target = -1;
            let bd = Number.POSITIVE_INFINITY;
            const far = (w.mods.pickupRadius + 0.4) ** 2;
            const out = HOUND.fetchReach * HOUND.fetchReach;
            for (let i = 0; i < sh.count; i++) {
              if (sh.homing[i]) continue;
              const hd = (sh.x[i]! - h.x) ** 2 + (sh.z[i]! - h.z) ** 2;
              if (hd < far || hd > out) continue;
              const d = (sh.x[i]! - x[k]!) ** 2 + (sh.z[i]! - z[k]!) ** 2;
              if (d < bd) {
                bd = d;
                target = i;
              }
            }
            if (target >= 0) run(k, sh.x[target]!, sh.z[target]!, HOUND.speed, 0.3, dt);
            else {
              const side = slot % 2 === 0 ? 1 : -1;
              const back = 0.5 + Math.floor(slot / 2) * 0.9;
              const hx = h.x + Math.cos(h.yaw) * side * HOUND.heel - Math.sin(h.yaw) * back;
              const hz = h.z - Math.sin(h.yaw) * side * HOUND.heel - Math.cos(h.yaw) * back;
              if (run(k, hx, hz, HOUND.speed, 0.25, dt)) yaw[k] = h.yaw;
            }
          }
        }
        if (!live[k]) continue;
        if (!temp[k]) slot++;
        // Fetch: any shard the hound reaches flies to you.
        if (mode[k] !== RISE && mode[k] !== CRUMBLE) {
          const g2 = HOUND.grab * HOUND.grab;
          for (let i = 0; i < sh.count; i++) {
            if (sh.homing[i]) continue;
            if ((sh.x[i]! - x[k]!) ** 2 + (sh.z[i]! - z[k]!) ** 2 <= g2) sh.homing[i] = 1;
          }
        }
        const m = mode[k]!;
        const what =
          m === RISE
            ? 0.8
            : m === CRUMBLE
              ? 1
              : m === DRAG
                ? 0.6
                : m === CHASE
                  ? 0.4
                  : moving[k]
                    ? 0.2
                    : 0;
        const size =
          m === RISE
            ? Math.max(0.05, 1 - t[k]! / HOUND.rise)
            : m === CRUMBLE
              ? Math.max(0.05, t[k]! / HOUND.crumble)
              : 1;
        w.actors.put(id[k]!, 'restless-hound', 'hound', x[k]!, 0, z[k]!, yaw[k]!, what, size);
      }
    },
    dispose() {
      live.fill(0);
      snapping.fill(0);
      snapT = 0;
    },
  };
  return rt;
}

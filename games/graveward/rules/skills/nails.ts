/**
 * Coffin Nails (Iron, thrown). A fan of long nails that pin the dead where they stand.
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 five nails instead of three · 4 +40% damage and
 * pins hold a second longer · 5 nails pass through the first enemy and pin the one behind too.
 * Oath, Nailed Shut: a pinned enemy that dies bursts into three nails that pin its neighbours.
 * Gear, Nailer's Hammer: one tight line instead of a fan; every nail passes through everything.
 * Awakened Oath, Crown of Nails (Spare Nails): the nails fly out in a full ring around you.
 */
import { GEAR } from '../../content/gear';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { aimFromHero, endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const NAILS = {
  damage: 11,
  cooldown: 1.25,
  count: 3,
  countWide: 5,
  /** Radians between nails in the fan. */
  spread: 0.17,
  speed: 24,
  range: 13,
  /** Hit radius of a nail. */
  radius: 0.3,
  pin: 1.3,
  /** Rank 4: pins hold this much longer. */
  pinMore: 1,
  /** Dead a nail strikes before it stops: one, or two from rank 5. */
  pierce: 1,
  pierceDeep: 2,
  /** Nailed Shut: nails per burst, how far they fly and how far they look for a neighbour. */
  burstCount: 3,
  burstRange: 5,
  burstSeek: 4.5,
  /** Nailer's Hammer: metres between the nails of the line. */
  lineSpacing: GEAR['nailers-hammer'].params.spacing ?? 0.35,
  /** Crown of Nails: nails in the ring (Spare Nails adds to it). */
  crown: 12,
} as const;

const CAP = 64;
/** Enemies each nail remembers striking (so one that passes through never hits twice). */
const MEM = 8;
const ALL = 255;

export function createNails(): SkillRuntime {
  const timer = new Timer(0.5);
  // Flying nails, struct-of-arrays.
  const id = new Uint32Array(CAP);
  const x = new Float32Array(CAP);
  const z = new Float32Array(CAP);
  const dx = new Float32Array(CAP);
  const dz = new Float32Array(CAP);
  const dist = new Float32Array(CAP);
  const range = new Float32Array(CAP);
  const pierce = new Uint8Array(CAP);
  const maxPierce = new Uint8Array(CAP);
  const seen = new Uint32Array(CAP * MEM);
  const seenN = new Uint8Array(CAP);
  let n = 0;

  const add = (
    w: World,
    px: number,
    pz: number,
    yaw: number,
    back: number,
    far: number,
    max: number,
    skip: number,
  ) => {
    if (n >= CAP) return;
    const k = n++;
    id[k] = w.uid();
    dx[k] = Math.sin(yaw);
    dz[k] = Math.cos(yaw);
    x[k] = px - dx[k]! * back;
    z[k] = pz - dz[k]! * back;
    dist[k] = -back;
    range[k] = far;
    pierce[k] = 0;
    maxPierce[k] = max;
    seenN[k] = 0;
    if (skip) {
      seen[k * MEM] = skip;
      seenN[k] = 1;
    }
  };
  const removeAt = (k: number) => {
    const last = --n;
    if (k === last) return;
    id[k] = id[last]!;
    x[k] = x[last]!;
    z[k] = z[last]!;
    dx[k] = dx[last]!;
    dz[k] = dz[last]!;
    dist[k] = dist[last]!;
    range[k] = range[last]!;
    pierce[k] = pierce[last]!;
    maxPierce[k] = maxPierce[last]!;
    seenN[k] = seenN[last]!;
    for (let m = 0; m < MEM; m++) seen[k * MEM + m] = seen[last * MEM + m]!;
  };
  const struck = (k: number, enemyId: number): boolean => {
    const c = Math.min(seenN[k]!, MEM);
    for (let m = 0; m < c; m++) if (seen[k * MEM + m] === enemyId) return true;
    return false;
  };

  /** Nailed Shut: three nails from where one of the Pinned died, at its nearest neighbours. */
  const burst = (w: World, px: number, pz: number, deadId: number) => {
    const v = w.en.view;
    const c = w.grid.query(w.en, px, pz, NAILS.burstSeek, w.q1);
    const base = ((deadId * 2.399) % (Math.PI * 2)) - Math.PI;
    for (let b = 0; b < NAILS.burstCount; b++) {
      let yaw = base + (b * Math.PI * 2) / NAILS.burstCount;
      if (c > 0) {
        // Spread over what is near (a deterministic stride), nearest slots first.
        const i = w.q1[Math.floor((b * c) / NAILS.burstCount)]!;
        if (v.id[i] !== deadId) yaw = Math.atan2(v.x[i]! - px, v.z[i]! - pz);
      }
      add(w, px, pz, yaw, 0, NAILS.burstRange, NAILS.pierce, deadId);
    }
  };

  const rt: SkillRuntime = {
    id: 'coffin-nails',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const cd = NAILS.cooldown * w.cdMul;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        const yaw = aimFromHero(w, NAILS.range);
        const crown = oath === 'awakened';
        const count =
          (crown ? NAILS.crown : rank >= 3 ? NAILS.countWide : NAILS.count) +
          w.mods.extraProjectiles;
        const hammer = w.flags.nailersHammer;
        const max = hammer ? ALL : rank >= 5 ? NAILS.pierceDeep : NAILS.pierce;
        for (let c = 0; c < count; c++) {
          if (crown) add(w, h.x, h.z, yaw + (c * Math.PI * 2) / count, 0, NAILS.range, max, 0);
          else if (hammer) add(w, h.x, h.z, yaw, c * NAILS.lineSpacing, NAILS.range, max, 0);
          else {
            const off = (c - (count - 1) / 2) * NAILS.spread;
            add(w, h.x, h.z, yaw + off, 0, NAILS.range, max, 0);
          }
        }
        w.cast('coffin-nails', h.x, h.z, yaw);
      }
      rt.cooldown01 = timer.frac(cd);

      // The Pinned that died since the last step (whoever killed them).
      if (oath === 'oath') {
        for (let d = 0; d < w.pinnedDeathCount; d++) {
          const pd = w.pinnedDeaths[d]!;
          burst(w, pd.x, pd.z, pd.id);
        }
      }
      w.pinnedDeathCount = 0;

      const dmg = NAILS.damage * harder(s, RANK_DAMAGE) * w.power(['thrown'], endlessOf(s));
      const pin = NAILS.pin + (rank >= 4 ? NAILS.pinMore : 0);
      const v = w.en.view;
      for (let k = n - 1; k >= 0; k--) {
        // Fly in short hops so a fast nail never skips over a body, whatever the step length.
        let left = NAILS.speed * dt;
        let stop = false;
        while (left > 0 && !stop) {
          const hop = Math.min(left, NAILS.radius);
          left -= hop;
          x[k]! += dx[k]! * hop;
          z[k]! += dz[k]! * hop;
          dist[k]! += hop;
          if (dist[k]! < 0) continue;
          const c = w.grid.query(w.en, x[k]!, z[k]!, NAILS.radius, w.q1);
          for (let q = 0; q < c; q++) {
            const i = w.q1[q]!;
            const eid = v.id[i]!;
            if (struck(k, eid)) continue;
            seen[k * MEM + (seenN[k]! % MEM)] = eid;
            seenN[k] = seenN[k]! < 250 ? seenN[k]! + 1 : MEM + (seenN[k]! % MEM);
            if (!w.hit(i, dmg, 'coffin-nails')) w.pin(i, pin, 'coffin-nails');
            if (maxPierce[k] !== ALL) {
              pierce[k]!++;
              if (pierce[k]! >= maxPierce[k]!) {
                stop = true;
                break;
              }
            }
          }
          if (dist[k]! >= range[k]! || Math.hypot(x[k]!, z[k]!) > 31) stop = true;
        }
        if (stop) {
          removeAt(k);
          continue;
        }
        w.actors.put(
          id[k]!,
          'coffin-nails',
          'nail',
          x[k]!,
          1,
          z[k]!,
          Math.atan2(dx[k]!, dz[k]!),
          Math.max(0, dist[k]!) / range[k]!,
          1,
        );
      }
    },
    dispose() {
      n = 0;
    },
  };
  return rt;
}

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

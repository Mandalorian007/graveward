/**
 * Gear that acts on the yard each step: the boots that leave candles and shut graves, and the
 * ledger's candles. (Gear that changes a blow lives where the blow lands, in world.ts; gear that
 * changes one skill lives in that skill.) Pure, deterministic and allocation-free.
 */
import { GEAR } from '../../content/gear';
import { USED_BY_BOOTS } from '../pools';
import { placeCandle } from '../skills/candles';
import type { OwnedSkill } from '../types';
import { HERO, type World } from '../world';

export const GEAR_FX = {
  /** Lamplighter's Boots: metres walked per candle. */
  lampMetres: GEAR['lamplighters-boots'].params.metres ?? 15,
  /** Sexton's Boots: the pin's reach round the grave, and how long it holds. */
  bootsWithin: GEAR['sextons-boots'].params.within ?? 3,
  bootsHold: GEAR['sextons-boots'].params.hold ?? 2,
} as const;

/** A candle no skill set, when you own no Vigil Candles (rank 1, as the Mourning Plate's). */
const PLAIN_CANDLE: OwnedSkill = { id: 'vigil-candles', rank: 1, oath: null, endless: 0 };
/**
 * `Ground.aux` on a candle that gear set (candles.ts keeps 0 yours, 1 a grave's, 2 the choir's).
 * Each sort is counted apart, so gear candles never put out the ones your skill set.
 */
export const GEAR_CANDLE = 3;

export interface GearFx {
  step(w: World, dt: number): void;
}

export function createGearFx(): GearFx {
  let walked = 0;
  let lastX = Number.NaN;
  let lastZ = 0;
  const candleSkill = (w: World): OwnedSkill => {
    const skills = w.build.skills;
    for (let k = 0; k < skills.length; k++) {
      if (skills[k]!.id === 'vigil-candles') return skills[k]!;
    }
    return PLAIN_CANDLE;
  };
  return {
    step(w) {
      const h = w.hero;
      if (Number.isNaN(lastX)) {
        lastX = h.x;
        lastZ = h.z;
      }
      const moved = Math.hypot(h.x - lastX, h.z - lastZ);
      lastX = h.x;
      lastZ = h.z;

      // Lamplighter's Boots: every so many metres walked, a lit candle behind you.
      if (w.flags.lamplightersBoots) {
        // (A shove or a long step is not a walk.)
        if (h.moving && moved < 1) walked += moved;
        if (walked >= GEAR_FX.lampMetres) {
          walked -= GEAR_FX.lampMetres;
          placeCandle(w, candleSkill(w), h.x, h.z, GEAR_CANDLE);
        }
      } else walked = 0;

      // Sexton's Boots: step on a fresh grave and everything near it is Pinned.
      if (w.flags.sextonsBoots) {
        const live = w.ground.live;
        for (let gi = 0; gi < live.length; gi++) {
          const g = live[gi]!;
          if (g.kind !== 'grave' || g.used & USED_BY_BOOTS) continue;
          const reach = g.r + HERO.r;
          if ((g.x - h.x) ** 2 + (g.z - h.z) ** 2 > reach * reach) continue;
          g.used |= USED_BY_BOOTS;
          const n = w.grid.query(w.en, g.x, g.z, GEAR_FX.bootsWithin, w.q0);
          for (let k = 0; k < n; k++) w.pin(w.q0[k]!, GEAR_FX.bootsHold, 'gravediggers-arc');
        }
      }

      // Sexton's Ledger: a lit candle where each Named died (world.ts dug the grave).
      if (w.ledgerCount > 0) {
        const s = candleSkill(w);
        for (let k = 0; k < w.ledgerCount; k++) {
          placeCandle(w, s, w.ledgerAt[k * 2]!, w.ledgerAt[k * 2 + 1]!, GEAR_CANDLE);
        }
        w.ledgerCount = 0;
      }
    },
  };
}

/**
 * C14: the headless bot. Owned by the rules-core lane. Used by sim tests, the `?bot=1` dev route
 * and the e2e full night. It kites: the dead push it away, open space and shards pull it, it
 * steps out of every telegraph, walks to a font when hurt, seals open graves when it is safe,
 * and keeps off the fence and the stones. Cards are picked by a simple score.
 */
import { GEAR, isGearId } from '../content/gear';
import { isVowSkill } from '../content/skills';
import { gearMatches, gearUsable, skillSlotsUsed, towardUnion, towardVow } from './build';
import type { Card, Choice, GearId, RiteId, Run, RunInput, Telegraph } from './types';
import { districtAt, YARD_DISTRICTS, YARD_HOME_RADIUS, YARD_OBSTACLES, yardDepth } from './yard';

/** Enemy kinds by index: 3 Grave Knight, 4 Bell-Eater. */
const HEAVY = [1, 0.7, 2.2, 5, 8];

/**
 * The drivers are people, not oracles. A warning is acted on only once it has been up for a
 * moment (`share` of its windup), one that has already landed is not run from, and in the
 * press of the night some are simply not seen: `missKite` of them for the kiter (a player who
 * does not think), `missBot` for the bot. Which ones is fixed by the warning's id, so a night
 * replays the same.
 */
export const BOT_SEES = { share: 0.4, missKite: 0.35, missBot: 0.1 };

function seen(t: Telegraph, miss: number): boolean {
  if (t.kind === 'rise') return false;
  if (t.t >= 1 && t.grow > 0 && t.kind !== 'toll') return false;
  if (t.t < BOT_SEES.share) return false;
  return ((Math.imul(t.id, 2654435761) >>> 8) % 1000) / 1000 >= miss;
}

export function botInput(run: Run, out: RunInput): RunInput {
  const v = run.view;
  const h = v.hero;
  const e = v.enemies;
  let fx = 0;
  let fz = 0;
  let near = 0;

  // The dead push.
  for (let i = 0; i < e.count; i++) {
    if (e.phase[i] === 2) continue;
    const dx = h.x - e.x[i]!;
    const dz = h.z - e.z[i]!;
    const d2 = dx * dx + dz * dz;
    if (d2 > 64) continue;
    const d = Math.sqrt(d2) || 0.01;
    if (d < 3) near++;
    const w = (HEAVY[e.kind[i]!] ?? 1) / (d2 + 0.6);
    fx += (dx / d) * w;
    fz += (dz / d) * w;
  }

  // Telegraphs: get out of the shape, fast.
  for (let k = 0; k < v.telegraphs.length; k++) {
    const t = v.telegraphs[k]!;
    // The Veiled Helm's warning is news, not a threat; a stone that has landed is done.
    if (!seen(t, BOT_SEES.missBot)) continue;
    const dx = h.x - t.x;
    const dz = h.z - t.z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (t.kind === 'charge') {
      // Step sideways out of the lane.
      const lx = Math.sin(t.yaw);
      const lz = Math.cos(t.yaw);
      const along = dx * lx + dz * lz;
      const side = dx * lz - dz * lx;
      if (along > -1 && along < t.len + 2 && Math.abs(side) < t.r + 1.5) {
        const s = side >= 0 ? 1 : -1;
        fx += lz * s * 6;
        fz += -lx * s * 6;
      }
    } else {
      const reach = (t.kind === 'toll' ? 2 : t.r) + 1.5;
      if (t.kind === 'toll') {
        // Run from the bell at once; the ring is hard to outrun once it starts.
        if (d < t.r + 1 && (t.grow === 0 || d > t.grow)) {
          fx += (dx / d) * 10;
          fz += (dz / d) * 10;
        }
      } else if (d < reach) {
        fx += (dx / d) * 8;
        fz += (dz / d) * 8;
      }
    }
  }

  // Shards pull a little, more when nothing is close.
  const sh = v.shards;
  const pull = near > 2 ? 0.02 : 0.08;
  let best = -1;
  let bd = 100;
  for (let i = 0; i < sh.count; i++) {
    const d2 = (sh.x[i]! - h.x) ** 2 + (sh.z[i]! - h.z) ** 2;
    if (d2 < bd) {
      bd = d2;
      best = i;
    }
  }
  if (best >= 0) {
    const d = Math.sqrt(bd) || 0.01;
    fx += ((sh.x[best]! - h.x) / d) * pull;
    fz += ((sh.z[best]! - h.z) / d) * pull;
  }

  // A font when hurt; an open grave to seal when calm.
  const hp01 = h.hp / h.hpMax;
  // The yard is wide and its shrines are far apart: only the nearest ready one of each kind
  // pulls, and only from within a district's walk.
  for (let kind = 0; kind < 3; kind++) {
    const name = kind === 0 ? 'font' : kind === 1 ? 'storm' : 'pyre';
    const want = kind === 0 ? (hp01 < 0.5 ? 0.6 : 0) : kind === 1 ? 0.04 : 0.02;
    if (want === 0) continue;
    let sx = 0;
    let sz = 0;
    let sd = 40;
    for (const s of v.shrines) {
      if (s.kind !== name || s.ready01 < 1) continue;
      const d = Math.hypot(s.x - h.x, s.z - h.z);
      if (d < sd) {
        sd = d;
        sx = s.x - h.x;
        sz = s.z - h.z;
      }
    }
    if (sx === 0 && sz === 0) continue;
    fx += (sx / (sd || 0.01)) * want;
    fz += (sz / (sd || 0.01)) * want;
  }
  if (near <= 3) {
    for (const g of v.ground) {
      if (g.kind !== 'open-grave') continue;
      const dx = g.x - h.x;
      const dz = g.z - h.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > 14) continue;
      const k = d < 1 ? 0.05 : 0.12;
      fx += (dx / d) * k;
      fz += (dz / d) * k;
    }
  }

  // Keep off the stones and the fence; drift toward the middle.
  for (const o of YARD_OBSTACLES) {
    const dx = h.x - o.x;
    const dz = h.z - o.z;
    const d = Math.hypot(dx, dz) || 0.01;
    const edge = d - o.r;
    if (edge < 2.5) {
      const k = 0.25 / Math.max(0.2, edge);
      fx += (dx / d) * k;
      fz += (dz / d) * k;
    }
  }
  const r = Math.hypot(h.x, h.z);
  // The fence is where nights end: the pull back in grows with the square of how close it is, so
  // a crowd can push the bot toward the rail but not pin it there. The yard is several round
  // districts: the pull is toward the middle of the one the bot stands in.
  const deep = 16 - yardDepth(h.x, h.z);
  if (deep > 0) {
    const d = YARD_DISTRICTS[districtAt(h.x, h.z)]!;
    const dx = d.x - h.x;
    const dz = d.z - h.z;
    const dl = Math.hypot(dx, dz) || 1;
    fx += (dx / dl) * 0.12 * deep * deep;
    fz += (dz / dl) * 0.12 * deep * deep;
  } else if (r > 0.01) {
    fx -= (h.x / r) * 0.01;
    fz -= (h.z / r) * 0.01;
  }

  // Never stand still: a slow circle when nothing pushes.
  const len = Math.hypot(fx, fz);
  if (len < 0.03) {
    const a = Math.atan2(h.z, h.x) + Math.PI / 2;
    fx += Math.cos(a) * 0.05;
    fz += Math.sin(a) * 0.05;
  }
  const l2 = Math.hypot(fx, fz) || 1;
  out.moveX = fx / l2;
  out.moveZ = fz / l2;
  return out;
}

/**
 * The kiter: what a player does without thinking. It runs a wide lap of the yard at full speed,
 * leans away from whatever is close, steps out of telegraphs, and never turns back for a shard
 * or a font. The pacing tests hold the night to what this driver gets.
 */
export function kiteInput(run: Run, out: RunInput): RunInput {
  const v = run.view;
  const h = v.hero;
  const e = v.enemies;
  // A lap of the chapel court, where the night starts, 14 m in from its edge: the old yard's
  // lap, which passes close by the court's fonts.
  const lap = YARD_HOME_RADIUS - 14;
  const r = Math.hypot(h.x, h.z);
  // Round the lap, eased back onto it.
  let fx = 1;
  let fz = 0;
  if (r > 0.5) {
    const pull = Math.max(-1, Math.min(1, (lap - r) * 0.2));
    fx = -h.z / r + (h.x / r) * pull;
    fz = h.x / r + (h.z / r) * pull;
  }
  for (let i = 0; i < e.count; i++) {
    if (e.phase[i] === 2) continue;
    const dx = h.x - e.x[i]!;
    const dz = h.z - e.z[i]!;
    const d2 = dx * dx + dz * dz;
    if (d2 > 36) continue;
    const d = Math.sqrt(d2) || 0.01;
    const w = (4 * (HEAVY[e.kind[i]!] ?? 1)) / (d2 + 0.6);
    fx += (dx / d) * w;
    fz += (dz / d) * w;
  }
  // Nobody runs along the rail with the dead behind them: near the yard's edge, turn back in.
  const rail = 7 - yardDepth(h.x, h.z);
  if (rail > 0 && r > 0.5) {
    fx -= (h.x / r) * rail * 1.2;
    fz -= (h.z / r) * rail * 1.2;
  }
  for (let k = 0; k < v.telegraphs.length; k++) {
    const t = v.telegraphs[k]!;
    if (!seen(t, BOT_SEES.missKite)) continue;
    const dx = h.x - t.x;
    const dz = h.z - t.z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (t.kind === 'charge') {
      const lx = Math.sin(t.yaw);
      const lz = Math.cos(t.yaw);
      const along = dx * lx + dz * lz;
      const side = dx * lz - dz * lx;
      if (along > -1 && along < t.len + 2 && Math.abs(side) < t.r + 1.5) {
        const s = side >= 0 ? 1 : -1;
        fx += lz * s * 6;
        fz += -lx * s * 6;
      }
    } else if (t.kind === 'toll') {
      if (d < t.r + 1 && (t.grow === 0 || d > t.grow)) {
        fx += (dx / d) * 10;
        fz += (dz / d) * 10;
      }
    } else if (d < t.r + 1.5) {
      fx += (dx / d) * 8;
      fz += (dz / d) * 8;
    }
  }
  const len = Math.hypot(fx, fz) || 1;
  out.moveX = fx / len;
  out.moveZ = fz / len;
  return out;
}

/** A card's worth to the bot: Oaths, then chains, then ranks and new skills. */
export function scoreCard(run: Run, c: Card): number {
  const owned = skillSlotsUsed(run.build);
  const chains = c.chainsWith.length;
  // A sensible player works toward the union once one half is sworn (`unionAim`), and toward the
  // vow once half of it is in hand.
  const aim =
    c.skill && c.kind !== 'endless'
      ? (towardUnion(c.skill, run.build) ? 2.5 : 0) + (towardVow(c.skill, run.build) ? 2.5 : 0)
      : 0;
  switch (c.kind) {
    case 'oath':
      return 12;
    case 'rank':
      // Deep before wide: a skill near its Oath is worth more than a new one that chains with
      // nothing.
      return 6.5 + chains * 1.5 + (c.rank ?? 0) * 0.3 + aim;
    case 'skill':
      // The vow is earned, costs no slot, and waits in every hand: take it.
      if (c.skill !== undefined && isVowSkill(c.skill)) return 11;
      // Wide first: a fourth and fifth skill before any one of them goes deep.
      return (owned < 3 ? 9 : owned < 5 ? 8 : 4) + chains * 2.5 + aim;
    case 'keepsake':
      return 5 + chains;
    case 'keepsake-rank':
      return 4;
    case 'endless':
      return 2;
    default:
      return 1;
  }
}

/**
 * A plain reading of the two cards in a casket: a piece for an empty slot beats one that would
 * replace what you wear, a piece that works with your skills beats one that does not, and a
 * piece that does nothing for this build comes last. Ties go to the left card.
 */
function pickGear(run: Run, items: readonly GearId[]): GearId {
  const b = run.build;
  let best = items[0]!;
  let bs = Number.NEGATIVE_INFINITY;
  for (const id of items) {
    if (!isGearId(id)) continue;
    let s = 0;
    if (!b.gear[GEAR[id].slot]) s += 2;
    if (!gearUsable(b, id)) s -= 5;
    else if (gearMatches(b, id)) s += 1;
    // The bot never stands still, so Restless Boots are only ever the faster half.
    if (id === 'restless-boots') s += 2;
    if (s > bs) {
      bs = s;
      best = id;
    }
  }
  return best;
}
/** The order the bot takes rites in. */
const BOT_RITES: readonly RiteId[] = ['mourning', 'salt', 'quiet-hour', 'bound-dead', 'open-gate'];
/**
 * At midnight the bot sometimes reaches for the rites it would otherwise never take, so the sims
 * play them: by its kill count (fixed per seed), one night in three each.
 */
const BOT_MIDNIGHT: readonly (readonly RiteId[])[] = [
  ['bound-dead', ...BOT_RITES],
  ['open-gate', ...BOT_RITES],
  BOT_RITES,
];

export function botChoice(run: Run): Choice | null {
  const p = run.pending;
  if (!p) return null;
  switch (p.kind) {
    case 'level-up': {
      let best: Card | null = null;
      let bs = Number.NEGATIVE_INFINITY;
      for (const c of p.cards) {
        const s = scoreCard(run, c);
        if (s > bs) {
          bs = s;
          best = c;
        }
      }
      if (best) return { kind: 'card', cardId: best.id };
      return run.build.rerolls > 0 ? { kind: 'reroll' } : null;
    }
    case 'reliquary':
      if (p.union) return { kind: 'union' };
      return p.items.length > 0 ? { kind: 'gear', gearId: pickGear(run, p.items) } : null;
    case 'rite': {
      // Mourning at dusk (always offered); at midnight, now and then a rite it would pass over.
      const order = run.build.rites.length > 0 ? BOT_MIDNIGHT[run.hud().kills % 3]! : BOT_RITES;
      const rite = order.find((r) => p.rites.includes(r)) ?? p.rites[0]!;
      return { kind: 'rite', rite };
    }
    case 'dawn':
      return { kind: 'leave' };
    case 'ended':
      return null;
  }
}

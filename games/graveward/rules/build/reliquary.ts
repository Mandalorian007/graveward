/**
 * Reliquaries (gear), the union, the vow and the rites.
 */
import { GEAR, GEAR_IDS, GEAR_SLOTS, type GearItemId, isGearId } from '../../content/gear';
import { DEALT_RITES } from '../../content/rites';
import { SKILLS } from '../../content/skills';
import type { Random } from '../rng';
import type { BuildState, GearId, RiteId, SkillId } from '../types';

/** Reliquary weights. */
export const RELIC_WEIGHT = {
  /** The item's slot is empty. */
  emptySlot: 3,
  /** The item touches a skill you own. */
  touchesOwned: 2,
  /** The second item shares the first one's slot. */
  sameSlot: 0.25,
} as const;

/**
 * Can this build use the item at all? It needs nothing, or you own a skill it needs, or you
 * wear a piece that stands in for one (`orGear`: gear that makes the state the item uses).
 */
export function gearUsable(build: BuildState, id: GearItemId): boolean {
  const g = GEAR[id];
  if (g.requires.length === 0) return true;
  if (build.skills.some((s) => g.requires.includes(s.id))) return true;
  const or = g.orGear;
  if (!or) return false;
  for (const slot of GEAR_SLOTS) {
    const worn = build.gear[slot];
    if (worn && (or as readonly string[]).includes(worn)) return true;
  }
  return false;
}

/** Does the item work with a skill you own (the card's gold "works with" line)? */
export function gearMatches(build: BuildState, id: GearItemId): boolean {
  return (
    gearUsable(build, id) && GEAR[id].touches.some((t) => build.skills.some((s) => s.id === t))
  );
}

/**
 * C13: two items for a reliquary. Never an item you wear; items you can use first (an item that
 * needs a skill you lack only fills in when nothing else is left); empty slots and items that
 * touch your skills are favoured; the two prefer different slots.
 *
 * A casket is never two dead picks: while any item that works with a skill you own is left, the
 * casket holds one of those. The other is free, so plain pieces still turn up; the two are laid
 * out in either order.
 */
export function rollReliquary(build: BuildState, rng: Random): GearId[] {
  const worn = new Set(Object.values(build.gear));
  const owned = new Set(build.skills.map((s) => s.id));
  const free = GEAR_IDS.filter((id) => !worn.has(id));
  const good = free.filter((id) => gearUsable(build, id));
  const rest = free.filter((id) => !gearUsable(build, id));
  const match = good.filter((id) => gearMatches(build, id));
  const out: GearItemId[] = [];
  const weight = (id: GearItemId): number => {
    const g = GEAR[id];
    let w = 1;
    if (!build.gear[g.slot]) w *= RELIC_WEIGHT.emptySlot;
    if (g.touches.some((s) => owned.has(s))) w *= RELIC_WEIGHT.touchesOwned;
    if (out.length > 0 && GEAR[out[0]!].slot === g.slot) w *= RELIC_WEIGHT.sameSlot;
    return w;
  };
  const draw = (pool: GearItemId[]): GearItemId => {
    let total = 0;
    for (const id of pool) total += weight(id);
    let roll = rng.next() * total;
    let at = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      roll -= weight(pool[i]!);
      if (roll < 0) {
        at = i;
        break;
      }
    }
    return pool.splice(at, 1)[0]!;
  };
  if (match.length > 0) {
    const first = draw(match);
    good.splice(good.indexOf(first), 1);
    out.push(first);
  }
  for (const pool of [good, rest]) {
    while (out.length < 2 && pool.length > 0) out.push(draw(pool));
  }
  // Either side of the casket may hold the piece that works with your skills: the left card is
  // not a standing hint, and a player who always takes it is not always taking the same kind.
  if (out.length === 2 && rng.next() < 0.5) out.reverse();
  return out;
}

/** Rerolls the piece you take off pays when a new one replaces it. */
export const SALVAGE_REROLLS = 1;

/**
 * C13: wear an item. A reliquary cannot be turned down, so the piece it replaces is salvaged
 * for you: it pays `SALVAGE_REROLLS`. Returns the replaced piece, or null when the slot was
 * empty. Unknown ids are ignored.
 */
export function applyGear(build: BuildState, gearId: GearId): GearId | null {
  if (!isGearId(gearId)) return null;
  const slot = GEAR[gearId].slot;
  const old = build.gear[slot] ?? null;
  build.gear[slot] = gearId;
  if (old === null || old === gearId) return null;
  build.rerolls += SALVAGE_REROLLS;
  return old;
}

/** C13: the union the next reliquary may offer: Funeral March when Bell and Bearers are rank 6. */
export function availableUnion(build: BuildState): SkillId | null {
  const top = (id: SkillId) => build.skills.some((s) => s.id === id && s.rank >= 6);
  if (build.skills.some((s) => s.id === 'funeral-march')) return null;
  return top('passing-bell') && top('pallbearers') ? 'funeral-march' : null;
}

/**
 * C13: merge the union's parts into one slot. Funeral March takes the slot of whichever part
 * came first, at rank 6, keeping the larger endless count; the other slot is freed.
 */
export function applyUnion(build: BuildState, union: SkillId): void {
  if (union !== 'funeral-march' || availableUnion(build) !== union) return;
  const a = build.skills.findIndex((s) => s.id === 'passing-bell');
  const b = build.skills.findIndex((s) => s.id === 'pallbearers');
  const first = Math.min(a, b);
  const second = Math.max(a, b);
  const endless = Math.max(build.skills[a]!.endless, build.skills[b]!.endless);
  build.skills[first] = { id: 'funeral-march', rank: 6, oath: null, endless };
  build.skills.splice(second, 1);
}

/** Bone skills at rank 6 needed to earn Ossuary Choir. */
export const VOW_BONE_SKILLS = 2;

/** True once Ossuary Choir is earned: two Bone skills at rank 6 (Funeral March counts). */
export function vowReady(build: BuildState): boolean {
  let n = 0;
  for (const s of build.skills) {
    if (s.id !== 'ossuary-choir' && SKILLS[s.id].school === 'bone' && s.rank >= 6) n++;
  }
  return n >= VOW_BONE_SKILLS;
}

/** C13: the rites offered at dusk (all three, in a stable order). */
export function dealRites(_rng: Random): RiteId[] {
  return [...DEALT_RITES];
}

/** Take a rite (once each). */
export function applyRite(build: BuildState, rite: RiteId): void {
  if (!build.rites.includes(rite)) build.rites.push(rite);
}

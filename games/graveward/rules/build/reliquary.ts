/**
 * Reliquaries (gear), the union, the vow and the rites.
 */
import { GEAR, GEAR_IDS, GEAR_SLOTS, type GearItemId, isGearId } from '../../content/gear';
import { DEALT_RITES, DUSK_RITE, RITES_OFFERED } from '../../content/rites';
import { isVowSkill, SKILLS, UNION_PARTS, VOWS } from '../../content/skills';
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

/** The unions, in the order a reliquary offers them when more than one is ready. */
const UNIONS = Object.keys(UNION_PARTS) as SkillId[];

/** True when both halves of `union` are in the build at rank 6 and the union is not yet made. */
export function unionReady(build: BuildState, union: SkillId): boolean {
  const parts = UNION_PARTS[union];
  if (!parts || build.skills.some((s) => s.id === union)) return false;
  const top = (id: SkillId) => build.skills.some((s) => s.id === id && s.rank >= 6);
  return top(parts[0]) && top(parts[1]);
}

/**
 * C13: the union the next reliquary may offer: the first union whose two halves both hold their
 * rank 6 (Funeral March, Carrion Verdict, Breaking Wheel).
 */
export function availableUnion(build: BuildState): SkillId | null {
  for (const u of UNIONS) if (unionReady(build, u)) return u;
  return null;
}

/**
 * C13: merge the union's parts into one slot. The union takes the slot of whichever part came
 * first, at rank 6, keeping the larger endless count; the other slot is freed.
 */
export function applyUnion(build: BuildState, union: SkillId): void {
  const parts = UNION_PARTS[union];
  if (!parts || !unionReady(build, union)) return;
  const a = build.skills.findIndex((s) => s.id === parts[0]);
  const b = build.skills.findIndex((s) => s.id === parts[1]);
  const first = Math.min(a, b);
  const second = Math.max(a, b);
  const endless = Math.max(build.skills[a]!.endless, build.skills[b]!.endless);
  build.skills[first] = { id: union, rank: 6, oath: null, endless };
  build.skills.splice(second, 1);
}

/** True when `id` is half of a union already made: it is never dealt or taken again. */
export function mergedAway(build: BuildState, id: SkillId): boolean {
  for (const [u, parts] of Object.entries(UNION_PARTS)) {
    if (parts?.includes(id) && build.skills.some((s) => s.id === u)) return true;
  }
  return false;
}

/** Bone skills at rank 6 needed to earn Ossuary Choir. */
export const VOW_BONE_SKILLS = 2;

/** True once Ossuary Choir is earned: two Bone skills at rank 6 (a Bone union counts). */
export function vowReady(build: BuildState): boolean {
  let n = 0;
  for (const s of build.skills) {
    if (!isVowSkill(s.id) && SKILLS[s.id].school === 'bone' && s.rank >= 6) n++;
  }
  return n >= VOW_BONE_SKILLS;
}

/** Seals of open graves that earn Unmarked Grave. */
export const UNMARKED_SEALS = 3;
/**
 * Seconds inside candlelight, with the dead within `DEATHWATCH_NEAR` metres, that earn Deathwatch.
 * Standing in your own light far from the crowd does not count: the watch is kept over the dead.
 */
export const DEATHWATCH_SECONDS = 90;
export const DEATHWATCH_NEAR = 3;

/** True when `vow` is earned: Ossuary Choir from the build, the others by deed (`vowsEarned`). */
export function vowEarned(build: BuildState, vow: SkillId): boolean {
  if (vow === 'ossuary-choir') return vowReady(build);
  return build.vowsEarned?.includes(vow) ?? false;
}

/** The vow you hold (one at most), or null. */
export function heldVow(build: BuildState): SkillId | null {
  for (const s of build.skills) if (isVowSkill(s.id)) return s.id;
  return null;
}

/** Vows earned and still open to take, in `VOWS` order. Empty once a vow is held. */
export function openVows(build: BuildState): SkillId[] {
  if (heldVow(build) !== null) return [];
  return VOWS.filter((v) => vowEarned(build, v) && !build.banished.includes(`skill:${v}`));
}

/** Records a vow earned by deed. Returns true the first time. */
export function earnVow(build: BuildState, vow: SkillId): boolean {
  if (!isVowSkill(vow) || vow === 'ossuary-choir') return false;
  build.vowsEarned ??= [];
  if (build.vowsEarned.includes(vow)) return false;
  build.vowsEarned.push(vow);
  return true;
}

/**
 * C13: the rites offered at a pick: `RITES_OFFERED` of those not already taken, drawn without
 * repeats and shown in content order. The dusk pick passes no `taken` and always holds
 * `DUSK_RITE` (Mourning); the other two are drawn.
 */
export function dealRites(rng: Random, taken: readonly RiteId[] = []): RiteId[] {
  const dusk = taken.length === 0;
  const pool = DEALT_RITES.filter((r) => !taken.includes(r) && !(dusk && r === DUSK_RITE));
  const out: RiteId[] = dusk ? [DUSK_RITE] : [];
  while (out.length < RITES_OFFERED && pool.length > 0) {
    out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]!);
  }
  return DEALT_RITES.filter((r) => out.includes(r));
}

/** Take a rite (once each). */
export function applyRite(build: BuildState, rite: RiteId): void {
  if (!build.rites.includes(rite)) build.rites.push(rite);
}

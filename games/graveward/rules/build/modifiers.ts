/**
 * `Modifiers`: everything the build does to skills, folded into one block. Keepsakes give the
 * numbers by trait; gear and rites give plain multipliers plus flags (content/gear.ts,
 * content/rites.ts). Per-skill effects (ranks, Oaths, endless ranks) are not in here: skills read
 * their own `OwnedSkill`, and `endlessMultiplier` below.
 */
import { ENDLESS_DAMAGE_PER_RANK } from '../../content/cards';
import { GEAR, GEAR_SLOTS, isGearId } from '../../content/gear';
import { KEEPSAKE_MAX_RANK, KEEPSAKES } from '../../content/keepsakes';
import { RITES } from '../../content/rites';
import type { BuildState, Modifiers, OwnedSkill, Trait } from '../types';

/** Shard pickup radius in metres with no gear. */
export const BASE_PICKUP_RADIUS = 2.5;

const TRAITS: readonly Trait[] = ['swing', 'thrown', 'ground', 'summon', 'toll', 'mark'];

/** A fresh, neutral block. */
export function emptyModifiers(): Modifiers {
  return {
    damage: { swing: 1, thrown: 1, ground: 1, summon: 1, toll: 1, mark: 1 },
    extraProjectiles: 0,
    groundDuration: 1,
    groundRadius: 1,
    extraSummons: 0,
    cooldown: 1,
    pickupRadius: BASE_PICKUP_RADIUS,
    maxLife: 1,
    moveSpeed: 1,
    flags: [],
  };
}

/**
 * Fold the build into `out` without allocating: indexed loops only, and the flags array is
 * written in place (its length is only touched when the number of flags changes). Flags come in
 * a stable order: gear by slot (`GEAR_SLOTS`), then rites in the order they were taken. Call it
 * whenever the build changes and keep the result; it is safe to call every step too.
 */
export function computeModifiersInto(build: BuildState, out: Modifiers): Modifiers {
  for (let i = 0; i < TRAITS.length; i++) out.damage[TRAITS[i]!] = 1;
  out.extraProjectiles = 0;
  out.groundDuration = 1;
  out.groundRadius = 1;
  out.extraSummons = 0;
  out.cooldown = 1;
  out.pickupRadius = BASE_PICKUP_RADIUS;
  out.maxLife = 1;
  out.moveSpeed = 1;
  const flags = out.flags;
  let n = 0;

  for (let i = 0; i < build.keepsakes.length; i++) {
    const k = build.keepsakes[i]!;
    const fx = KEEPSAKES[k.id].effects[Math.min(KEEPSAKE_MAX_RANK, Math.max(1, k.rank)) - 1]!;
    const dmg = fx.damage;
    if (dmg) {
      for (let t = 0; t < TRAITS.length; t++) out.damage[TRAITS[t]!] *= dmg[TRAITS[t]!] ?? 1;
    }
    out.extraProjectiles += fx.extraProjectiles ?? 0;
    out.groundDuration *= fx.groundDuration ?? 1;
    out.extraSummons += fx.extraSummons ?? 0;
  }

  for (let i = 0; i < GEAR_SLOTS.length; i++) {
    const id = build.gear[GEAR_SLOTS[i]!];
    if (!id || !isGearId(id)) continue;
    const g = GEAR[id];
    out.maxLife *= g.mods.maxLife ?? 1;
    out.moveSpeed *= g.mods.moveSpeed ?? 1;
    out.cooldown *= g.mods.cooldown ?? 1;
    out.pickupRadius *= g.mods.pickupRadius ?? 1;
    if (flags[n] !== g.flag) flags[n] = g.flag;
    n++;
  }

  for (let i = 0; i < build.rites.length; i++) {
    const rite = RITES[build.rites[i]!];
    out.groundRadius *= rite.mods.groundRadius ?? 1;
    out.groundDuration *= rite.mods.groundDuration ?? 1;
    out.cooldown *= rite.mods.cooldown ?? 1;
    if (flags[n] !== rite.flag) flags[n] = rite.flag;
    n++;
  }
  if (flags.length !== n) flags.length = n;
  return out;
}

/** C13: the build's modifiers as a new block. Prefer `computeModifiersInto` in hot paths. */
export function computeModifiers(build: BuildState): Modifiers {
  return computeModifiersInto(build, emptyModifiers());
}

/** Damage multiplier from a skill's endless ranks (1 when it has none). */
export function endlessMultiplier(skill: OwnedSkill): number {
  return 1 + ENDLESS_DAMAGE_PER_RANK * skill.endless;
}

/** True when the flag is raised (a gear id, or `rite:<id>`). */
export function hasFlag(mods: Modifiers, flag: string): boolean {
  return mods.flags.includes(flag);
}

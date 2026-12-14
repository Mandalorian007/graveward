/**
 * Level-up cards: what can be dealt, how it is weighted, and how a hand of three is filled.
 * Pure and deterministic: every draw comes from the `Random` the run passes in.
 */
import { KEEPSAKE_MAX_RANK, KEEPSAKE_SLOTS, KEEPSAKES } from '../../content/keepsakes';
import { chains, DEALT_SKILLS, maxRank, SKILLS, UNION_PARTS } from '../../content/skills';
import type { Random } from '../rng';
import type { BuildState, Card, KeepsakeId, OwnedSkill, SkillId } from '../types';
import { vowReady } from './reliquary';

/** The six skill slots. The vow does not use one: it sits in its own slot beside them. */
export const SKILL_SLOTS = 6;
/** The vow skill. `build.skills` keeps it last, after the (up to) six slotted skills. */
export const VOW_SKILL: SkillId = 'ossuary-choir';
export const HAND_SIZE = 3;
export const START_REROLLS = 2;
export const START_BANISHES = 1;

/** Card weights. A card that chains with what you own is multiplied by `chain`. */
export const WEIGHT = {
  skill: 1,
  /** New skills are favoured for the first levels so a build takes shape. */
  earlySkill: 1.5,
  earlyUntilLevel: 5,
  rank: 1,
  oath: 1.8,
  awakened: 2.2,
  keepsake: 0.6,
  keepsakeRank: 0.7,
  chain: 1.5,
  /**
   * Toward the union: once you own one half of Funeral March, the other half's card and both
   * halves' ranks and Oaths come up this much more often.
   */
  union: 2.5,
  /**
   * Toward the vow: while you own two Bone skills and the vow is not yet earned, their ranks and
   * Oaths come up this much more often.
   */
  vow: 3,
  /** A card that was in the hand you just rerolled. */
  rerolled: 0.2,
} as const;

/** Skill slots in use, out of `SKILL_SLOTS`. The vow has its own slot and is not counted. */
export function skillSlotsUsed(build: BuildState): number {
  let n = 0;
  for (let i = 0; i < build.skills.length; i++) if (build.skills[i]!.id !== VOW_SKILL) n++;
  return n;
}

/** The vow skill, once taken (it is not one of the six slots), or null. */
export function vowSkill(build: BuildState): OwnedSkill | null {
  for (let i = 0; i < build.skills.length; i++) {
    if (build.skills[i]!.id === VOW_SKILL) return build.skills[i]!;
  }
  return null;
}

/** The banish family of a card: banishing any card of a skill or keepsake removes all of them. */
export function cardFamily(card: Card): string {
  if (card.keepsake) return `keep:${card.keepsake}`;
  return `skill:${card.skill}`;
}

/** True when the card advances something you already own (rank, Oath, keepsake rank, endless). */
export function advances(card: Card): boolean {
  return (
    card.kind === 'rank' ||
    card.kind === 'oath' ||
    card.kind === 'keepsake-rank' ||
    card.kind === 'endless'
  );
}

/** Owned skills this skill chains with (the gold line on its card). */
export function skillChainsWith(id: SkillId, build: BuildState): SkillId[] {
  const out: SkillId[] = [];
  for (const s of build.skills) {
    if (s.id === id) continue;
    const choirLink =
      (id === VOW_SKILL && SKILLS[s.id].school === 'candle') ||
      (s.id === VOW_SKILL && SKILLS[id].school === 'candle');
    if (choirLink || chains(id, s.id)) out.push(s.id);
  }
  return out;
}

/** Owned skills a keepsake lifts (by trait) or would awaken (its Awakened Oath is still open). */
export function keepsakeChainsWith(id: KeepsakeId, build: BuildState): SkillId[] {
  const k = KEEPSAKES[id];
  const out: SkillId[] = [];
  for (const s of build.skills) {
    const lifts = k.also.includes(s.id) || SKILLS[s.id].traits.some((t) => k.traits.includes(t));
    const wakes = SKILLS[s.id].awakened?.needs === id && s.oath === null;
    if (lifts || wakes) out.push(s.id);
  }
  return out;
}

function skillCard(kind: Card['kind'], id: SkillId, build: BuildState, rank?: number): Card {
  const card: Card = {
    id:
      kind === 'skill'
        ? `skill:${id}`
        : kind === 'endless'
          ? `endless:${id}`
          : `rank:${id}:${rank}`,
    kind,
    skill: id,
    chainsWith: kind === 'endless' ? [] : skillChainsWith(id, build),
  };
  if (rank !== undefined) card.rank = rank;
  return card;
}

function oathCard(id: SkillId, which: 'oath' | 'awakened', build: BuildState): Card {
  return {
    id: `oath:${id}:${which}`,
    kind: 'oath',
    skill: id,
    rank: 6,
    chainsWith: skillChainsWith(id, build),
  };
}

function keepCard(id: KeepsakeId, build: BuildState, rank?: number): Card {
  const card: Card = {
    id: rank === undefined ? `keep:${id}` : `keep-rank:${id}:${rank}`,
    kind: rank === undefined ? 'keepsake' : 'keepsake-rank',
    keepsake: id,
    chainsWith: keepsakeChainsWith(id, build),
  };
  if (rank !== undefined) card.rank = rank;
  return card;
}

interface Candidate {
  card: Card;
  weight: number;
}

/** True when `id` is half of a union and you own the other half (or both). */
export function towardUnion(id: SkillId, build: BuildState): boolean {
  for (const parts of Object.values(UNION_PARTS)) {
    if (!parts?.includes(id)) continue;
    const other = parts[0] === id ? parts[1] : parts[0];
    if (build.skills.some((s) => s.id === other)) return true;
  }
  return false;
}

/** True when ranking `id` works toward the vow: a Bone skill, while you own another Bone skill. */
export function towardVow(id: SkillId, build: BuildState): boolean {
  if (id === VOW_SKILL || SKILLS[id].school !== 'bone' || vowReady(build)) return false;
  return build.skills.some((s) => s.id !== id && SKILLS[s.id].school === 'bone');
}

function hasKeepsake(build: BuildState, id: KeepsakeId): boolean {
  return build.keepsakes.some((k) => k.id === id);
}

/**
 * Every card that could be dealt right now, with its weight. The vow (when earned) is returned
 * separately: it needs no free skill slot, and it is in every hand until it is taken or banished.
 */
export function candidates(
  build: BuildState,
  level: number,
): { pool: Candidate[]; vow: Card | null } {
  const banned = new Set(build.banished);
  const pool: Candidate[] = [];
  const chainK = (c: Card) =>
    (c.chainsWith.length > 0 ? WEIGHT.chain : 1) *
    (c.skill && towardUnion(c.skill, build) ? WEIGHT.union : 1) *
    (c.skill && c.kind !== 'skill' && towardVow(c.skill, build) ? WEIGHT.vow : 1);
  const owned = new Set(build.skills.map((s) => s.id));
  const slotFree = skillSlotsUsed(build) < SKILL_SLOTS;

  for (const s of build.skills) {
    if (banned.has(`skill:${s.id}`)) continue;
    const top = maxRank(s.id);
    if (s.rank < 5 && s.rank < top) {
      const c = skillCard('rank', s.id, build, s.rank + 1);
      pool.push({ card: c, weight: WEIGHT.rank * chainK(c) });
    } else if (s.rank === 5 && top === 6) {
      const data = SKILLS[s.id];
      if (data.oath) {
        const c = oathCard(s.id, 'oath', build);
        pool.push({ card: c, weight: WEIGHT.oath * chainK(c) });
      }
      if (data.awakened && hasKeepsake(build, data.awakened.needs)) {
        const c = oathCard(s.id, 'awakened', build);
        pool.push({ card: c, weight: WEIGHT.awakened * chainK(c) });
      }
    }
  }

  if (slotFree) {
    for (const id of DEALT_SKILLS) {
      if (owned.has(id) || banned.has(`skill:${id}`)) continue;
      // Funeral March replaces its parts: never offer them back once merged.
      if (owned.has('funeral-march') && (id === 'passing-bell' || id === 'pallbearers')) continue;
      const c = skillCard('skill', id, build);
      const early = level <= WEIGHT.earlyUntilLevel ? WEIGHT.earlySkill : 1;
      pool.push({ card: c, weight: WEIGHT.skill * early * chainK(c) });
    }
  }

  for (const k of build.keepsakes) {
    if (k.rank >= KEEPSAKE_MAX_RANK || banned.has(`keep:${k.id}`)) continue;
    const c = keepCard(k.id, build, k.rank + 1);
    pool.push({ card: c, weight: WEIGHT.keepsakeRank * chainK(c) });
  }
  if (build.keepsakes.length < KEEPSAKE_SLOTS) {
    for (const id of Object.keys(KEEPSAKES) as KeepsakeId[]) {
      if (hasKeepsake(build, id) || banned.has(`keep:${id}`)) continue;
      const c = keepCard(id, build);
      pool.push({ card: c, weight: WEIGHT.keepsake * chainK(c) });
    }
  }

  let vow: Card | null = null;
  if (vowReady(build) && !owned.has(VOW_SKILL) && !banned.has(`skill:${VOW_SKILL}`)) {
    vow = skillCard('skill', VOW_SKILL, build);
  }
  return { pool, vow };
}

function drawWeighted(pool: Candidate[], rng: Random): Candidate {
  let total = 0;
  for (const c of pool) total += c.weight;
  let roll = rng.next() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= pool[i]!.weight;
    if (roll < 0) return pool.splice(i, 1)[0]!;
  }
  return pool.splice(pool.length - 1, 1)[0]!;
}

/**
 * Endless cards: skills at their top rank first; any owned skill only as a last resort. Shuffled,
 * with the `avoid` ids (the hand a reroll threw away) moved to the back.
 */
function endlessCards(
  build: BuildState,
  taken: Set<string>,
  rng: Random,
  avoid: readonly string[] = [],
): Card[] {
  const banned = new Set(build.banished);
  const ok = (s: OwnedSkill) => !banned.has(`skill:${s.id}`) && !taken.has(`endless:${s.id}`);
  let list = build.skills.filter((s) => ok(s) && s.rank >= maxRank(s.id));
  if (list.length === 0) list = build.skills.filter(ok);
  const out = list.map((s) => skillCard('endless', s.id, build));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  if (avoid.length === 0) return out;
  return [...out.filter((c) => !avoid.includes(c.id)), ...out.filter((c) => avoid.includes(c.id))];
}

/**
 * Fill a hand to three. `keep` cards stay (a banish keeps the other two); `avoid` ids are
 * down-weighted (a reroll avoids the hand it threw away). Rules, in order:
 * 1. the earned vow is in every hand until it is taken or banished (it needs no free slot);
 * 2. weighted draws without repeats, chain matches favoured;
 * 3. at least one card advances something you own;
 * 4. anything still missing is an endless rank.
 * The hand is shorter than three only when fewer than three legal cards exist at all.
 */
export function fillHand(
  build: BuildState,
  level: number,
  rng: Random,
  keep: readonly Card[] = [],
  avoid: readonly string[] = [],
): Card[] {
  const hand: Card[] = [...keep];
  const inHand = new Set(hand.map((c) => c.id));
  const { pool: all, vow } = candidates(build, level);
  const pool = all.filter((c) => !inHand.has(c.card.id));
  for (const c of pool) if (avoid.includes(c.card.id)) c.weight *= WEIGHT.rerolled;

  if (vow && !inHand.has(vow.id) && hand.length < HAND_SIZE) {
    hand.push(vow);
    inHand.add(vow.id);
  }
  while (hand.length < HAND_SIZE && pool.length > 0) {
    const c = drawWeighted(pool, rng).card;
    hand.push(c);
    inHand.add(c.id);
  }

  if (!hand.some(advances)) {
    const adv = pool.filter((c) => advances(c.card));
    const replacement =
      adv.length > 0
        ? drawWeighted(adv, rng).card
        : (endlessCards(build, inHand, rng, avoid)[0] ?? null);
    if (replacement) {
      // Replace the last drawn card that is neither kept nor the vow.
      let at = -1;
      for (let i = hand.length - 1; i >= keep.length; i--) {
        if (hand[i]!.id !== vow?.id) {
          at = i;
          break;
        }
      }
      if (at >= 0) {
        inHand.delete(hand[at]!.id);
        hand[at] = replacement;
        inHand.add(replacement.id);
      } else if (hand.length < HAND_SIZE) {
        hand.push(replacement);
        inHand.add(replacement.id);
      }
    }
  }

  if (hand.length < HAND_SIZE) {
    for (const c of endlessCards(build, inHand, rng, avoid)) {
      if (hand.length >= HAND_SIZE) break;
      hand.push(c);
      inHand.add(c.id);
    }
  }
  return hand;
}

/** C13: three cards for this level-up. */
export function dealCards(build: BuildState, level: number, rng: Random): Card[] {
  return fillHand(build, level, rng);
}

/**
 * A card a reroll could deal that is not in `hand`, or null when the hand is the only one there
 * is (late in a full build every legal card is already on the table). Uses no randomness.
 */
function outsideCard(build: BuildState, hand: readonly Card[], level: number): Card | null {
  const inHand = new Set(hand.map((c) => c.id));
  const { pool, vow } = candidates(build, level);
  let best: Candidate | null = null;
  for (const c of pool) {
    if (!inHand.has(c.card.id) && (best === null || c.weight > best.weight)) best = c;
  }
  if (best) return best.card;
  // Endless ranks only fill a hand the pool cannot: they are an alternative only then.
  if (pool.length + (vow ? 1 : 0) >= HAND_SIZE) return null;
  const banned = new Set(build.banished);
  const ok = (s: OwnedSkill) => !banned.has(`skill:${s.id}`);
  let list = build.skills.filter((s) => ok(s) && s.rank >= maxRank(s.id));
  if (list.length === 0) list = build.skills.filter(ok);
  for (const s of list) {
    if (!inHand.has(`endless:${s.id}`)) return skillCard('endless', s.id, build);
  }
  return null;
}

/**
 * True when a reroll would change the hand: a reroll is left and at least one legal card is not
 * already in the hand. The HUD greys the reroll button when this is false.
 */
export function canReroll(build: BuildState, hand: readonly Card[], level: number): boolean {
  return build.rerolls > 0 && outsideCard(build, hand, level) !== null;
}

/**
 * Spend a reroll: a fresh hand that avoids the old one where it can, and is never the same three
 * cards again. Returns null (and spends nothing) when no rerolls are left or when no other hand
 * exists (`canReroll`).
 */
export function rerollCards(
  build: BuildState,
  hand: readonly Card[],
  level: number,
  rng: Random,
): Card[] | null {
  if (build.rerolls <= 0) return null;
  const outside = outsideCard(build, hand, level);
  if (!outside) return null;
  build.rerolls--;
  const old = hand.map((c) => c.id);
  const next = fillHand(build, level, rng, [], old);
  if (next.length === hand.length && next.every((c) => old.includes(c.id))) {
    // The draw landed on the same three: swap the last card that is not the vow for a new one.
    for (let i = next.length - 1; i >= 0; i--) {
      if (next[i]!.id !== `skill:${VOW_SKILL}`) {
        next[i] = outside;
        break;
      }
    }
  }
  return next;
}

/**
 * True when a card may be banished: only new skills (the vow included) and new keepsakes. Cards
 * for what you already own just go unpicked, so a banish can never lock up your own build.
 */
export function canBanish(card: Card): boolean {
  return card.kind === 'skill' || card.kind === 'keepsake';
}

/**
 * Spend a banish on one card of the hand: its skill or keepsake never comes back tonight, and
 * the card is replaced while the other two stay. Returns null (and spends nothing) when no
 * banishes are left, the card is not in the hand, or it cannot be banished (`canBanish`).
 */
export function banishCard(
  build: BuildState,
  hand: readonly Card[],
  cardId: string,
  level: number,
  rng: Random,
): Card[] | null {
  const card = hand.find((c) => c.id === cardId);
  if (!card || build.banishes <= 0 || !canBanish(card)) return null;
  build.banishes--;
  const family = cardFamily(card);
  if (!build.banished.includes(family)) build.banished.push(family);
  const keep = hand.filter((c) => c.id !== cardId && cardFamily(c) !== family);
  const next = fillHand(build, level, rng, keep, [cardId]);
  // The new card takes the banished card's place, so the two that stay do not move.
  const at = hand.indexOf(card);
  if (next.length === hand.length && keep.length === hand.length - 1 && at < keep.length) {
    const fresh = next.pop()!;
    next.splice(at, 0, fresh);
  }
  return next;
}

/**
 * C13: take a card. Unknown, stale or illegal cards are ignored (the build never goes invalid):
 * no skill past six slots, no union by card, no vow before it is earned, no Oath a skill does not
 * have, no Awakened Oath without its keepsake.
 */
export function applyCard(build: BuildState, card: Card): void {
  const owned = card.skill ? build.skills.find((s) => s.id === card.skill) : undefined;
  switch (card.kind) {
    case 'skill': {
      const id = card.skill;
      if (!id || owned || !Object.hasOwn(SKILLS, id)) return;
      const fresh: OwnedSkill = { id, rank: 1, oath: null, endless: 0 };
      if (id === VOW_SKILL) {
        // The vow has its own slot: it never needs a free one, and it always sits last.
        if (vowReady(build)) build.skills.push(fresh);
        return;
      }
      if (SKILLS[id].special !== null || skillSlotsUsed(build) >= SKILL_SLOTS) return;
      const merged = build.skills.some((s) => s.id === 'funeral-march');
      if (merged && (id === 'passing-bell' || id === 'pallbearers')) return;
      const vowAt = build.skills.findIndex((s) => s.id === VOW_SKILL);
      if (vowAt >= 0) build.skills.splice(vowAt, 0, fresh);
      else build.skills.push(fresh);
      return;
    }
    case 'rank':
      if (owned && card.rank && card.rank === owned.rank + 1 && card.rank <= 5) {
        owned.rank = card.rank;
      }
      return;
    case 'oath': {
      if (owned?.rank !== 5 || maxRank(owned.id) !== 6) return;
      const data = SKILLS[owned.id];
      const awakened = card.id.endsWith(':awakened');
      if (awakened ? !data.awakened || !hasKeepsake(build, data.awakened.needs) : !data.oath) {
        return;
      }
      owned.rank = 6;
      owned.oath = awakened ? 'awakened' : 'oath';
      return;
    }
    case 'endless':
      if (owned) owned.endless++;
      return;
    case 'keepsake':
      if (
        card.keepsake &&
        Object.hasOwn(KEEPSAKES, card.keepsake) &&
        !hasKeepsake(build, card.keepsake) &&
        build.keepsakes.length < KEEPSAKE_SLOTS
      ) {
        build.keepsakes.push({ id: card.keepsake, rank: 1 });
      }
      return;
    case 'keepsake-rank': {
      const k = build.keepsakes.find((x) => x.id === card.keepsake);
      if (k && card.rank === k.rank + 1 && card.rank <= KEEPSAKE_MAX_RANK) k.rank = card.rank;
      return;
    }
  }
}

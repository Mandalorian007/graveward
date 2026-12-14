/**
 * Level-up cards: what can be dealt, how it is weighted, and how a hand of three is filled.
 * Pure and deterministic: every draw comes from the `Random` the run passes in.
 */
import { KEEPSAKE_MAX_RANK, KEEPSAKE_SLOTS, KEEPSAKES } from '../../content/keepsakes';
import { chains, DEALT_SKILLS, maxRank, SKILLS } from '../../content/skills';
import type { Random } from '../rng';
import type { BuildState, Card, KeepsakeId, OwnedSkill, SkillId } from '../types';
import { vowReady } from './reliquary';

export const SKILL_SLOTS = 6;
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
  oath: 1.3,
  awakened: 1.6,
  keepsake: 0.6,
  keepsakeRank: 0.7,
  chain: 1.5,
  /** A card that was in the hand you just rerolled. */
  rerolled: 0.2,
} as const;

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
      (id === 'ossuary-choir' && SKILLS[s.id].school === 'candle') ||
      (s.id === 'ossuary-choir' && SKILLS[id].school === 'candle');
    if (choirLink || chains(id, s.id)) out.push(s.id);
  }
  return out;
}

/** Owned skills a keepsake lifts (by trait) or would awaken (its Awakened Oath is still open). */
export function keepsakeChainsWith(id: KeepsakeId, build: BuildState): SkillId[] {
  const k = KEEPSAKES[id];
  const out: SkillId[] = [];
  for (const s of build.skills) {
    const lifts = SKILLS[s.id].traits.some((t) => k.traits.includes(t));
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

function hasKeepsake(build: BuildState, id: KeepsakeId): boolean {
  return build.keepsakes.some((k) => k.id === id);
}

/**
 * Every card that could be dealt right now, with its weight. The vow (when earned) is returned
 * separately because it is always offered while you can take it.
 */
export function candidates(
  build: BuildState,
  level: number,
): { pool: Candidate[]; vow: Card | null } {
  const banned = new Set(build.banished);
  const pool: Candidate[] = [];
  const chainK = (c: Card) => (c.chainsWith.length > 0 ? WEIGHT.chain : 1);
  const owned = new Set(build.skills.map((s) => s.id));
  const slotFree = build.skills.length < SKILL_SLOTS;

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
  if (
    slotFree &&
    vowReady(build) &&
    !owned.has('ossuary-choir') &&
    !banned.has('skill:ossuary-choir')
  ) {
    vow = skillCard('skill', 'ossuary-choir', build);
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

/** Endless cards: skills at their top rank first; any owned skill only as a last resort. */
function endlessCards(build: BuildState, taken: Set<string>, rng: Random): Card[] {
  const banned = new Set(build.banished);
  const ok = (s: OwnedSkill) => !banned.has(`skill:${s.id}`) && !taken.has(`endless:${s.id}`);
  let list = build.skills.filter((s) => ok(s) && s.rank >= maxRank(s.id));
  if (list.length === 0) list = build.skills.filter(ok);
  const out = list.map((s) => skillCard('endless', s.id, build));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Fill a hand to three. `keep` cards stay (a banish keeps the other two); `avoid` ids are
 * down-weighted (a reroll avoids the hand it threw away). Rules, in order:
 * 1. the earned vow is always offered while you can take it;
 * 2. weighted draws without repeats, chain matches favoured;
 * 3. at least one card advances something you own;
 * 4. anything still missing is an endless rank.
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
      adv.length > 0 ? drawWeighted(adv, rng).card : (endlessCards(build, inHand, rng)[0] ?? null);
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
      } else if (hand.length < HAND_SIZE) {
        hand.push(replacement);
      }
      inHand.add(replacement.id);
    }
  }

  if (hand.length < HAND_SIZE) {
    for (const c of endlessCards(build, inHand, rng)) {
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
 * Spend a reroll: a fresh hand that avoids the old one where it can. Returns null (and spends
 * nothing) when no rerolls are left.
 */
export function rerollCards(
  build: BuildState,
  hand: readonly Card[],
  level: number,
  rng: Random,
): Card[] | null {
  if (build.rerolls <= 0) return null;
  build.rerolls--;
  return fillHand(
    build,
    level,
    rng,
    [],
    hand.map((c) => c.id),
  );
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
  return fillHand(build, level, rng, keep, [cardId]);
}

/** C13: take a card. Unknown or stale cards are ignored (the build never goes invalid). */
export function applyCard(build: BuildState, card: Card): void {
  const owned = card.skill ? build.skills.find((s) => s.id === card.skill) : undefined;
  switch (card.kind) {
    case 'skill':
      if (card.skill && !owned && build.skills.length < SKILL_SLOTS) {
        build.skills.push({ id: card.skill, rank: 1, oath: null, endless: 0 });
      }
      return;
    case 'rank':
      if (owned && card.rank && card.rank === owned.rank + 1 && card.rank <= 5) {
        owned.rank = card.rank;
      }
      return;
    case 'oath':
      if (owned && owned.rank === 5 && maxRank(owned.id) === 6) {
        owned.rank = 6;
        owned.oath = card.id.endsWith(':awakened') ? 'awakened' : 'oath';
      }
      return;
    case 'endless':
      if (owned) owned.endless++;
      return;
    case 'keepsake':
      if (
        card.keepsake &&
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

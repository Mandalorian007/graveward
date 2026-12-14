/**
 * Card and panel copy, read by id. Skills come from `content/skills.ts` (C16). Keepsake, gear and
 * rite copy are a stop-gap from the pitch's tables until rules-build lands `content/cards.ts`
 * (`cardText`), `content/gear.ts` and friends: then `cardView` delegates to `cardText` and the
 * tables below go (hud Log, Requests).
 */
import { SKILLS, STATE_NAME } from '../content/skills';
import type {
  Card,
  GearId,
  GearSlot,
  KeepsakeId,
  RiteId,
  RunHud,
  SkillId,
  StateId,
  Trait,
} from '../rules/types';

export { STATE_NAME };

export const MAX_RANK = 6;
export const KEEPSAKE_MAX_RANK = 3;

export interface KeepsakeCopy {
  name: string;
  text: string;
  trait: Trait;
  /** Plain words for the trait, for "Lifts every ___". */
  lifts: string;
}

/** Pitch "Keepsakes" table. */
export const KEEPSAKES: Record<KeepsakeId, KeepsakeCopy> = {
  whetstone: {
    name: 'Whetstone',
    text: 'Blades and swings hit harder.',
    trait: 'swing',
    lifts: 'swing',
  },
  'spare-nails': {
    name: 'Spare Nails',
    text: 'One more projectile on everything thrown.',
    trait: 'thrown',
    lifts: 'thrown skill',
  },
  tallow: {
    name: 'Tallow',
    text: 'Anything left on the ground lasts longer.',
    trait: 'ground',
    lifts: 'ground skill',
  },
  'black-ribbon': {
    name: 'Black Ribbon',
    text: 'One more spirit or beast per summon.',
    trait: 'summon',
    lifts: 'summon',
  },
};

export interface GearCopy {
  name: string;
  slot: GearSlot;
  text: string;
}

/** Pitch "Gear" table (ids guessed until `content/gear.ts` lands). */
export const GEAR: Record<string, GearCopy> = {
  'long-spade': {
    name: 'The Long Spade',
    slot: 'weapon',
    text: "Gravedigger's Arc reaches twice as far and swings slower.",
  },
  'veiled-helm': {
    name: 'Veiled Helm',
    slot: 'helm',
    text: 'You see elites before they rise, and the first hit from each one misses.',
  },
  'mourning-plate': {
    name: 'Mourning Plate',
    slot: 'armor',
    text: 'More life. Taking a hit lights a Vigil Candle at your feet.',
  },
  'pallbearers-tread': {
    name: "Pallbearer's Tread",
    slot: 'boots',
    text: 'Slower, but nothing can push or pin you.',
  },
  'bell-ringers-rope': {
    name: "Bell-Ringer's Rope",
    slot: 'relic',
    text: 'Passing Bell tolls a second time.',
  },
};

export const GEAR_SLOTS: readonly GearSlot[] = ['weapon', 'helm', 'armor', 'boots', 'relic'];

export const SLOT_NAME: Record<GearSlot, string> = {
  weapon: 'Weapon',
  helm: 'Helm',
  armor: 'Armor',
  boots: 'Boots',
  relic: 'Relic',
};

export interface RiteCopy {
  name: string;
  text: string;
}

/** Pitch "Rites" table. */
export const RITES: Record<RiteId, RiteCopy> = {
  salt: { name: 'Rite of Salt', text: 'Ground effects are twice as large and last half as long.' },
  'open-gate': { name: 'Rite of the Open Gate', text: 'Twice the dead, twice the shards.' },
  mourning: {
    name: 'Rite of Mourning',
    text: 'Every elite you kill makes you permanently stronger tonight.',
  },
};

/** "Long Spade" for an id we have no copy for yet. */
export function humanize(id: string): string {
  const s = id.replace(/[-_:]+/g, ' ').trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : id;
}

export function gearCopy(id: GearId): GearCopy | null {
  return GEAR[id] ?? null;
}

export function gearName(id: GearId): string {
  return GEAR[id]?.name ?? humanize(id);
}

export function skillName(id: SkillId): string {
  return SKILLS[id]?.name ?? humanize(id);
}

/** "Coffin Nails", "Coffin Nails and Last Words", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Seconds to "06:30" (minutes can pass 99 in a long night). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m < 10 ? '0' : ''}${m}:${r < 10 ? '0' : ''}${r}`;
}

/** What one level-up card says, read cold. */
export interface CardView {
  /** "New skill", "Rank 3", "Oath", "Awakened Oath", "Keepsake", "Keepsake rank 2", "Endless". */
  kicker: string;
  title: string;
  /** A second line under the title: the skill an Oath or rank belongs to. */
  sub: string | null;
  body: string;
  /** Skill cards always show both lines ("nothing" when empty); others show none. */
  showStates: boolean;
  leaves: StateId[];
  uses: StateId[];
  /** Lit in gold: what this card chains with, or lifts, that you already own. */
  chainLine: string | null;
  /** A muted extra line (an Awakened Oath key, a rank 6 warning). */
  note: string | null;
  glyph: { kind: 'skill'; id: SkillId } | { kind: 'keepsake'; id: KeepsakeId } | null;
  /** The rank this card brings the thing to, for pips; null when it has no ranks. */
  rank: number | null;
  maxRank: number;
}

function ownedSkillIds(hud: RunHud | null | undefined): SkillId[] {
  return hud ? hud.slots.map((s) => s.id) : [];
}

/** The card's copy. `hud` (the last HUD model) adds "Lifts your …" lines to keepsake cards. */
export function cardView(card: Card, hud?: RunHud | null): CardView {
  const chain =
    card.chainsWith.length > 0
      ? `Chains with your ${joinNames(card.chainsWith.map(skillName))}`
      : null;
  const skill = card.skill ? SKILLS[card.skill] : undefined;
  if (skill) {
    const base = {
      showStates: true,
      leaves: [...skill.leaves],
      uses: [...skill.uses],
      chainLine: chain,
      glyph: { kind: 'skill' as const, id: skill.id },
      maxRank: MAX_RANK,
    };
    if (card.kind === 'skill') {
      return {
        ...base,
        kicker: skill.special === 'vow' ? 'Vow' : 'New skill',
        title: skill.name,
        sub: null,
        body: skill.blurb,
        note: null,
        rank: 1,
      };
    }
    if (card.kind === 'oath') {
      const awakened = card.id.endsWith(':awakened');
      const oath = awakened ? skill.awakened : skill.oath;
      const needs = awakened && skill.awakened ? KEEPSAKES[skill.awakened.needs]?.name : null;
      return {
        ...base,
        kicker: awakened ? 'Awakened Oath' : 'Oath',
        title: oath?.name ?? `${skill.name} Oath`,
        sub: `${skill.name}, rank 6`,
        body: oath?.text ?? 'The last rank: it changes what the skill does.',
        note: needs ? `Awakened by your ${needs}` : 'The last rank. Pick one Oath per skill.',
        rank: MAX_RANK,
      };
    }
    if (card.kind === 'endless') {
      return {
        ...base,
        kicker: 'Endless',
        title: skill.name,
        sub: null,
        body: 'A small rank that never runs out.',
        note: null,
        rank: null,
      };
    }
    // rank
    const n = card.rank ?? 2;
    return {
      ...base,
      kicker: `Rank ${n}`,
      title: skill.name,
      sub: null,
      body: skill.ranks[n - 2] ?? (n % 2 === 0 ? 'Hits harder.' : 'Changes shape.'),
      note: n === 5 ? 'Next comes its Oath.' : null,
      rank: n,
    };
  }

  const keep = card.keepsake ? KEEPSAKES[card.keepsake] : undefined;
  if (keep && card.keepsake) {
    const owned = ownedSkillIds(hud).filter((id) => SKILLS[id]?.traits.includes(keep.trait));
    const lifts =
      owned.length > 0 ? `Lifts your ${joinNames(owned.map(skillName))}` : (chain ?? null);
    const key = (Object.values(SKILLS) as (typeof SKILLS)[SkillId][]).find(
      (s) => s.awakened?.needs === card.keepsake,
    );
    const rank = card.kind === 'keepsake-rank' ? (card.rank ?? 2) : 1;
    return {
      kicker: card.kind === 'keepsake-rank' ? `Keepsake rank ${rank}` : 'Keepsake',
      title: keep.name,
      sub: null,
      body: keep.text,
      showStates: false,
      leaves: [],
      uses: [],
      chainLine: lifts,
      note: key?.awakened ? `Awakens ${key.awakened.name} on ${key.name}` : null,
      glyph: { kind: 'keepsake', id: card.keepsake },
      rank,
      maxRank: KEEPSAKE_MAX_RANK,
    };
  }

  // endless:<stat> and anything without copy yet.
  const stat = card.id.startsWith('endless:') ? card.id.slice('endless:'.length) : card.id;
  return {
    kicker: card.kind === 'endless' ? 'Endless' : humanize(card.kind),
    title: humanize(stat),
    sub: null,
    body: card.kind === 'endless' ? 'A small rank that never runs out.' : '',
    showStates: false,
    leaves: [],
    uses: [],
    chainLine: chain,
    note: null,
    glyph: null,
    rank: null,
    maxRank: MAX_RANK,
  };
}

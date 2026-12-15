/**
 * The words the HUD and panels print, read by id. This file is a thin adapter: the copy itself
 * belongs to the content tables (`content/`), and the UI only decides how to lay it out.
 */

import { type CardText, cardText, unionText } from '../content/cards';
import { ATTACK_WORDS, attackWords } from '../content/codex';
import { GEAR } from '../content/gear';
import { KEEPSAKE_MAX_RANK, KEEPSAKES } from '../content/keepsakes';
import { RITES } from '../content/rites';
import { CHAINS, isVowSkill, maxRank, SKILLS, STATE_NAME, UNION_PARTS } from '../content/skills';
import { canBanish, SKILL_SLOTS, VOW_SKILL } from '../rules/build';
import type {
  BuildState,
  Card,
  EnemyKind,
  GearId,
  GearSlot,
  HurtAttack,
  KeepsakeId,
  RiteId,
  RunHud,
  RunResult,
  SkillId,
  StateId,
} from '../rules/types';

export type { CardText };
export { canBanish, KEEPSAKE_MAX_RANK, SKILL_SLOTS, STATE_NAME, UNION_PARTS, VOW_SKILL };

export const GEAR_SLOTS: readonly GearSlot[] = ['weapon', 'helm', 'armor', 'boots', 'relic'];

export const SLOT_NAME: Record<GearSlot, string> = {
  weapon: 'Weapon',
  helm: 'Helm',
  armor: 'Armor',
  boots: 'Boots',
  relic: 'Relic',
};

/** "Long spade" for an id we have no copy for. */
export function humanize(id: string): string {
  const s = id.replace(/[-_:]+/g, ' ').trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : id;
}

export interface GearCopy {
  slot: GearSlot;
  name: string;
  text: string;
  /** What the piece costs you while you wear it, if anything. */
  cost?: string;
  /** The item does nothing unless you own one of these. */
  requires?: readonly SkillId[];
  /** Skills it works with: the casket names the ones you own in gold. */
  touches?: readonly SkillId[];
}

/** Gear ids are plain strings in the contract, so an unknown one reads as null, not a crash. */
export function gearCopy(id: GearId): GearCopy | null {
  return (GEAR as Record<string, GearCopy | undefined>)[id] ?? null;
}

/** The whole of a piece in one line: what it does, then what it costs. */
export function gearLine(id: GearId): string {
  const c = gearCopy(id);
  if (!c) return '';
  return c.cost ? `${c.text} ${c.cost}` : c.text;
}

export function gearName(id: GearId): string {
  return gearCopy(id)?.name ?? humanize(id);
}

export function skillName(id: SkillId): string {
  return SKILLS[id]?.name ?? humanize(id);
}

export function keepsakeName(id: KeepsakeId): string {
  return KEEPSAKES[id]?.name ?? humanize(id);
}

/** What a keepsake does at `rank` (1..3). */
export function keepsakeText(id: KeepsakeId, rank: number): string {
  const k = KEEPSAKES[id];
  if (!k) return '';
  return k.ranks[Math.max(1, Math.min(KEEPSAKE_MAX_RANK, rank)) - 1] ?? k.blurb;
}

export interface RiteCopy {
  name: string;
  /** The rule in one line. */
  rule: string;
  /** Exactly what changes, in plain numbers. */
  detail: string;
  /** How the night will feel with it, so a first-time player can judge. */
  feel: string;
}

/** One plain line each on what kind of night a rite makes (the rules' numbers are in `detail`). */
const RITE_FEEL: Record<RiteId, string> = {
  salt: 'A steady night. Good for your first.',
  'open-gate': 'Twice the dead, twice the shards. You level up faster.',
  mourning: 'A slow start. Strong by dawn.',
  'quiet-hour': 'A fast night. Keep moving or lose your shards.',
  'bound-dead': 'Mark them first, then kill them.',
};

export function riteCopy(id: RiteId): RiteCopy {
  const r = RITES[id];
  return r
    ? { name: r.name, rule: r.rule, detail: r.detail, feel: RITE_FEEL[id] ?? '' }
    : { name: humanize(id), rule: '', detail: '', feel: '' };
}

/** The top rank a skill reaches through cards (the pips on its card and slot). */
export function skillMaxRank(id: SkillId): number {
  return SKILLS[id] ? maxRank(id) : 6;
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

const EMPTY_BUILD: BuildState = {
  classId: 'warden',
  skills: [],
  keepsakes: [],
  gear: {},
  rites: [],
  rerolls: 0,
  banishes: 0,
  banished: [],
};

/**
 * The build as the HUD model shows it, in the shape `cardText` reads. The panels only ever see
 * `RunHud` (C11), which carries everything card copy needs except the banish
 * list, which reads as empty.
 */
export function buildOf(hud: RunHud | null | undefined): BuildState {
  if (!hud) return EMPTY_BUILD;
  return {
    classId: 'warden',
    skills: hud.slots.map((s) => ({ id: s.id, rank: s.rank, oath: s.oath, endless: s.endless })),
    keepsakes: hud.keepsakes.map((k) => ({ id: k.id, rank: k.rank })),
    gear: { ...hud.gear },
    rites: [...hud.rites],
    rerolls: hud.rerolls,
    banishes: hud.banishes,
    banished: [],
  };
}

function known(card: Card): boolean {
  if (card.kind === 'keepsake' || card.kind === 'keepsake-rank') {
    return card.keepsake !== undefined && KEEPSAKES[card.keepsake] !== undefined;
  }
  return card.skill !== undefined && SKILLS[card.skill] !== undefined;
}

/**
 * Everything printed on a level-up card: `content/cards.ts cardText`, unchanged. A card the
 * tables do not know (a future kind, an id with no copy) still reads as something, not a crash.
 */
export function cardCopy(card: Card, build: BuildState): CardText {
  if (known(card)) return cardText(card, build);
  const tail = card.id.includes(':') ? card.id.slice(card.id.indexOf(':') + 1) : card.id;
  return {
    title: humanize(tail),
    kicker: humanize(card.kind),
    body: '',
    leaves: [],
    uses: [],
    chainLine: null,
  };
}

/** The words for a union offered by a reliquary: `content/cards.ts unionText`, unchanged. */
export function unionCopy(union: SkillId, build: BuildState): CardText {
  if (SKILLS[union]) return unionText(union, build);
  return {
    title: humanize(union),
    kicker: 'Union',
    body: '',
    leaves: [],
    uses: [],
    chainLine: null,
  };
}

/** One state on a card, and the skills you own that meet it. */
export interface StateLink {
  state: StateId;
  /** Names of your skills on the other end of the chain; empty when nothing you own matches. */
  partners: string[];
  /** The same skills by id, in the same order (for their glyphs). */
  partnerIds: SkillId[];
}

/**
 * Which of your skills each state on a card connects to. A state the card **uses** is fed by
 * your skills that leave it; a state it **leaves** feeds your skills that use it. This is the
 * leaves/uses table read both ways, so the card can light the exact chip that chains.
 */
export function stateLinks(
  card: Card,
  text: CardText,
  build: BuildState,
): { leaves: StateLink[]; uses: StateLink[] } {
  const mine: SkillId[] = [];
  for (const s of build.skills) if (s.id !== card.skill && !mine.includes(s.id)) mine.push(s.id);
  for (const id of card.chainsWith) if (id !== card.skill && !mine.includes(id)) mine.push(id);
  const link = (state: StateId, side: 'leaves' | 'uses'): StateLink => {
    const partnerIds = mine.filter((id) => SKILLS[id]?.[side].includes(state));
    return { state, partners: partnerIds.map(skillName), partnerIds };
  };
  return {
    leaves: text.leaves.map((st) => link(st, 'uses')),
    uses: text.uses.map((st) => link(st, 'leaves')),
  };
}

/** What each state is, for the pause legend (pitch, "The four states"). */
export const STATE_HELP: Record<StateId, string> = {
  grave: 'Left where the spade buries the dead. Bone skills rise from them.',
  pinned: 'Nails and hands hold the dead still for heavy hits.',
  candlelight: 'Lit ground that strengthens what happens inside it.',
  named: 'One marked enemy that other skills hunt.',
};

export const STATE_ORDER: readonly StateId[] = ['grave', 'pinned', 'candlelight', 'named'];

/** A vow skill's slot, if the HUD model carries it: always last, outside the six. */
export function isVow(id: SkillId): boolean {
  return isVowSkill(id);
}

/** A chain's name and the state it passes through, from the one table (`content/skills.ts`). */
export interface ChainCopy {
  /** Index in `CHAINS`, for per-chain caches. */
  index: number;
  name: string;
  state: StateId;
}

const CHAIN_BY_ID = new Map<string, ChainCopy>(
  CHAINS.map((c, index) => [c.id, { index, name: c.name, state: c.state }]),
);
export const CHAIN_COUNT = CHAINS.length;

export function chainCopy(chainId: string): ChainCopy | null {
  return CHAIN_BY_ID.get(chainId) ?? null;
}

/**
 * The line under a new chain's name: which skill set the state up and which set it off. A union
 * that cashes in its own state (Breaking Wheel pins, then breaks the pin) names the two skills it
 * joins instead of naming itself twice.
 */
export function chainHalvesLine(from: SkillId, to: SkillId): string {
  if (!SKILLS[from] || !SKILLS[to]) return '';
  if (from !== to) return `${skillName(from)} sets it up. ${skillName(to)} sets it off.`;
  const parts = UNION_PARTS[from];
  if (parts) {
    return `${skillName(parts[0])} and ${skillName(parts[1])}, joined, set it up and set it off.`;
  }
  return `${skillName(from)} sets it up and sets it off.`;
}

/** The word under a hurt number for a blow that was drawn on the ground first. */
export const ATTACK_WORD: Record<HurtAttack, string> = {
  touch: ATTACK_WORDS.touch.short,
  cleave: ATTACK_WORDS.cleave.short,
  slam: ATTACK_WORDS.slam.short,
  charge: ATTACK_WORDS.charge.short,
  toll: ATTACK_WORDS.toll.short,
  stone: ATTACK_WORDS.stone.short,
  earth: ATTACK_WORDS.earth.short,
};

/** "A Grave Knight", for the line when an elite climbs out. */
export function eliteName(kind: EnemyKind): string {
  switch (kind) {
    case 'grave-knight':
      return 'A Grave Knight';
    case 'brute':
      return 'A Brute';
    case 'wraith':
      return 'A Wraith';
    case 'shambler':
      return 'A Shambler';
    case 'bell-eater':
      return 'The Bell-Eater';
    default:
      return 'Something old';
  }
}

/** Why Reroll is grey, in a few words; null when it can be pressed. */
export function rerollBlock(rerolls: number, canReroll: boolean): string | null {
  if (rerolls <= 0) return 'None left';
  if (!canReroll) return 'No other cards to deal';
  return null;
}

export interface EndCopy {
  banner: string;
  /** What ended the night, in one plain sentence. */
  cause: string;
  /** When, measured against dawn. */
  when: string;
  /** How to avoid it next time (only for a blow that is drawn on the ground first). */
  tip: string | null;
}

/**
 * The end screen's words: what killed you (or that you left), and how far from dawn. `gaveUp`
 * is the shell's to say (pause > Give up); by default a loss with no killer reads as one.
 */
export function endCopy(r: RunResult, gaveUp: boolean = !r.won && !r.death): EndCopy {
  const gap = r.time - r.dawnAt;
  const past = clock(Math.floor(Math.max(0, gap)));
  const short = clock(Math.ceil(Math.max(0, -gap)));
  if (r.won) {
    return {
      banner: 'You saw the dawn',
      cause: 'The Bell-Eater is dead. You walked out.',
      when: gap >= 60 ? `You stayed ${past} past dawn.` : `You left ${past} after dawn.`,
      tip: null,
    };
  }
  const when = gap >= 0 ? `You held on ${past} past dawn.` : `Dawn was ${short} away.`;
  if (gaveUp || !r.death) {
    return { banner: 'You left the yard', cause: 'You gave up the night.', when, tip: null };
  }
  return {
    banner: 'You fell',
    cause: `${r.death.text} killed you.`,
    when,
    tip:
      r.death.attack === 'touch'
        ? null
        : r.death.attack === 'stone'
          ? 'Where a headstone will land is drawn on the ground first. Step out of the circle.'
          : r.death.attack === 'earth'
            ? 'The ground shows a ring before it opens. Step off it before the hands come up.'
            : `A ${attackWords(r.death.by, r.death.attack).one} is drawn on the ground before it lands. Step out of the shape.`,
  };
}

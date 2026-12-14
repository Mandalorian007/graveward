/**
 * The words the HUD and panels print, read by id. This file is a thin adapter: the copy itself
 * belongs to the content tables, and the UI only decides how to lay it out.
 *
 * INTEGRATION: the import block below is the only thing to change when rules-build lands.
 * Replace it with
 *
 *   import { type CardText, cardText, unionText } from '../content/cards';
 *   import { GEAR } from '../content/gear';
 *   import { KEEPSAKE_MAX_RANK, KEEPSAKES } from '../content/keepsakes';
 *   import { RITES } from '../content/rites';
 *   import { maxRank, UNION_PARTS } from '../content/skills';
 *   import { canBanish } from '../rules/build';
 *
 * and delete `copy-stopgap.ts`. Names, signatures and return shapes already match.
 */
import { SKILLS, STATE_NAME } from '../content/skills';
import type {
  BuildState,
  Card,
  GearId,
  GearSlot,
  KeepsakeId,
  RiteId,
  RunHud,
  SkillId,
  StateId,
} from '../rules/types';
import {
  type CardText,
  canBanish,
  cardText,
  GEAR,
  KEEPSAKE_MAX_RANK,
  KEEPSAKES,
  maxRank,
  RITES,
  UNION_PARTS,
  unionText,
} from './copy-stopgap';

export type { CardText };
export { canBanish, KEEPSAKE_MAX_RANK, STATE_NAME, UNION_PARTS };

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
}

/** Gear ids are plain strings in the contract, so an unknown one reads as null, not a crash. */
export function gearCopy(id: GearId): GearCopy | null {
  return (GEAR as Record<string, GearCopy | undefined>)[id] ?? null;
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
}

export function riteCopy(id: RiteId): RiteCopy {
  const r = RITES[id];
  return r
    ? { name: r.name, rule: r.rule, detail: r.detail }
    : { name: humanize(id), rule: '', detail: '' };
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
 * `RunHud` (C11), which carries everything card copy needs except endless ranks and the banish
 * list; those read as none.
 */
export function buildOf(hud: RunHud | null | undefined): BuildState {
  if (!hud) return EMPTY_BUILD;
  return {
    classId: 'warden',
    skills: hud.slots.map((s) => ({ id: s.id, rank: s.rank, oath: s.oath, endless: 0 })),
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
  const link = (state: StateId, side: 'leaves' | 'uses'): StateLink => ({
    state,
    partners: mine.filter((id) => SKILLS[id]?.[side].includes(state)).map(skillName),
  });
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

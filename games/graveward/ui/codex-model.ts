/**
 * What the codex shows, worked out from content, the rules' numbers and the save. No DOM here:
 * `ui/codex.ts` lays these out. The lists are driven by the content tables, so a new skill,
 * keepsake, gear item, rite or chain gets its page without an edit here.
 */
import { CODEX_COPY, type CodexSection, deadLore } from '../content/codex';
import { GEAR, GEAR_IDS, SLOT_NAME } from '../content/gear';
import { KEEPSAKES } from '../content/keepsakes';
import { RITES } from '../content/rites';
import { CHAINS, SKILLS } from '../content/skills';
import type { CodexSave } from '../game/codex-save';
import type { BestNight } from '../game/save';
import { KIND_STATS } from '../rules/enemies';
import type { EnemyKind, GearSlot, KeepsakeId, RiteId, SkillId } from '../rules/types';
import { ENEMY_KINDS } from '../rules/types';
import { HERO } from '../rules/world';
import { clock } from './copy';

export type EntryKind =
  'dead' | 'skill' | 'chain' | 'keepsake' | 'gear' | 'rite' | 'union' | 'vow' | 'record';

export interface CodexEntry {
  /** Unique in the book: `<kind>:<id>`. */
  key: string;
  kind: EntryKind;
  id: string;
  /** The name in the index: the real one, or the "not yet" words while unknown. */
  name: string;
  known: boolean;
  /** Written in by the last night. */
  fresh: boolean;
  /** The sub-heading this entry sits under in the index, when the page has them. */
  group?: string;
}

const SKILL_IDS = (): SkillId[] => Object.keys(SKILLS) as SkillId[];
/** The skills with a page of their own: every one that is not a union or a vow. */
export const pageSkills = (): SkillId[] => SKILL_IDS().filter((id) => !SKILLS[id].special);
const specials = (what: 'union' | 'vow'): SkillId[] =>
  SKILL_IDS().filter((id) => SKILLS[id].special === what);

const GROUP: Record<Exclude<EntryKind, 'dead' | 'skill' | 'record'>, string> = {
  chain: 'Chains',
  keepsake: 'Keepsakes',
  gear: 'Gear',
  rite: 'Rites',
  union: 'Unions',
  vow: 'Vows',
};

/** The entries of one section, in book order. */
export function codexIndex(section: CodexSection, codex: CodexSave): CodexEntry[] {
  const seen = new Set(codex.seen);
  const fresh = new Set(codex.fresh);
  const out: CodexEntry[] = [];
  if (section === 'dead') {
    for (const kind of ENEMY_KINDS) {
      const known = codex.dead[kind] !== undefined;
      out.push({
        key: `dead:${kind}`,
        kind: 'dead',
        id: kind,
        name: known ? deadName(kind) : CODEX_COPY.unmet,
        known,
        fresh: fresh.has(`dead:${kind}`),
      });
    }
    return out;
  }
  if (section === 'skills') {
    for (const id of pageSkills()) {
      out.push({
        key: `skill:${id}`,
        kind: 'skill',
        id,
        name: SKILLS[id].name,
        known: true,
        fresh: fresh.has(`awakened:${id}`),
      });
    }
    return out;
  }
  if (section === 'things') {
    const add = (kind: keyof typeof GROUP, id: string, name: string) => {
      const key = `${kind}:${id}`;
      const known = seen.has(key);
      out.push({
        key,
        kind,
        id,
        name: known ? name : CODEX_COPY.unseen,
        known,
        fresh: fresh.has(key),
        group: GROUP[kind],
      });
    };
    for (const c of CHAINS) add('chain', c.id, c.name);
    for (const id of Object.keys(KEEPSAKES) as KeepsakeId[])
      add('keepsake', id, KEEPSAKES[id].name);
    for (const id of GEAR_IDS) add('gear', id, GEAR[id].name);
    for (const id of Object.keys(RITES) as RiteId[]) add('rite', id, RITES[id].name);
    for (const id of specials('union')) add('union', id, SKILLS[id].name);
    for (const id of specials('vow')) add('vow', id, SKILLS[id].name);
    return out;
  }
  out.push({
    key: 'record:all',
    kind: 'record',
    id: 'all',
    name: 'Your nights',
    known: true,
    fresh: false,
  });
  return out;
}

/** How much of a section is filled in: "3 of 5". Null for sections that are never locked. */
export function sectionCount(
  section: CodexSection,
  codex: CodexSave,
): { found: number; total: number } | null {
  if (section === 'skills' || section === 'records') return null;
  const entries = codexIndex(section, codex);
  let found = 0;
  for (const e of entries) if (e.known) found++;
  return { found, total: entries.length };
}

/** Whether the last night wrote anything into a section (the dot on its tab). */
export function sectionFresh(section: CodexSection, codex: CodexSave): boolean {
  return codexIndex(section, codex).some((e) => e.fresh);
}

export function deadName(kind: EnemyKind): string {
  return KIND_STATS[ENEMY_KINDS.indexOf(kind)]?.name ?? kind;
}

export interface DeadFacts {
  name: string;
  rank: string;
  lore: string;
  does: string;
  hurts: string;
  handle: string;
  /** Three plain measures, each a word and a 1..5 pip count. */
  speed: { word: string; pips: number };
  tough: { word: string; pips: number };
  blow: { word: string; pips: number };
}

function speedWord(ratio: number): { word: string; pips: number } {
  if (ratio < 0.35) return { word: 'Very slow', pips: 1 };
  if (ratio < 0.6) return { word: 'Slow', pips: 2 };
  if (ratio < 0.85) return { word: 'Steady', pips: 3 };
  if (ratio < 1) return { word: 'Fast, almost your pace', pips: 4 };
  return { word: 'Faster than you', pips: 5 };
}

function toughWord(vsCommon: number): { word: string; pips: number } {
  if (vsCommon < 0.9) return { word: 'Frail', pips: 1 };
  if (vsCommon < 3) return { word: 'Ordinary', pips: 2 };
  if (vsCommon < 30) return { word: 'Tough', pips: 3 };
  if (vsCommon < 300) return { word: 'Very tough', pips: 4 };
  return { word: 'Enormous', pips: 5 };
}

function blowWord(ofLife: number): { word: string; pips: number } {
  if (ofLife < 0.055) return { word: 'Light', pips: 1 };
  if (ofLife < 0.09) return { word: 'Sharp', pips: 2 };
  if (ofLife < 0.18) return { word: 'Heavy', pips: 3 };
  if (ofLife < 0.27) return { word: 'Very heavy', pips: 4 };
  return { word: 'Crushing', pips: 5 };
}

/** The page of one of the dead: the book's words, and its measures read from the rules. */
export function deadFacts(kind: EnemyKind): DeadFacts {
  const k = KIND_STATS[ENEMY_KINDS.indexOf(kind)];
  const common = KIND_STATS[0]!;
  const lore = deadLore(kind);
  return {
    name: k?.name ?? kind,
    ...lore,
    speed: speedWord((k?.speed ?? common.speed) / HERO.speed),
    tough: toughWord((k?.hp ?? common.hp) / common.hp),
    blow: blowWord((k?.dmg ?? common.dmg) / HERO.life),
  };
}

/** The skills that leave the state a chain cashes in (unions and vows aside). */
export function chainSources(chainId: string): SkillId[] {
  const c = CHAINS.find((x) => x.id === chainId);
  if (!c) return [];
  return pageSkills().filter((id) => SKILLS[id].leaves.includes(c.state));
}

/** The chains a skill takes part in, as the one that leaves the state or the one that uses it. */
export function skillChains(id: SkillId): { chainId: string; role: 'leaves' | 'uses' }[] {
  const s = SKILLS[id];
  const out: { chainId: string; role: 'leaves' | 'uses' }[] = [];
  for (const c of CHAINS) {
    if (c.to === id) out.push({ chainId: c.id, role: 'uses' });
    else if (s.leaves.includes(c.state)) out.push({ chainId: c.id, role: 'leaves' });
  }
  return out;
}

export function slotName(slot: GearSlot): string {
  return SLOT_NAME[slot];
}

export interface RecordLine {
  label: string;
  value: string;
}

/** The records page: the headline numbers, then how much of the book is written. */
export function recordLines(best: BestNight, codex: CodexSave): RecordLine[] {
  return [
    { label: 'Nights played', value: count(best.nights) },
    { label: 'Dawns reached', value: count(best.dawns) },
    { label: 'Longest night', value: best.nights > 0 ? clock(best.longestTime) : '-' },
    { label: 'Highest level', value: best.nights > 0 ? String(best.highestLevel) : '-' },
    { label: 'Most dead in one night', value: count(best.mostKills) },
    { label: 'Most chains in one night', value: count(codex.mostChains) },
    { label: 'Total slain', value: count(Math.max(codex.totalSlain, best.mostKills)) },
  ];
}

/** A count as people write it: 10,512. */
export function count(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** "Night 3", for when you first met a thing. */
export function nightName(n: number): string {
  return n <= 1 ? 'First night' : `Night ${n}`;
}

export function times(n: number): string {
  return n === 1 ? 'Once' : `${n} times`;
}

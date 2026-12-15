/**
 * What the codex shows, worked out from content, the rules' numbers and the save. No DOM here:
 * `ui/codex.ts` lays these out. The lists are driven by the content tables, so a new skill,
 * keepsake, gear item, rite or chain gets its page without an edit here.
 */
import { CLASS_ORDER, CLASSES } from '../content/classes';
import {
  attackWords,
  CODEX_COPY,
  type CodexSection,
  DEAD_ATTACKS,
  deadLore,
  HAZARDS,
  PLACES,
  type PlaceId,
  STATE_LORE,
} from '../content/codex';
import { NIGHT_RULES } from '../content/daily';
import { GEAR, GEAR_IDS, SLOT_NAME } from '../content/gear';
import { KEEPSAKES } from '../content/keepsakes';
import { NIGHT_EVENTS, NIGHT_STAGES } from '../content/night';
import { EARN, REMEMBRANCE } from '../content/ossuary';
import { RITES } from '../content/rites';
import { CHAINS, SKILLS, STATE_NAME } from '../content/skills';
import type { CodexSave } from '../game/codex-save';
import type { BestNight } from '../game/save';
import { NIGHT } from '../rules/director';
import { BOSS, KNIGHT } from '../rules/elites';
import { KIND_STATS } from '../rules/enemies';
import { EARTH, STONE } from '../rules/hazards';
import { LUNGE } from '../rules/lunge';
import { SHRINE } from '../rules/shrines';
import { LAST_WORDS } from '../rules/skills/lastwords';
import type {
  ClassId,
  EnemyKind,
  GearSlot,
  HurtAttack,
  KeepsakeId,
  RiteId,
  SkillId,
  StateId,
} from '../rules/types';
import { ENEMY_KINDS } from '../rules/types';
import { HEAVY_BLOW, HERO } from '../rules/world';
import { clock } from './copy';

export type EntryKind =
  | 'dead'
  | 'skill'
  | 'chain'
  | 'keepsake'
  | 'gear'
  | 'rite'
  | 'union'
  | 'vow'
  | 'state'
  | 'hazard'
  | 'signs'
  | 'place'
  | 'class'
  | 'mode'
  | 'record';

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
  state: 'The four marks',
  hazard: 'Dangers',
  signs: 'Dangers',
  place: 'Places',
  class: 'Who walks the night',
  mode: 'Ways to play',
};

/** The four states, in the order the game always shows them. */
export const STATE_IDS: readonly StateId[] = ['grave', 'pinned', 'candlelight', 'named'];
/** The places of the yard, in book order. */
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];
/** The ways to play, in book order. */
export type ModeId = 'night' | 'daily' | 'practice' | 'ossuary';
export const MODE_IDS: readonly ModeId[] = ['night', 'daily', 'practice', 'ossuary'];
const MODE_NAME: Record<ModeId, string> = {
  night: 'A night',
  daily: 'Daily night',
  practice: 'Practice yard',
  ossuary: 'The Ossuary',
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
  if (section === 'yard') {
    const add = (kind: keyof typeof GROUP, id: string, name: string) =>
      out.push({
        key: `${kind}:${id}`,
        kind,
        id,
        name,
        known: true,
        fresh: false,
        group: GROUP[kind],
      });
    for (const st of STATE_IDS) add('state', st, STATE_NAME[st]);
    add('signs', 'ground', 'Warnings on the ground');
    for (const h of HAZARDS) add('hazard', h.id, h.name);
    for (const id of PLACE_IDS) add('place', id, PLACES[id].name);
    for (const id of CLASS_ORDER) add('class', id, CLASSES[id].name);
    for (const id of MODE_IDS) add('mode', id, MODE_NAME[id]);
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
  if (section === 'skills' || section === 'yard' || section === 'records') return null;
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
  /** When in the night it comes, from the night's own table. */
  when: string;
  /** Every way it hurts you: the name, how hard, and how it is warned of. */
  attacks: {
    attack: HurtAttack;
    name: string;
    blow: { word: string; pips: number };
    warn: string;
  }[];
  /** How the four states work on it. */
  marks: { state: StateId; text: string }[];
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

/** "2:30": a time in the night, as the HUD's clock and the daily rules write it. */
export function nightTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const r = s % 60;
  return `${Math.floor(s / 60)}:${r < 10 ? '0' : ''}${r}`;
}

/** A share as people say it: "a quarter", "half", else "35%". */
export function share(f: number): string {
  const p = Math.round(f * 100);
  if (p === 25) return 'a quarter';
  if (p === 50) return 'half';
  if (p === 75) return 'three quarters';
  return `${p}%`;
}

/** The first second of the night table where `has` holds of a minute, or -1. */
function firstMinute(has: (i: number) => boolean): number {
  for (let i = 0; i < NIGHT_STAGES.length; i++) if (has(i)) return i * 60;
  return -1;
}

/**
 * How hard one blow is before the night's ramps, read from the rules' own numbers. Null for a
 * kind and blow the rules have no number for (the coverage test fails on that).
 */
export function attackDamage(kind: EnemyKind, attack: HurtAttack): number | null {
  const k = KIND_STATS[ENEMY_KINDS.indexOf(kind)];
  if (!k) return null;
  switch (`${kind}:${attack}`) {
    case 'shambler:touch':
    case 'wraith:touch':
    case 'brute:touch':
      return k.dmg;
    case 'shambler:earth':
      return k.dmg * EARTH.damage;
    case 'wraith:charge':
      return k.dmg * LUNGE.damage;
    case 'brute:stone':
      return k.dmg * STONE.damage;
    case 'grave-knight:cleave':
      return KNIGHT.damage;
    case 'grave-knight:charge':
      return KNIGHT.lungeDamage;
    case 'bell-eater:slam':
      return BOSS.slamDamage;
    case 'bell-eater:charge':
      return BOSS.chargeDamage;
    case 'bell-eater:toll':
      return BOSS.tollDamage;
    default:
      return null;
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** When in the night a kind comes, in one or two plain sentences with the table's own times. */
export function deadWhen(kind: EnemyKind): string {
  switch (kind) {
    case 'shambler':
      return 'From the first second to the last. More rise every minute, and rings of them climb out around you.';
    case 'wraith':
    case 'brute': {
      const from = firstMinute((i) => NIGHT_STAGES[i]![kind] > 0);
      const pack = NIGHT_EVENTS.find((e) => e.who === kind);
      const start = pack && (from < 0 || pack.at < from) ? pack.at : from;
      const parts = [`From ${nightTime(start)}, more of them as the night goes on.`];
      if (pack) parts.push('Now and then a pack of them rushes in from one side.');
      if (kind === 'wraith') {
        const lunge = firstMinute((i) => NIGHT_STAGES[i]!.lunge > 0);
        if (lunge >= 0) {
          // Said once: when it lunges from the minute it first comes, "from 1:00" is not repeated.
          const at = lunge > start ? `From ${nightTime(lunge)} it lunges` : 'It lunges';
          parts.push(
            `${at} at you if you stand still; from ${nightTime(LUNGE.leadFrom)} at anyone.`,
          );
        }
      } else {
        const stones = firstMinute((i) => NIGHT_STAGES[i]!.stones > 0);
        if (stones >= 0) parts.push(`It throws headstones from ${nightTime(stones)}.`);
      }
      return parts.join(' ');
    }
    case 'grave-knight':
      return `The first rises at ${nightTime(NIGHT.firstElite)}, then one about every ${Math.round(NIGHT.eliteEvery)} seconds, never two at once before dawn. Each is tougher than the last. Past dawn they come every ${Math.round(NIGHT.lateEliteEvery)} seconds.`;
    case 'bell-eater':
      return `At dawn, ${nightTime(NIGHT.dawn)} into the night. Under ${share(BOSS.rageAt)} its life it calls up ${BOSS.rageSummon} of the dead around it and slams ${BOSS.rageSlams} times running.`;
    default:
      return 'The book does not know yet.';
  }
}

/** How each state works on a kind: the book's words, and how long a pin holds it. */
export function deadMarks(kind: EnemyKind): { state: StateId; text: string }[] {
  const k = KIND_STATS[ENEMY_KINDS.indexOf(kind)];
  const lore = deadLore(kind);
  const out: { state: StateId; text: string }[] = [];
  for (const st of STATE_IDS) {
    const words: string[] = [];
    if (st === 'pinned' && k) {
      words.push(
        k.pinMul >= 1
          ? 'A pin holds it the full time.'
          : `A pin holds it ${share(k.pinMul)} as long as one of the common dead.`,
      );
    }
    if (st === 'grave' && kind === 'grave-knight') {
      words.push(`A blow that kills the common dead outright deals him at most ${HEAVY_BLOW}.`);
    }
    if (st === 'grave' && kind === 'bell-eater') {
      words.push(`A blow that kills the common dead outright deals it at most ${HEAVY_BLOW}.`);
    }
    const said = lore.marks[st];
    if (said) words.push(said);
    if (words.length > 0) out.push({ state: st, text: words.join(' ') });
  }
  return out;
}

/** The page of one of the dead: the book's words, and its measures read from the rules. */
export function deadFacts(kind: EnemyKind): DeadFacts {
  const k = KIND_STATS[ENEMY_KINDS.indexOf(kind)];
  const common = KIND_STATS[0]!;
  const lore = deadLore(kind);
  return {
    name: k?.name ?? kind,
    ...lore,
    when: deadWhen(kind),
    attacks: (DEAD_ATTACKS[kind] ?? []).map((a) => {
      const dmg = attackDamage(kind, a.attack) ?? k?.dmg ?? common.dmg;
      return {
        attack: a.attack,
        name: capital(attackWords(kind, a.attack).one),
        blow: blowWord(dmg / HERO.life),
        warn: a.warn,
      };
    }),
    marks: deadMarks(kind),
    speed: speedWord((k?.speed ?? common.speed) / HERO.speed),
    tough: toughWord((k?.hp ?? common.hp) / common.hp),
    blow: blowWord((k?.dmg ?? common.dmg) / HERO.life),
  };
}

/** A page under "The yard": a kicker, paragraphs, and optional labelled lines. */
export interface YardFacts {
  kicker: string;
  name: string;
  paras: string[];
  /** Short labelled facts ("Life", "100"). */
  rows: { label: string; value: string }[];
  /** Named lines: a rule and what it does, a skill and its line. */
  list: { name: string; text: string }[];
  /** The list's heading, when there is one. */
  listHead?: string;
}

const yard = (kicker: string, name: string, paras: string[]): YardFacts => ({
  kicker,
  name,
  paras,
  rows: [],
  list: [],
});

/** What a state is, which skills leave it and which use it, and what each user does with it. */
export function stateFacts(st: StateId): YardFacts & { leftBy: SkillId[]; usedBy: SkillId[] } {
  const f = yard('Mark', STATE_NAME[st], [STATE_LORE[st]]);
  if (st === 'named') {
    f.paras.push(
      `They take ${share(LAST_WORDS.namedBonus)} more, or ${share(LAST_WORDS.namedBonusHigh)} more once Last Words reaches rank 4.`,
    );
  }
  const leftBy = pageSkills().filter((id) => SKILLS[id].leaves.includes(st));
  const usedBy = pageSkills().filter((id) => SKILLS[id].uses.includes(st));
  f.listHead = 'What the skills that use it do';
  for (const id of usedBy)
    f.list.push({ name: SKILLS[id].name, text: SKILLS[id].useText[st] ?? '' });
  return { ...f, leftBy, usedBy };
}

/** A danger of the yard: what it does, when it starts, how to handle it. */
export function hazardFacts(id: string): YardFacts {
  const h = HAZARDS.find((x) => x.id === id);
  if (!h) return yard('Danger', id, []);
  const f = yard('Danger', h.name, [h.does]);
  const from = firstMinute((i) => NIGHT_STAGES[i]![h.rate] > 0);
  const when =
    from >= 0 ? `From ${nightTime(from)}, more often as the night goes on.` : 'Not tonight.';
  const extra =
    h.id === 'earth'
      ? ` From ${nightTime(EARTH.rowsFrom)} it can open as a row of three across your way.`
      : '';
  f.rows.push({ label: 'When', value: `${when}${extra}` });
  const by = h.id === 'stone' ? 'brute' : 'shambler';
  const dmg = attackDamage(by, h.attack) ?? 0;
  f.rows.push({ label: 'Its blow', value: blowWord(dmg / HERO.life).word });
  f.rows.push({
    label: 'Warning',
    value: `${nightSeconds(h.id === 'stone' ? STONE.time : EARTH.windup)} from the mark on the ground to the blow.`,
  });
  f.paras.push(h.handle);
  return f;
}

/** "1 second", "1.5 seconds". */
export function nightSeconds(s: number): string {
  const v = Math.round(s * 10) / 10;
  return `${v} second${v === 1 ? '' : 's'}`;
}

/** A place in the yard, with its numbers from the rules. */
export function placeFacts(id: PlaceId): YardFacts {
  const p = PLACES[id];
  const f = yard('Place', p.name, [p.does]);
  switch (id) {
    case 'font':
      f.rows.push({ label: 'Heals', value: `${share(SHRINE.fontHeal)} your life` });
      f.rows.push({ label: 'Ready again', value: `After ${SHRINE.fontRecharge} seconds` });
      break;
    case 'pyre':
      f.rows.push({
        label: 'Burns',
        value: `The nearest elite within ${SHRINE.pyreRange} metres, for ${SHRINE.pyreTime} seconds`,
      });
      f.rows.push({ label: 'Ready again', value: `After ${SHRINE.pyreRecharge} seconds` });
      break;
    case 'storm':
      f.rows.push({
        label: 'Strikes',
        value: `Up to ${SHRINE.stormTargets} of the dead near you, for ${SHRINE.stormTime} seconds`,
      });
      f.rows.push({ label: 'Ready again', value: `After ${SHRINE.stormRecharge} seconds` });
      break;
    case 'open-grave':
      f.rows.push({ label: 'First', value: `From ${nightTime(NIGHT.openFirst)}` });
      f.rows.push({ label: 'At once', value: `Up to ${NIGHT.openMax}` });
      f.rows.push({
        label: 'To seal one',
        value: `Stand on it for ${nightSeconds(NIGHT.openSeal)}`,
      });
      break;
    case 'reliquary':
      f.rows.push({ label: 'Left by', value: 'Every Grave Knight' });
      break;
    case 'gate':
      f.rows.push({
        label: 'Opens again',
        value: NIGHT.exits.map((t) => nightTime(t)).join(', '),
      });
      break;
  }
  return f;
}

/** Who walks the night: the class's feel, passive, body and starting skills. */
export function classFacts(id: ClassId): YardFacts {
  const c = CLASSES[id];
  const f = yard('Who walks the night', c.name, [c.feel]);
  f.rows.push({ label: 'Life', value: String(c.life) });
  f.rows.push({ label: 'Pace', value: `${c.speed} metres a second` });
  f.rows.push({
    label: 'Starts with one of',
    value: c.starters.map((s) => SKILLS[s]?.name ?? s).join(', '),
  });
  f.listHead = 'Passive';
  f.list.push({ name: c.passive.name, text: c.passive.text });
  return f;
}

/** A way to play, with its numbers. */
export function modeFacts(id: ModeId): YardFacts {
  switch (id) {
    case 'night': {
      const f = yard('Ways to play', MODE_NAME.night, [
        'Your skills cast themselves. You only move. Shards level you up, mend you when you are badly hurt, and deal cards: a new skill, a rank, or a keepsake.',
        `Dawn comes at ${nightTime(NIGHT.dawn)}, and the Bell-Eater rises with it. Kill it and the night is won.`,
      ]);
      f.rows.push({ label: 'Dawn', value: nightTime(NIGHT.dawn) });
      f.rows.push({ label: 'First Grave Knight', value: nightTime(NIGHT.firstElite) });
      return f;
    }
    case 'daily': {
      const f = yard('Ways to play', MODE_NAME.daily, [
        'One night a day, the same for everyone: the same starting skill and one special rule. It pays remembrance.',
      ]);
      f.listHead = 'The rules a day can bring';
      for (const r of Object.values(NIGHT_RULES)) f.list.push({ name: r.name, text: r.text });
      return f;
    }
    case 'practice':
      return yard('Ways to play', MODE_NAME.practice, [
        'Set your skills, keepsakes, gear and rites, and pick the minute to start at.',
        'Nothing is kept here: no remembrance, no codex, no records. No headstones are thrown and the earth stays still.',
      ]);
    case 'ossuary': {
      const f = yard('Ways to play', MODE_NAME.ossuary, [
        `Every night pays ${REMEMBRANCE}. Spend it in the Ossuary between nights on niches: a choice of starting skill, a keepsake to carry, a reroll, and a few small, capped strengths.`,
      ]);
      f.rows.push({
        label: 'Survived',
        value: `1 for every ${EARN.secondsEach} seconds, up to dawn`,
      });
      f.rows.push({ label: 'Each Grave Knight', value: String(EARN.elite) });
      f.rows.push({ label: 'The Bell-Eater', value: String(EARN.boss) });
      f.rows.push({ label: 'Leaving at dawn', value: String(EARN.dawn) });
      f.rows.push({ label: 'Each exit past dawn', value: String(EARN.exit) });
      return f;
    }
  }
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

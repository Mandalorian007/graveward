/**
 * The Ossuary's rules (docs/design/ossuary.md): what a night pays in remembrance, what may be
 * bought with it, and what the next night is sent (`RunOptions.unlocks`). Pure and deterministic:
 * no clock, no storage. `game/save.ts` keeps `OssuaryState`; `game/flow.ts` calls `afterNight`
 * and `unlocksFor`; `rules/run.ts` calls `cleanUnlocks` and `carryUnlocks`.
 */
import { CLASSES } from '../content/classes';
import { KEEPSAKES } from '../content/keepsakes';
import { EARN, OSSUARY, type OssuaryEntry, type OssuaryTier, TIER_NEEDS } from '../content/ossuary';
import { DEALT_SKILLS, SKILLS } from '../content/skills';
import { START_BANISHES, START_REROLLS } from './build';
import { NIGHT } from './director';
import type { BuildState, ClassId, KeepsakeId, RunResult, RunUnlocks, SkillId } from './types';
import { HERO } from './world';

// ------------------------------------------------------------------ the night's side ----

/** The most the night will take, whatever it is sent. The catalogue stays inside these. */
export const UNLOCK_CAPS = {
  rerolls: 3,
  banishes: 2,
  life: 15,
  reach: 0.5,
  headStart: 1,
} as const;

/** `RunUnlocks` with every field present and in range. */
export interface CleanUnlocks {
  startSkill: SkillId | null;
  startKeepsake: KeepsakeId | null;
  rerolls: number;
  banishes: number;
  life: number;
  reach: number;
  headStart: number;
  casket: boolean;
}

export const NO_UNLOCKS: Readonly<CleanUnlocks> = Object.freeze({
  startSkill: null,
  startKeepsake: null,
  rerolls: 0,
  banishes: 0,
  life: 0,
  reach: 0,
  headStart: 0,
  casket: false,
});

function clamp(v: unknown, max: number, whole: boolean): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return 0;
  const n = whole ? Math.floor(v) : v;
  return Math.min(n, max);
}

/** Clamp what the night was sent: out-of-range numbers are capped, unknown ids are dropped. */
export function cleanUnlocks(u: RunUnlocks | undefined): Readonly<CleanUnlocks> {
  if (!u) return NO_UNLOCKS;
  return {
    startSkill: u.startSkill && DEALT_SKILLS.includes(u.startSkill) ? u.startSkill : null,
    startKeepsake: u.startKeepsake && u.startKeepsake in KEEPSAKES ? u.startKeepsake : null,
    rerolls: clamp(u.rerolls, UNLOCK_CAPS.rerolls, true),
    banishes: clamp(u.banishes, UNLOCK_CAPS.banishes, true),
    life: clamp(u.life, UNLOCK_CAPS.life, false),
    reach: clamp(u.reach, UNLOCK_CAPS.reach, false),
    headStart: clamp(u.headStart, UNLOCK_CAPS.headStart, true),
    casket: u.casket === true,
  };
}

/**
 * Put what is carried into a fresh build. The chosen starting skill takes the place of the
 * random one (the draw has already been made, so the night's other dice do not move) when it
 * suits the class (`startSkillSuits`); otherwise she keeps her own. The keepsake goes in at rank
 * 1, and the extra rerolls and banishes are added.
 */
export function carryUnlocks(build: BuildState, u: Readonly<CleanUnlocks>): void {
  const first = build.skills[0];
  if (u.startSkill && first && startSkillSuits(build.classId, u.startSkill)) {
    first.id = u.startSkill;
  }
  if (u.startKeepsake && !build.keepsakes.some((k) => k.id === u.startKeepsake)) {
    build.keepsakes.push({ id: u.startKeepsake, rank: 1 });
  }
  build.rerolls += u.rerolls;
  build.banishes += u.banishes;
}

// ------------------------------------------------------------------ between nights ----

/** What the save keeps. Plain data; `repairOssuary` rebuilds it from anything. */
export interface OssuaryState {
  /** Remembrance in hand. */
  remembrance: number;
  /** Remembrance ever earned (never goes down; respec does not touch it). */
  earned: number;
  /** Nights ended since the Ossuary opened. */
  nights: number;
  /** Ids of the niches held, in the order they were bought. */
  owned: string[];
  /** The skill you chose to start with, or null: the night chooses an Iron one. */
  startSkill: SkillId | null;
  /** The keepsake you chose to carry in, or null. */
  startKeepsake: KeepsakeId | null;
  /** The last night was lost (the Ember lights the next one, if you hold it). */
  lastLost: boolean;
}

export function emptyOssuary(): OssuaryState {
  return {
    remembrance: 0,
    earned: 0,
    nights: 0,
    owned: [],
    startSkill: null,
    startKeepsake: null,
    lastLost: false,
  };
}

const BY_ID: ReadonlyMap<string, OssuaryEntry> = new Map(OSSUARY.map((e) => [e.id, e]));

export function ossuaryEntry(id: string): OssuaryEntry | undefined {
  return BY_ID.get(id);
}

function whole(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Any stored value in, a sound state out: unknown niches go, choices you cannot make reset. */
export function repairOssuary(raw: unknown): OssuaryState {
  const s = emptyOssuary();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  s.remembrance = whole(r.remembrance);
  s.earned = Math.max(whole(r.earned), s.remembrance);
  s.nights = whole(r.nights);
  if (Array.isArray(r.owned)) {
    for (const id of r.owned) {
      if (typeof id === 'string' && BY_ID.has(id) && !s.owned.includes(id)) s.owned.push(id);
    }
  }
  s.lastLost = r.lastLost === true;
  const skill = r.startSkill as SkillId;
  if (typeof skill === 'string' && startSkillChoices(s).includes(skill)) s.startSkill = skill;
  const keep = r.startKeepsake as KeepsakeId;
  if (typeof keep === 'string' && startKeepsakeChoices(s).includes(keep)) s.startKeepsake = keep;
  return s;
}

export interface RemembranceLine {
  /** Plain words, e.g. "8:20 survived". */
  label: string;
  amount: number;
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What a finished night pays, line by line. A lost night still pays for its time and elites. */
export function remembranceFor(result: RunResult): { total: number; lines: RemembranceLine[] } {
  const lines: RemembranceLine[] = [];
  const dawn = result.dawnAt || NIGHT.dawn;
  const time = Math.floor(Math.min(result.time, dawn) / EARN.secondsEach);
  if (time > 0)
    lines.push({ label: `${clock(Math.min(result.time, dawn))} survived`, amount: time });
  const elites = whole(result.elitesSlain);
  if (elites > 0) {
    lines.push({
      label: elites === 1 ? '1 Grave Knight' : `${elites} Grave Knights`,
      amount: elites * EARN.elite,
    });
  }
  if (result.bossSlain) lines.push({ label: 'the Bell-Eater', amount: EARN.boss });
  if (result.won) lines.push({ label: 'dawn', amount: EARN.dawn });
  let exits = 0;
  for (const at of NIGHT.exits) if (result.time >= at) exits++;
  if (exits > 0) lines.push({ label: 'staying past dawn', amount: exits * EARN.exit });
  let total = 0;
  for (const l of lines) total += l.amount;
  return { total, lines };
}

/** The end screen's one line. */
export function remembranceLine(earned: number, total: number): string {
  return `+${earned} remembrance. ${total} to spend in the Ossuary.`;
}

/** Bank a finished night: pay it, count it, and note whether it was lost (for the Ember). */
export function afterNight(
  state: OssuaryState,
  result: RunResult,
): { state: OssuaryState; earned: number; lines: RemembranceLine[] } {
  const pay = remembranceFor(result);
  return {
    state: {
      ...state,
      owned: state.owned.slice(),
      remembrance: state.remembrance + pay.total,
      earned: state.earned + pay.total,
      nights: state.nights + 1,
      lastLost: !result.won,
    },
    earned: pay.total,
    lines: pay.lines,
  };
}

/** A tier is open once you hold enough niches (of any tier). */
export function tierOpen(state: OssuaryState, tier: OssuaryTier): boolean {
  return state.owned.length >= TIER_NEEDS[tier - 1]!;
}

/** How many more niches open this tier (0 when open). */
export function tierWants(state: OssuaryState, tier: OssuaryTier): number {
  return Math.max(0, TIER_NEEDS[tier - 1]! - state.owned.length);
}

export type BuyState = 'owned' | 'ok' | 'poor' | 'needs' | 'locked';

/** Where a niche stands: held, buyable, too dear, waiting on its lower rank, or shelf shut. */
export function buyState(state: OssuaryState, id: string): BuyState {
  const e = BY_ID.get(id);
  if (!e) return 'locked';
  if (state.owned.includes(id)) return 'owned';
  if (!tierOpen(state, e.tier)) return 'locked';
  if (e.needs && !state.owned.includes(e.needs)) return 'needs';
  return state.remembrance >= e.cost ? 'ok' : 'poor';
}

/** Buy a niche. Returns the same state when it cannot be bought. */
export function buy(state: OssuaryState, id: string): OssuaryState {
  if (buyState(state, id) !== 'ok') return state;
  const e = BY_ID.get(id)!;
  return { ...state, remembrance: state.remembrance - e.cost, owned: [...state.owned, id] };
}

/** What every held niche cost together. */
export function spent(state: OssuaryState): number {
  let n = 0;
  for (const id of state.owned) n += BY_ID.get(id)?.cost ?? 0;
  return n;
}

/** Take everything back, free: every niche is emptied and its full price returned. */
export function respec(state: OssuaryState): OssuaryState {
  return {
    ...state,
    remembrance: state.remembrance + spent(state),
    owned: [],
    startSkill: null,
    startKeepsake: null,
  };
}

/**
 * Whether the Ossuary's chosen first skill walks with this class. The Warden takes any (the
 * Ossuary was made for her); any other class only one from her own school, so the Lamplighter
 * keeps her Candle start. Two skills at the start were measured as too strong for her.
 */
export function startSkillSuits(classId: ClassId, skill: SkillId): boolean {
  if (classId === 'warden') return true;
  const own = CLASSES[classId].starters[0];
  return own !== undefined && SKILLS[own].school === SKILLS[skill].school;
}

/** The skills you may choose to start with (empty until a "hand" is held). */
export function startSkillChoices(state: OssuaryState): SkillId[] {
  const out: SkillId[] = [];
  for (const id of state.owned) {
    const g = BY_ID.get(id)?.grant;
    if (g?.kind !== 'start-school') continue;
    for (const s of DEALT_SKILLS) if (SKILLS[s].school === g.school) out.push(s);
  }
  return out;
}

/** The keepsakes you may choose to carry in. */
export function startKeepsakeChoices(state: OssuaryState): KeepsakeId[] {
  const out: KeepsakeId[] = [];
  for (const id of state.owned) {
    const g = BY_ID.get(id)?.grant;
    if (g?.kind === 'start-keepsake') out.push(g.id);
  }
  return out;
}

/** Choose the starting skill (null: let the night choose). An unowned choice is refused. */
export function setStartSkill(state: OssuaryState, id: SkillId | null): OssuaryState {
  if (id !== null && !startSkillChoices(state).includes(id)) return state;
  return { ...state, startSkill: id };
}

export function setStartKeepsake(state: OssuaryState, id: KeepsakeId | null): OssuaryState {
  if (id !== null && !startKeepsakeChoices(state).includes(id)) return state;
  return { ...state, startKeepsake: id };
}

/** Whether the Ember will light the next night: you hold it and the last night was lost. */
export function emberLit(state: OssuaryState): boolean {
  return state.lastLost && state.owned.includes('ember');
}

/** What the next night is sent. Empty (`{}`) when nothing is held. */
export function unlocksFor(state: OssuaryState): RunUnlocks {
  const u: RunUnlocks = {};
  let rerolls = 0;
  let banishes = 0;
  let life = 0;
  let reach = 0;
  for (const id of state.owned) {
    const g = BY_ID.get(id)?.grant;
    if (!g) continue;
    if (g.kind === 'reroll') rerolls++;
    else if (g.kind === 'banish') banishes++;
    else if (g.kind === 'life') life += g.points;
    else if (g.kind === 'reach') reach += g.metres;
    else if (g.kind === 'casket') u.casket = true;
  }
  if (rerolls) u.rerolls = rerolls;
  if (banishes) u.banishes = banishes;
  if (life) u.life = life;
  if (reach) u.reach = reach;
  if (emberLit(state)) u.headStart = 1;
  if (state.startSkill && startSkillChoices(state).includes(state.startSkill)) {
    u.startSkill = state.startSkill;
  }
  if (state.startKeepsake && startKeepsakeChoices(state).includes(state.startKeepsake)) {
    u.startKeepsake = state.startKeepsake;
  }
  return u;
}

/** Every niche held and every choice made: the most the night can be sent (for the sims). */
export function everyUnlock(): RunUnlocks {
  let s = emptyOssuary();
  s.owned = OSSUARY.map((e) => e.id);
  s.lastLost = true;
  s = setStartKeepsake(s, 'spare-nails');
  return unlocksFor(s);
}

/** The next night's start in whole numbers, for the Ossuary's "what you carry" line. */
export interface NightStart {
  /** Null: the night chooses an Iron skill. */
  skill: SkillId | null;
  keepsake: KeepsakeId | null;
  rerolls: number;
  banishes: number;
  life: number;
  /** A card is waiting at dusk (the Ember is lit). */
  ember: boolean;
  casket: boolean;
}

/** `baseLife`: the class's own life (the boon is points on top of it). Default: the Warden's. */
export function nightStart(state: OssuaryState, baseLife: number = HERO.life): NightStart {
  const u = cleanUnlocks(unlocksFor(state));
  return {
    skill: u.startSkill,
    keepsake: u.startKeepsake,
    rerolls: START_REROLLS + u.rerolls,
    banishes: START_BANISHES + u.banishes,
    life: Math.round(baseLife + u.life),
    ember: u.headStart > 0,
    casket: u.casket,
  };
}

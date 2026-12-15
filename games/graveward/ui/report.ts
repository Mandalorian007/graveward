/**
 * The end-of-night report as words and numbers: why the night ended, what the build did, and
 * how the night stood against the records. Pure (no DOM): `report-view.ts` draws what this says.
 * It reads only the night's `RunResult` and content data; the shell adds what only it knows
 * (that the night was given up, the records before tonight).
 */
import { attackWords } from '../content/codex';
import { SKILLS } from '../content/skills';
import { KIND_STATS } from '../rules/enemies';
import type {
  DeathDetail,
  EnemyKind,
  KeepsakeId,
  NightMarkKind,
  RiteId,
  RunResult,
  SkillId,
  StateId,
} from '../rules/types';
import { ENEMY_KINDS } from '../rules/types';
import { YARD_OBSTACLES } from '../rules/yard';
import {
  CHAIN_COUNT,
  chainCopy,
  clock,
  endCopy,
  GEAR_SLOTS,
  gearName,
  humanize,
  isVow,
  joinNames,
  keepsakeName,
  riteCopy,
  SLOT_NAME,
  skillName,
  UNION_PARTS,
} from './copy';

/** The save's records as they stood before this night (`BestNight`, read through its fields). */
export interface ReportRecords {
  longestTime: number;
  highestLevel: number;
  mostKills: number;
  nights: number;
  chainsSeen: readonly string[];
}

export interface ReportExtras {
  /** The player gave the night up from the pause menu. */
  gaveUp?: boolean;
  /** The records this night beat. */
  newBests?: readonly ('time' | 'level' | 'kills')[];
  /** The records before this night, to say what was beaten and which chains are new. */
  prev?: ReportRecords;
}

export interface ReportTile {
  key: 'time' | 'level' | 'kills' | 'chains' | 'shards';
  value: string;
  label: string;
  /** This night beat the record. */
  best: boolean;
  /** "Best 03:10" or "Was 03:10": the record to measure against, when there is one. */
  note: string | null;
}

export interface ReportSkill {
  id: SkillId;
  name: string;
  /** "Rank 3", an Oath's name, "Vow", "Union". */
  detail: string;
  vow: boolean;
  damage: number;
  /** Share of all the night's damage, 0..1. */
  share01: number;
  /** The bar's length: share against the best skill's share, 0..1. */
  bar01: number;
  kills: number;
  chainsStarted: number;
  chainsFinished: number;
}

export interface ReportBlow {
  /** "8 Wraith charges" */
  what: string;
  amount: number;
  /** Share of the life lost in the window, 0..1. */
  share01: number;
}

export interface ReportKind {
  kind: EnemyKind;
  name: string;
  count: number;
  bar01: number;
}

export interface ReportChain {
  id: string;
  name: string;
  state: StateId | null;
  count: number;
  /** Never seen on any night before this one. */
  fresh: boolean;
}

export interface ReportItem {
  type: 'keepsake' | 'gear' | 'rite';
  id: string;
  name: string;
  detail: string;
}

export interface ReportMark {
  /** Where along the night, 0..1. */
  at01: number;
  kind: NightMarkKind;
  t: number;
}

export interface ReportChart {
  /** Seconds the chart spans, from `from`. */
  span: number;
  /** Seconds since dusk where the chart starts: 0, or the minute a practice yard opened at. */
  from: number;
  /** Life 0..1 at each point, from the start of the night to its end. */
  life: { t: number; v: number }[];
  /** The dead on screen at each point. */
  dead: { t: number; v: number }[];
  deadMax: number;
  marks: ReportMark[];
  /** Which kinds of mark are on the chart, for the legend. */
  legend: NightMarkKind[];
}

export interface Report {
  won: boolean;
  gaveUp: boolean;
  banner: string;
  /** What ended the night: one sentence. */
  cause: string;
  /** Where, among how many, and how fast (a death only). */
  how: string | null;
  /** When, against dawn. */
  when: string;
  /** What dealt the blows of the last seconds (a death only). */
  blows: ReportBlow[];
  blowsTitle: string | null;
  tip: string | null;
  tiles: ReportTile[];
  skills: ReportSkill[];
  /** Damage that no skill dealt (a shrine's fire), as a share; 0 when none. */
  otherShare01: number;
  /** Chains begun on graves the Ossuarist's Gravekeeper dug (credited to no skill); 0 when none. */
  keeperChains: number;
  totalDamage: number;
  kinds: ReportKind[];
  elitesKilled: number;
  /** Short facts: best moment, biggest burst of chains, elites, life lost. */
  facts: { label: string; value: string; note: string }[];
  chains: ReportChain[];
  chainsFound: string;
  items: ReportItem[];
  chart: ReportChart | null;
  /** False for a result with no stats (an old build of the rules): only the plain parts show. */
  hasStats: boolean;
}

function kindName(kind: EnemyKind): string {
  return KIND_STATS[ENEMY_KINDS.indexOf(kind)]?.name ?? humanize(kind);
}

/** "1,204": the report's numbers are read, not compared digit by digit. */
export function count(n: number): string {
  const s = String(Math.max(0, Math.round(n)));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "62%", and "<1%" for a sliver that is not nothing. */
export function percent(v01: number): string {
  if (!(v01 > 0)) return '0%';
  const p = Math.round(v01 * 100);
  return p < 1 ? '<1%' : `${p}%`;
}

/** Beside which thing, by kind. */
const OBSTACLE_PLACE: Record<(typeof YARD_OBSTACLES)[number]['kind'], string> = {
  crypt: 'beside the crypt',
  monument: 'beside a monument',
  tree: 'under a tree',
  brazier: 'by a brazier',
  mausoleum: 'beside a mausoleum',
  obelisk: 'beside the obelisk',
  tower: 'beside a tower',
  pool: 'at the water',
  stone: 'among the standing stones',
  bell: 'by the bell',
};

/** Where in the yard, in plain words, from the place the warden fell. */
export function placeWords(d: Pick<DeathDetail, 'x' | 'z' | 'fence01'>): string {
  if (d.fence01 >= 0.9) return 'at the fence';
  let best = '';
  let bestEdge = 3.5;
  for (const o of YARD_OBSTACLES) {
    const edge = Math.hypot(d.x - o.x, d.z - o.z) - o.r;
    if (edge >= bestEdge) continue;
    bestEdge = edge;
    best = OBSTACLE_PLACE[o.kind];
  }
  if (best) return best;
  if (d.fence01 < 0.2) return 'in the middle of the yard';
  if (d.fence01 >= 0.72) return 'near the fence';
  return 'out in the open yard';
}

/** "surrounded by 34 dead", "with 3 dead in reach", "with none of the dead in reach". */
export function crowdWords(near: number): string {
  if (near <= 0) return 'with none of the dead in reach';
  if (near === 1) return 'with one of the dead in reach';
  if (near >= 12) return `surrounded by ${count(near)} dead`;
  return `with ${count(near)} dead in reach`;
}

/** "Life fell from 60 to 0 in 4 s." */
export function fallWords(d: Pick<DeathDetail, 'lifeFrom' | 'lifeMax' | 'fallSeconds'>): string {
  const from = Math.max(1, Math.round(d.lifeFrom));
  if (d.fallSeconds < 0.35) {
    return from >= Math.round(d.lifeMax)
      ? 'One blow took all your life.'
      : `One blow took your last ${from} life.`;
  }
  const s = d.fallSeconds < 9.5 ? d.fallSeconds.toFixed(d.fallSeconds < 3 ? 1 : 0) : '10';
  const full = from >= Math.round(d.lifeMax) ? `full (${from})` : String(from);
  return `Life fell from ${full} to 0 in ${s.replace(/\.0$/, '')} s.`;
}

function causeLine(r: RunResult, fallback: string): string {
  const d = r.death;
  if (!d?.detail?.elite || d.by === 'bell-eater') return fallback;
  // The same words as the plain line, with the one fact it leaves out.
  return `An elite ${kindName(d.by)}'s ${attackWords(d.by, d.attack).one} killed you.`;
}

function blowsOf(d: DeathDetail): ReportBlow[] {
  const total = d.sources.reduce((n, s) => n + s.amount, 0);
  return d.sources.slice(0, 3).map((s) => {
    const name = `${s.elite && s.by !== 'bell-eater' ? 'elite ' : ''}${kindName(s.by)}`;
    const words = attackWords(s.by, s.attack);
    const noun = s.hits === 1 ? words.one : words.many;
    return {
      // The earth is the buried dead's, not one Shambler's: "2 hands from the earth".
      what: s.attack === 'earth' ? `${count(s.hits)} ${noun}` : `${count(s.hits)} ${name} ${noun}`,
      amount: Math.max(1, Math.round(s.amount)),
      share01: total > 0 ? s.amount / total : 0,
    };
  });
}

function skillDetail(r: RunResult, id: SkillId): string {
  const owned = r.build.skills.find((s) => s.id === id);
  const data = SKILLS[id];
  if (!owned) {
    // A skill the build no longer holds: spent in a union. (Graves are credited to whoever dug
    // them, and the Gravekeeper's to him alone; an Arc row without the Arc is the Sexton's
    // Ledger's graves, which the rules count as the Arc's.)
    for (const k of r.build.skills) {
      if (UNION_PARTS[k.id]?.includes(id)) return `Joined into ${skillName(k.id)}`;
    }
    if (id !== 'gravediggers-arc') return 'No longer in your build';
    return r.build.gear.relic === 'sextons-ledger'
      ? `Dug by your ${gearName('sextons-ledger')}`
      : 'Dug by your other skills';
  }
  const oath =
    owned.oath === 'awakened'
      ? data?.awakened?.name
      : owned.oath === 'oath'
        ? data?.oath?.name
        : null;
  let detail = oath ?? `Rank ${owned.rank}`;
  if (isVow(id)) detail = `Vow · ${detail}`;
  else if (data?.special === 'union') detail = `Union · ${detail}`;
  if (owned.endless > 0) detail += ` · endless ${owned.endless}`;
  return detail;
}

function tilesOf(r: RunResult, x: ReportExtras): ReportTile[] {
  const beat = new Set(x.newBests ?? []);
  const prev = x.prev && x.prev.nights > 0 ? x.prev : null;
  const note = (key: 'time' | 'level' | 'kills', old: string): string | null => {
    if (!prev) return null;
    return beat.has(key) ? `Was ${old}` : `Best ${old}`;
  };
  const tiles: ReportTile[] = [
    {
      key: 'time',
      value: clock(r.time),
      label: 'Time',
      best: beat.has('time'),
      note: note('time', clock(prev?.longestTime ?? 0)),
    },
    {
      key: 'level',
      value: String(r.level),
      label: 'Level',
      best: beat.has('level'),
      note: note('level', String(prev?.highestLevel ?? 0)),
    },
    {
      key: 'kills',
      value: count(r.kills),
      label: 'Slain',
      best: beat.has('kills'),
      note: note('kills', count(prev?.mostKills ?? 0)),
    },
    { key: 'chains', value: count(r.chainsFired), label: 'Chains fired', best: false, note: null },
  ];
  if (r.stats) {
    tiles.push({
      key: 'shards',
      value: count(r.stats.shards),
      label: 'Shards',
      best: false,
      note: null,
    });
  }
  return tiles;
}

function chartOf(r: RunResult): ReportChart | null {
  const s = r.stats;
  if (!s || s.timeline.life.length < 2) return null;
  // A yard that opened at 8:00 charts from 8:00: nothing before it happened.
  const from = s.timeline.from ?? 0;
  const span = Math.max(r.time - from, s.timeline.every * s.timeline.life.length, 1);
  const life: { t: number; v: number }[] = [{ t: from, v: 1 }];
  const dead: { t: number; v: number }[] = [{ t: from, v: 0 }];
  let deadMax = 1;
  for (let k = 0; k < s.timeline.life.length; k++) {
    const t = from + (k + 1) * s.timeline.every;
    life.push({ t, v: Math.max(0, Math.min(1, s.timeline.life[k]!)) });
    const n = s.timeline.dead[k]!;
    dead.push({ t, v: n });
    if (n > deadMax) deadMax = n;
  }
  const last = life[life.length - 1]!;
  if (r.death) {
    // The fall ends at nothing, at the moment of death.
    if (r.time > last.t) life.push({ t: r.time, v: 0 });
    else last.v = 0;
  }
  const lastDead = dead[dead.length - 1]!;
  if (r.time > lastDead.t) dead.push({ t: r.time, v: lastDead.v });
  const marks: ReportMark[] = [];
  const legend = new Set<NightMarkKind>();
  for (const m of s.marks) {
    marks.push({ t: m.t, kind: m.kind, at01: Math.max(0, Math.min(1, (m.t - from) / span)) });
    legend.add(m.kind);
  }
  const order: NightMarkKind[] = [
    'level',
    'elite',
    'reliquary',
    'boss',
    'boss-dead',
    'stay',
    'death',
  ];
  return { span, from, life, dead, deadMax, marks, legend: order.filter((k) => legend.has(k)) };
}

/** Builds the whole report from a finished night. */
export function buildReport(r: RunResult, x: ReportExtras = {}): Report {
  const gaveUp = x.gaveUp ?? (!r.won && !r.death);
  const words = endCopy(r, gaveUp);
  const s = r.stats;
  const d = !r.won && !gaveUp ? r.death?.detail : undefined;

  // Every skill the night used: the build's, in slot order, then any spent in a union.
  const ids: SkillId[] = r.build.skills.map((k) => k.id);
  for (const k of s?.skills ?? []) if (!ids.includes(k.id)) ids.push(k.id);
  const total = s?.damage ?? 0;
  const skills: ReportSkill[] = ids.map((id) => {
    const st = s?.skills.find((k) => k.id === id);
    // Every fresh grave is the Arc's ground in the rules, so a build without the Arc still
    // shows the chains its graves began; call that row what the player saw.
    const graves = id === 'gravediggers-arc' && !r.build.skills.some((k) => k.id === id);
    const joined = r.build.skills.some((k) => UNION_PARTS[k.id]?.includes(id));
    return {
      id,
      name: graves && !joined ? 'Fresh graves' : skillName(id),
      detail: skillDetail(r, id),
      vow: isVow(id),
      damage: st?.damage ?? 0,
      share01: total > 0 ? (st?.damage ?? 0) / total : 0,
      bar01: 0,
      kills: st?.kills ?? 0,
      chainsStarted: st?.chainsStarted ?? 0,
      chainsFinished: st?.chainsFinished ?? 0,
    };
  });
  if (s) skills.sort((a, b) => b.damage - a.damage);
  const top = skills.reduce((m, k) => Math.max(m, k.share01), 0);
  for (const k of skills) k.bar01 = top > 0 ? k.share01 / top : 0;

  const kinds: ReportKind[] = [];
  if (s) {
    let most = 1;
    for (const kind of ENEMY_KINDS) most = Math.max(most, s.killsByKind[kind] ?? 0);
    for (const kind of ENEMY_KINDS) {
      const n = s.killsByKind[kind] ?? 0;
      if (n > 0) kinds.push({ kind, name: kindName(kind), count: n, bar01: n / most });
    }
    kinds.sort((a, b) => b.count - a.count);
  }

  const facts: Report['facts'] = [];
  if (s) {
    if (s.bestMoment.kills > 1) {
      facts.push({
        label: 'Best moment',
        value: `${count(s.bestMoment.kills)} slain in ${s.bestMoment.seconds} s`,
        note: `at ${clock(s.bestMoment.t)}`,
      });
    }
    if (s.chainBurst.count > 1) {
      facts.push({
        label: 'Biggest chain',
        value: `${count(s.chainBurst.count)} in one second`,
        note: `at ${clock(s.chainBurst.t)}`,
      });
    }
    if (s.elitesKilled > 0) {
      facts.push({ label: 'Elites put down', value: count(s.elitesKilled), note: '' });
    }
    facts.push({ label: 'Life lost', value: count(s.damageTaken), note: '' });
  }

  const known = new Set(x.prev?.chainsSeen ?? []);
  const hadNights = (x.prev?.nights ?? 0) > 0;
  const counts = new Map((s?.chains ?? []).map((c) => [c.id, c.count]));
  const chains: ReportChain[] = r.chainsSeen.map((id) => {
    const c = chainCopy(id);
    return {
      id,
      name: c?.name ?? humanize(id),
      state: c?.state ?? null,
      count: counts.get(id) ?? 0,
      fresh: hadNights && !known.has(id),
    };
  });
  chains.sort((a, b) => b.count - a.count);

  const items: ReportItem[] = [];
  for (const k of r.build.keepsakes) {
    items.push({
      type: 'keepsake',
      id: k.id as KeepsakeId,
      name: keepsakeName(k.id),
      detail: `Rank ${k.rank}`,
    });
  }
  for (const slot of GEAR_SLOTS) {
    const id = r.build.gear[slot];
    if (id) items.push({ type: 'gear', id, name: gearName(id), detail: SLOT_NAME[slot] });
  }
  for (const rite of r.build.rites) {
    items.push({ type: 'rite', id: rite as RiteId, name: riteCopy(rite).name, detail: 'Rite' });
  }

  return {
    won: r.won,
    gaveUp,
    banner: words.banner,
    cause: gaveUp || r.won ? words.cause : causeLine(r, words.cause),
    how: d ? `You were ${placeWords(d)}, ${crowdWords(d.near)}. ${fallWords(d)}` : null,
    when: words.when,
    blows: d ? blowsOf(d) : [],
    blowsTitle: d
      ? `What hit you in the last ${Math.max(1, Math.round(d.lookback))} seconds`
      : null,
    tip: words.tip,
    tiles: tilesOf(r, x),
    skills,
    otherShare01: s && total > 0 ? s.damageOther / total : 0,
    keeperChains: s?.keeperChains ?? 0,
    totalDamage: total,
    kinds,
    elitesKilled: s?.elitesKilled ?? 0,
    facts,
    chains,
    chainsFound: `${r.chainsSeen.length} of ${CHAIN_COUNT} kinds found`,
    items,
    chart: chartOf(r),
    hasStats: s !== undefined,
  };
}

/** The legend's words for each mark on the chart. */
export const MARK_WORD: Record<NightMarkKind, string> = {
  level: 'Level up',
  elite: 'Elite rose',
  reliquary: 'Reliquary',
  boss: 'The Bell-Eater rose',
  'boss-dead': 'Dawn: the Bell-Eater fell',
  stay: 'You stayed on',
  death: 'You fell',
};

/** The whole report as one sentence for a screen reader's dialog description. */
export function reportSummary(m: Report): string {
  return joinNames([m.cause, m.how ?? m.when].filter((t) => t.length > 0));
}

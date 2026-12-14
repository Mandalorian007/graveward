/**
 * The codex half of the save: what you have met across every night, and your record against it.
 * Pure data and pure functions (no engine, no DOM): `game/save.ts` stores it, `game/flow.ts`
 * folds each finished night into it, `ui/codex-model.ts` reads it.
 *
 * Things are "seen" the first time a night shows them to you (a card dealt, a casket opened, a
 * chain fired), taken or not. Keys in `seen` and `fresh`:
 *   `keepsake:<id>` `gear:<id>` `rite:<id>` `union:<skill>` `vow:<skill>` `chain:<id>`
 *   `awakened:<skill>` (the Awakened Oath of a skill)   `dead:<kind>` (`fresh` only)
 */
import { SKILLS } from '../content/skills';
import type { EnemyKind, RunResult, SkillId } from '../rules/types';
import { ENEMY_KINDS } from '../rules/types';

export interface DeadRecord {
  /** The night (1 = your first) you first met it. */
  met: number;
  slain: number;
  killedYou: number;
}

export interface SkillRecord {
  /** Nights you carried it. */
  nights: number;
  /** The highest rank it reached (6 is the Oath). */
  bestRank: number;
  /** Nights you carried it to dawn. */
  dawns: number;
}

export interface CodexSave {
  dead: Partial<Record<EnemyKind, DeadRecord>>;
  skills: Partial<Record<SkillId, SkillRecord>>;
  /** Everything a night has shown you (see the key list above). Sorted, unique. */
  seen: string[];
  /** Times each chain has fired, by chain id. */
  chains: Record<string, number>;
  /** Every one of the dead you have put down, across all nights. */
  totalSlain: number;
  /** The most chains fired in one night. */
  mostChains: number;
  /** What the last night added (keys as in `seen`, plus `dead:<kind>`), for the "new" marks. */
  fresh: string[];
}

export const defaultCodex = (): CodexSave => ({
  dead: {},
  skills: {},
  seen: [],
  chains: {},
  totalSlain: 0,
  mostChains: 0,
  fresh: [],
});

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
const strings = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v.filter((s): s is string => typeof s === 'string' && s.length > 0))].sort()
    : [];

/** Make any loaded value a valid codex, keeping every good field. */
export function repairCodex(raw: unknown): CodexSave {
  const out = defaultCodex();
  if (!isObject(raw)) return out;
  if (isObject(raw.dead)) {
    for (const kind of ENEMY_KINDS) {
      const d = raw.dead[kind];
      if (!isObject(d)) continue;
      out.dead[kind] = {
        met: Math.max(1, whole(d.met)),
        slain: whole(d.slain),
        killedYou: whole(d.killedYou),
      };
    }
  }
  if (isObject(raw.skills)) {
    // Skill ids are kept as they are: a save from a newer build may know skills this one does not.
    for (const id of Object.keys(raw.skills).sort()) {
      const s = raw.skills[id];
      if (!isObject(s)) continue;
      out.skills[id as SkillId] = {
        nights: whole(s.nights),
        bestRank: whole(s.bestRank),
        dawns: whole(s.dawns),
      };
    }
  }
  out.seen = strings(raw.seen);
  if (isObject(raw.chains)) {
    for (const id of Object.keys(raw.chains).sort()) {
      const n = whole(raw.chains[id]);
      if (n > 0) out.chains[id] = n;
    }
  }
  out.totalSlain = whole(raw.totalSlain);
  out.mostChains = whole(raw.mostChains);
  out.fresh = strings(raw.fresh);
  return out;
}

/** The `seen` key a level-up card stands for, or null (ranks and skills are not codex entries). */
export function cardKey(cardId: string): string | null {
  const [kind, id, tail] = cardId.split(':');
  if (!id) return null;
  if (kind === 'keep' || kind === 'keep-rank') return `keepsake:${id}`;
  if (kind === 'oath' && tail === 'awakened') return `awakened:${id}`;
  if (kind === 'skill' && SKILLS[id as SkillId]?.special === 'vow') return `vow:${id}`;
  return null;
}

/**
 * Fold one finished night into the codex. `night` is its number (1 = the first night ever).
 * Returns the new codex and how many entries are new, for the end screen's quiet line.
 */
export function recordCodex(
  codex: CodexSave,
  result: RunResult,
  night: number,
): { codex: CodexSave; fresh: string[] } {
  const next: CodexSave = {
    dead: { ...codex.dead },
    skills: { ...codex.skills },
    seen: codex.seen,
    chains: { ...codex.chains },
    totalSlain: codex.totalSlain + Math.max(0, Math.floor(result.kills)),
    mostChains: Math.max(codex.mostChains, Math.floor(result.chainsFired)),
    fresh: [],
  };
  const seen = new Set(codex.seen);
  const fresh: string[] = [];
  const see = (key: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    fresh.push(key);
  };
  const dead = (kind: EnemyKind): DeadRecord => {
    let d = next.dead[kind];
    if (!d) {
      d = { met: Math.max(1, night), slain: 0, killedYou: 0 };
      fresh.push(`dead:${kind}`);
    } else d = { ...d };
    next.dead[kind] = d;
    return d;
  };

  const c = result.codex;
  if (c) {
    for (const kind of c.met) dead(kind);
    for (const kind of ENEMY_KINDS) {
      const n = c.slain[kind] ?? 0;
      if (n > 0) dead(kind).slain += n;
    }
    for (const id of c.cards) {
      const key = cardKey(id);
      if (key) see(key);
    }
    for (const id of c.gear) see(`gear:${id}`);
    for (const id of c.rites) see(`rite:${id}`);
    for (const id of c.unions) see(`union:${id}`);
    for (const [id, n] of Object.entries(c.chains)) {
      if (n > 0) next.chains[id] = (next.chains[id] ?? 0) + n;
    }
  }
  if (result.death) dead(result.death.by).killedYou++;

  // The build you ended with: whatever it holds, you have seen.
  const b = result.build;
  for (const s of b.skills ?? []) {
    const r = next.skills[s.id] ?? { nights: 0, bestRank: 0, dawns: 0 };
    next.skills[s.id] = {
      nights: r.nights + 1,
      bestRank: Math.max(r.bestRank, s.rank),
      dawns: r.dawns + (result.won ? 1 : 0),
    };
    const special = SKILLS[s.id]?.special;
    if (special) see(`${special}:${s.id}`);
    if (s.oath === 'awakened') see(`awakened:${s.id}`);
  }
  for (const k of b.keepsakes ?? []) see(`keepsake:${k.id}`);
  for (const id of Object.values(b.gear ?? {})) if (id) see(`gear:${id}`);
  for (const id of b.rites ?? []) see(`rite:${id}`);
  for (const id of result.chainsSeen) {
    see(`chain:${id}`);
    // A night ended from outside the rules carries no counts: it fired at least once.
    if (!c) next.chains[id] = (next.chains[id] ?? 0) + 1;
  }

  next.seen = [...seen].sort();
  next.fresh = fresh.slice().sort();
  return { codex: next, fresh: next.fresh };
}

/** A version-1 save had only the chains seen: start the codex from those. */
export function codexFromV1(best: unknown): CodexSave {
  const out = defaultCodex();
  if (!isObject(best)) return out;
  for (const id of strings(best.chainsSeen)) {
    out.seen.push(`chain:${id}`);
    out.chains[id] = 1;
  }
  out.seen.sort();
  // Not the true total (version 1 never kept one): the best single night is the most we know.
  out.totalSlain = whole(best.mostKills);
  return out;
}

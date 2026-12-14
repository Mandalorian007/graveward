/**
 * The save: one slot, version 2, through the engine save store (localStorage on the web).
 * `{ settings, best, ossuary, codex }`. Volumes are not here: the engine's audio mixer keeps them itself under
 * the same game id (`mixerKey`), so the sliders and the mixer can never disagree.
 *
 * Every field is repaired on load (a bad or missing field falls back to its default, the rest is
 * kept). Version 1 grew the Ossuary additively (a v1 save without it repairs to an empty one).
 * Version 2 added the codex (`game/codex-save.ts`); a version-1 save is carried over by
 * `MIGRATIONS[1]` with its settings, bests and Ossuary untouched. The class picked last
 * (`settings.heroClass`) is folded in additively at version 2: a save without it, of either
 * version, repairs to the Warden and keeps everything else.
 */
import {
  createSaveStore,
  type Migrations,
  type SaveStore,
  type SaveStoreOptions,
} from '@thunderclap-engine/engine/save';
import { isClassId } from '../content/classes';
import { emptyOssuary, type OssuaryState, repairOssuary } from '../rules/ossuary';
import type { ClassId, RunResult } from '../rules/types';
import { type CodexSave, codexFromV1, defaultCodex, repairCodex } from './codex-save';

export const SAVE_GAME_ID = 'graveward';
export const SAVE_SLOT = 'main';
export const SAVE_VERSION = 2;

export interface Settings {
  /** Camera shake on heavy hits and the Bell-Eater: 0 (off) to 1 (full). */
  shake: number;
  /** Numbers that float up from the dead when they are hit. */
  damageNumbers: boolean;
  /** Softer, fewer full-screen flashes (level up, chains, the dawn bell). */
  reducedFlashes: boolean;
  /** Draw the scene with fewer pixels while frames run late (game/quality.ts). */
  adaptive: boolean;
  /**
   * The class picked last: the class choice opens on it and "Another night" keeps it. A save
   * from before the Lamplighter has none and loads as the Warden.
   */
  heroClass: ClassId;
}

/** The best night so far, field by field (each is its own best, not one night's). */
export interface BestNight {
  /** Seconds survived. */
  longestTime: number;
  highestLevel: number;
  mostKills: number;
  nights: number;
  /** Nights that reached dawn and left. */
  dawns: number;
  /** Every chain id ever seen (the codex seed for vows later). Sorted, unique. */
  chainsSeen: string[];
}

export interface SaveData {
  settings: Settings;
  best: BestNight;
  /** The Ossuary: remembrance and what it has bought (rules/ossuary.ts owns the shape). */
  ossuary: OssuaryState;
  /** Everything met across every night, and your record against it. */
  codex: CodexSave;
}

export const defaultSettings = (): Settings => ({
  shake: 1,
  damageNumbers: true,
  reducedFlashes: false,
  adaptive: true,
  heroClass: 'warden',
});

export const defaultBest = (): BestNight => ({
  longestTime: 0,
  highestLevel: 0,
  mostKills: 0,
  nights: 0,
  dawns: 0,
  chainsSeen: [],
});

export const defaultSave = (): SaveData => ({
  settings: defaultSettings(),
  best: defaultBest(),
  ossuary: emptyOssuary(),
  codex: defaultCodex(),
});

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;

export function repairSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!isObject(raw)) return d;
  // Older saves kept shake as an on/off switch (`screenShake`).
  const shake =
    typeof raw.shake === 'number' && Number.isFinite(raw.shake)
      ? Math.min(1, Math.max(0, raw.shake))
      : raw.screenShake === false
        ? 0
        : d.shake;
  return {
    shake,
    damageNumbers: bool(raw.damageNumbers, d.damageNumbers),
    reducedFlashes: bool(raw.reducedFlashes, d.reducedFlashes),
    adaptive: bool(raw.adaptive, d.adaptive),
    heroClass: isClassId(raw.heroClass) ? raw.heroClass : d.heroClass,
  };
}

export function repairBest(raw: unknown): BestNight {
  if (!isObject(raw)) return defaultBest();
  const chains = Array.isArray(raw.chainsSeen)
    ? raw.chainsSeen.filter((c): c is string => typeof c === 'string' && c.length > 0)
    : [];
  return {
    longestTime: count(raw.longestTime),
    highestLevel: Math.floor(count(raw.highestLevel)),
    mostKills: Math.floor(count(raw.mostKills)),
    nights: Math.floor(count(raw.nights)),
    dawns: Math.floor(count(raw.dawns)),
    chainsSeen: [...new Set(chains)].sort(),
  };
}

/** Make any loaded value a valid SaveData. */
export function repairSave(raw: unknown): SaveData {
  const r = isObject(raw) ? raw : {};
  return {
    settings: repairSettings(r.settings),
    best: repairBest(r.best),
    // A save from before the Ossuary has none: it starts empty and the bests are kept.
    ossuary: repairOssuary(r.ossuary),
    codex: repairCodex(r.codex),
  };
}

/** Fold one finished night into the bests. Returns what it beat, for the end panel. */
export function recordNight(
  best: BestNight,
  result: RunResult,
): { best: BestNight; newBests: ('time' | 'level' | 'kills')[] } {
  const newBests: ('time' | 'level' | 'kills')[] = [];
  // A first night beats nothing: there was nothing to beat.
  if (best.nights > 0) {
    if (result.time > best.longestTime) newBests.push('time');
    if (result.level > best.highestLevel) newBests.push('level');
    if (result.kills > best.mostKills) newBests.push('kills');
  }
  return {
    best: {
      longestTime: Math.max(best.longestTime, result.time),
      highestLevel: Math.max(best.highestLevel, result.level),
      mostKills: Math.max(best.mostKills, result.kills),
      nights: best.nights + 1,
      dawns: best.dawns + (result.won ? 1 : 0),
      chainsSeen: [...new Set([...best.chainsSeen, ...result.chainsSeen])].sort(),
    },
    newBests,
  };
}

/**
 * Version N's migration turns a version-N save into version N+1.
 * 1 → 2: the codex arrives, seeded from the chains the bests already remembered.
 */
export const MIGRATIONS: Migrations = {
  1: (data) => {
    const d = isObject(data) ? data : {};
    return { ...d, codex: isObject(d.codex) ? d.codex : codexFromV1(d.best) };
  },
};

export type GwSave = SaveStore<SaveData>;

export type GwSaveOptions = Pick<
  SaveStoreOptions<SaveData>,
  'host' | 'storage' | 'debounceMs' | 'autoFlush' | 'now'
>;

export function createGwSave(opts: GwSaveOptions = {}): GwSave {
  const store = createSaveStore<SaveData>({
    game: SAVE_GAME_ID,
    slot: SAVE_SLOT,
    version: SAVE_VERSION,
    migrations: MIGRATIONS,
    defaults: defaultSave,
    schema: isObject as unknown as (v: unknown) => v is SaveData,
    ...opts,
  });
  const loaded = store.get();
  const repaired = repairSave(loaded);
  if (JSON.stringify(repaired) !== JSON.stringify(loaded)) store.set(repaired);
  return store;
}

/**
 * The save: one slot, version 1, through the engine save store (localStorage on the web).
 * `{ settings, best }`. Volumes are not here: the engine's audio mixer keeps them itself under
 * the same game id (`mixerKey`), so the sliders and the mixer can never disagree.
 *
 * Every field is repaired on load (a bad or missing field falls back to its default, the rest is
 * kept), so the version stays 1 while fields are added.
 */
import {
  createSaveStore,
  type Migrations,
  type SaveStore,
  type SaveStoreOptions,
} from '@thunderclap-engine/engine/save';
import { emptyOssuary, type OssuaryState, repairOssuary } from '../rules/ossuary';
import type { RunResult } from '../rules/types';

export const SAVE_GAME_ID = 'graveward';
export const SAVE_SLOT = 'main';
export const SAVE_VERSION = 1;

export interface Settings {
  /** Camera shake on heavy hits and the Bell-Eater: 0 (off) to 1 (full). */
  shake: number;
  /** Numbers that float up from the dead when they are hit. */
  damageNumbers: boolean;
  /** Softer, fewer full-screen flashes (level up, chains, the dawn bell). */
  reducedFlashes: boolean;
  /** Draw the scene with fewer pixels while frames run late (game/quality.ts). */
  adaptive: boolean;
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
}

export const defaultSettings = (): Settings => ({
  shake: 1,
  damageNumbers: true,
  reducedFlashes: false,
  adaptive: true,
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

/** Version N's migration turns a version-N save into version N+1. None yet. */
export const MIGRATIONS: Migrations = {};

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

/**
 * Saves with a history, for tests, screenshots and the dev handle (`__gw.seedSave`): a player a
 * few nights in, and one who has seen everything. Built from content, so new skills, gear and
 * chains appear in them without edits here.
 */
import { GEAR_IDS } from '../content/gear';
import { DEALT_KEEPSAKES } from '../content/keepsakes';
import { DEALT_RITES } from '../content/rites';
import { CHAIN_IDS, maxRank, SKILLS } from '../content/skills';
import type { SkillId } from '../rules/types';
import { ENEMY_KINDS } from '../rules/types';
import { defaultCodex } from './codex-save';
import { defaultSave, type SaveData } from './save';

export type SeedKind = 'some' | 'all';

/** `some`: three nights in, no dawn yet. `all`: everything met, a long record. */
export function seededSave(kind: SeedKind): SaveData {
  const save = defaultSave();
  const codex = defaultCodex();
  const all = kind === 'all';
  const skills = Object.keys(SKILLS) as SkillId[];
  const seen: string[] = [];

  ENEMY_KINDS.forEach((k, i) => {
    if (!all && i > 3) return;
    const big = i >= 3;
    codex.dead[k] = {
      met: all ? 1 + i * 2 : 1 + Math.min(i, 2),
      slain: all ? (big ? 9 - (i - 3) * 6 : 5200 - i * 1700) : big ? 0 : 310 - i * 120,
      killedYou: all ? 4 - Math.min(i, 3) + (i === 4 ? 5 : 0) : i === 2 ? 2 : i === 3 ? 1 : 0,
    };
  });
  skills.forEach((id, i) => {
    const special = SKILLS[id].special;
    if (!all && (special || i % 3 === 2)) return;
    codex.skills[id] = {
      nights: all ? 22 - (i % 7) * 2 : 1 + (i % 3),
      bestRank: all ? maxRank(id) : Math.min(maxRank(id), 3 + (i % 3)),
      dawns: all ? 6 - (i % 5) : 0,
    };
    if (all && special) seen.push(`${special}:${id}`);
    if (all && SKILLS[id].awakened) seen.push(`awakened:${id}`);
  });
  DEALT_KEEPSAKES.forEach((id, i) => {
    if (all || i % 2 === 0) seen.push(`keepsake:${id}`);
  });
  GEAR_IDS.forEach((id, i) => {
    if (all || i % 3 === 0) seen.push(`gear:${id}`);
  });
  for (const id of DEALT_RITES) seen.push(`rite:${id}`);
  CHAIN_IDS.forEach((id, i) => {
    if (!all && i % 2 === 1) return;
    seen.push(`chain:${id}`);
    codex.chains[id] = all ? Math.max(1, 4100 - i * 205) : Math.max(1, 60 - i * 3);
  });
  codex.seen = [...new Set(seen)].sort();
  codex.totalSlain = Object.values(codex.dead).reduce((n, d) => n + (d?.slain ?? 0), 0);
  codex.mostChains = all ? 1840 : 212;
  codex.fresh = all ? [] : ['dead:grave-knight', codex.seen.find((s) => s.startsWith('gear:'))!];

  save.codex = codex;
  save.best = {
    longestTime: all ? 842 : 431,
    highestLevel: all ? 34 : 14,
    mostKills: all ? 1312 : 344,
    nights: all ? 31 : 3,
    dawns: all ? 7 : 0,
    chainsSeen: CHAIN_IDS.filter((id) => codex.chains[id] !== undefined).sort(),
  };
  return save;
}

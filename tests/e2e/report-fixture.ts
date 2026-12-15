/**
 * A long winning night with every part of the report full, for the report's layout check: a
 * real seeded night the rules bot plays to the dawn (in Node, through the rules), then filled
 * out to the most the game can show at once. Every skill slot and the vow, two skills spent in
 * a union, all five pieces of gear, every keepsake, both rites, every kind of chain, shrines'
 * share, the Gravekeeper's line, records to beat and three notes under the tiles.
 */
import { CHAINS } from '../../games/graveward/content/skills';
import { botChoice, botInput } from '../../games/graveward/rules/bot';
import { createRun } from '../../games/graveward/rules/run';
import type { RunInput, RunResult, SkillStat } from '../../games/graveward/rules/types';

/** The rules bot's Warden night on `seed`, leaving at the first dawn (seed 7 sees it). */
export function playNight(seed: number): RunResult {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  for (let i = 0; i < 60 * 60 * 20; i++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') return p.result;
      const c = p.kind === 'dawn' ? { kind: 'leave' as const } : botChoice(run);
      if (!c) break;
      run.choose(c);
      continue;
    }
    botInput(run, input);
    run.step(input, 1 / 60);
  }
  const r = run.result?.();
  if (!r) throw new Error('the night gave no result');
  return r;
}

/** `night`, filled to the most every section of the report can hold. */
export function fullReport(night: RunResult): RunResult {
  const s = night.stats;
  if (!s) throw new Error('the night kept no numbers');
  const skills: RunResult['build']['skills'] = [
    { id: 'funeral-march', rank: 6, oath: null, endless: 4 },
    { id: 'grasping-plot', rank: 6, oath: 'oath', endless: 12 },
    { id: 'coffin-nails', rank: 6, oath: 'awakened', endless: 7 },
    { id: 'vigil-candles', rank: 5, oath: null, endless: 0 },
    { id: 'murder-of-ravens', rank: 5, oath: null, endless: 0 },
    { id: 'restless-hound', rank: 4, oath: null, endless: 0 },
    { id: 'unmarked-grave', rank: 3, oath: null, endless: 0 },
  ];
  // The two the union took, and fresh graves from the Sexton's Ledger.
  const rows = [...skills.map((k) => k.id), 'passing-bell', 'pallbearers', 'gravediggers-arc'];
  const stats: SkillStat[] = rows.map((id, k) => ({
    id: id as SkillStat['id'],
    damage: Math.round(1_480_000 / (k + 1.4)),
    kills: Math.round(12_400 / (k + 1.2)),
    chainsStarted: k % 3 === 0 ? 1_204 - k * 50 : 0,
    chainsFinished: k % 2 === 0 ? 2_310 - k * 90 : 0,
  }));
  const damage = stats.reduce((n, k) => n + k.damage, 0);
  return {
    ...night,
    won: true,
    level: Math.max(night.level, 88),
    kills: Math.max(night.kills, 31_250),
    chainsFired: Math.max(night.chainsFired, 18_400),
    build: {
      ...night.build,
      classId: 'ossuarist',
      skills,
      keepsakes: [
        { id: 'whetstone', rank: 3 },
        { id: 'spare-nails', rank: 3 },
        { id: 'tallow', rank: 2 },
        { id: 'black-ribbon', rank: 3 },
      ],
      gear: {
        weapon: 'headsmans-axe',
        helm: 'deathwatch-helm',
        armor: 'mourning-plate',
        boots: 'sextons-boots',
        relic: 'sextons-ledger',
      },
      rites: ['mourning', 'bound-dead'],
    },
    chainsSeen: CHAINS.map((c) => c.id),
    stats: {
      ...s,
      skills: stats,
      damage: damage + 41_000,
      damageOther: 41_000,
      keeperChains: 1_337,
      chains: CHAINS.map((c, k) => ({ id: c.id, count: 3_000 - k * 97 })),
    },
  };
}

/** Records as they stood before the night, two of them beaten, and three notes under the tiles. */
export const FULL_EXTRAS = {
  newBests: ['time', 'kills'] as ('time' | 'level' | 'kills')[],
  prev: {
    longestTime: 598,
    highestLevel: 91,
    mostKills: 22_018,
    nights: 41,
    chainsSeen: CHAINS.slice(0, 6).map((c) => c.id),
  },
  notes: [
    { text: '+212 remembrance. 1,480 to spend in the Ossuary.', key: 'remembrance' },
    {
      text: "Today's best: saw the dawn, level 88. 12 days in a row.",
      key: 'daily',
      value: 'beaten',
      gold: true,
    },
    { text: '3 new in the codex', key: 'codex-new', value: '3' },
  ],
};

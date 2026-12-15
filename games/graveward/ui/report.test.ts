/**
 * The report's words and numbers, read from real seeded nights (so they cannot drift from what
 * the rules count) and from a few hand-made corners.
 */
import { describe, expect, it } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createRun, deathText } from '../rules/run';
import type { DeathDetail, RunInput, RunResult } from '../rules/types';
import {
  buildReport,
  count,
  crowdWords,
  fallWords,
  percent,
  placeWords,
  reportSummary,
} from './report';

const DT = 1 / 60;

/** A night to its end, or given up at `giveUpAt` seconds. Standing still gets you killed. */
function night(seed: string, walk: boolean, giveUpAt = 0): RunResult {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  for (let i = 0; i < 60 * 60 * 14; i++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') return p.result;
      run.choose(p.kind === 'dawn' ? { kind: 'leave' } : botChoice(run)!);
      continue;
    }
    if (giveUpAt > 0 && i >= giveUpAt * 60) break;
    if (walk) botInput(run, input);
    run.step(input, DT);
  }
  return run.result!();
}

const died = night('3', false);
const left = night('3', true, 45);

describe('small words', () => {
  it('writes numbers and shares the way the page shows them', () => {
    expect(count(14211.4)).toBe('14,211');
    expect(percent(0.534)).toBe('53%');
    expect(percent(0.004)).toBe('<1%');
    expect(percent(0)).toBe('0%');
  });

  it('says how many of the dead were in reach', () => {
    expect(crowdWords(0)).toBe('with none of the dead in reach');
    expect(crowdWords(1)).toBe('with one of the dead in reach');
    expect(crowdWords(5)).toBe('with 5 dead in reach');
    expect(crowdWords(34)).toBe('surrounded by 34 dead');
  });

  it('says how fast life fell', () => {
    expect(fallWords({ lifeFrom: 60, lifeMax: 100, fallSeconds: 4.2 })).toBe(
      'Life fell from 60 to 0 in 4 s.',
    );
    expect(fallWords({ lifeFrom: 100, lifeMax: 100, fallSeconds: 1.5 })).toBe(
      'Life fell from full (100) to 0 in 1.5 s.',
    );
    expect(fallWords({ lifeFrom: 12, lifeMax: 100, fallSeconds: 0 })).toBe(
      'One blow took your last 12 life.',
    );
    expect(fallWords({ lifeFrom: 100, lifeMax: 100, fallSeconds: 0.1 })).toBe(
      'One blow took all your life.',
    );
  });

  it('names the place by the fence and the middle', () => {
    expect(placeWords({ x: 0, z: 0, fence01: 0.95 })).toBe('at the fence');
    const far: Pick<DeathDetail, 'x' | 'z' | 'fence01'> = { x: 9999, z: 9999, fence01: 0.8 };
    expect(placeWords(far)).toBe('near the fence');
    expect(placeWords({ ...far, fence01: 0.5 })).toBe('out in the open yard');
    expect(placeWords({ ...far, fence01: 0.1 })).toBe('in the middle of the yard');
  });
});

describe('a night that ended in a death', () => {
  const m = buildReport(died);

  it('says what killed you, where, among how many, and how fast', () => {
    expect(died.death).toBeDefined();
    expect(m.banner).toBe('You fell');
    expect(m.cause).toMatch(/killed you\.$/);
    expect(m.how).toMatch(/^You were .+, .+dead.*\. (Life fell from|One blow took)/);
    expect(m.blowsTitle).toBe('What hit you in the last 10 seconds');
    expect(m.blows.length).toBeGreaterThan(0);
    expect(m.blows.length).toBeLessThanOrEqual(3);
    for (const b of m.blows) expect(b.what).toMatch(/^\d+ (elite )?[A-Z]/);
    expect(reportSummary(m)).toContain('killed you');
  });

  it('shares the damage out among the skills, and the shares add up', () => {
    expect(m.hasStats).toBe(true);
    expect(m.skills.length).toBeGreaterThan(0);
    const share = m.skills.reduce((a, k) => a + k.share01, 0) + m.otherShare01;
    // Each skill's damage is a whole number, so the shares meet 1 to within the rounding.
    expect(share).toBeCloseTo(1, 2);
    expect(m.skills[0]!.bar01).toBe(1);
    for (let i = 1; i < m.skills.length; i++) {
      expect(m.skills[i]!.damage).toBeLessThanOrEqual(m.skills[i - 1]!.damage);
    }
    // Every skill in the build has a row, whether or not it hit anything.
    for (const k of died.build.skills) expect(m.skills.some((r) => r.id === k.id)).toBe(true);
    expect(m.skills.reduce((a, k) => a + k.kills, 0)).toBeLessThanOrEqual(died.kills);
  });

  it('counts the dead by kind up to the night’s kills', () => {
    expect(m.kinds.reduce((a, k) => a + k.count, 0)).toBe(died.kills);
    expect(m.kinds[0]!.bar01).toBe(1);
  });

  it('draws the night from start to end, with the death last', () => {
    const c = m.chart!;
    expect(c.life[0]).toEqual({ t: 0, v: 1 });
    expect(c.life.at(-1)!.v).toBe(0);
    expect(c.span).toBeGreaterThanOrEqual(died.time);
    for (const k of c.marks) {
      expect(k.at01).toBeGreaterThanOrEqual(0);
      expect(k.at01).toBeLessThanOrEqual(1);
    }
    expect(c.marks.at(-1)!.kind).toBe('death');
    expect(c.legend).toContain('death');
  });

  it('has the five tiles, with no record talk on a first night', () => {
    expect(m.tiles.map((t) => t.key)).toEqual(['time', 'level', 'kills', 'chains', 'shards']);
    for (const t of m.tiles) {
      expect(t.best).toBe(false);
      expect(t.note).toBeNull();
    }
  });
});

describe('records', () => {
  const prev = { longestTime: 30, highestLevel: 99, mostKills: 1, nights: 4, chainsSeen: [] };

  it('marks what the night beat and says what it was', () => {
    const m = buildReport(died, { newBests: ['time', 'kills'], prev });
    const tile = (k: string) => m.tiles.find((t) => t.key === k)!;
    expect(tile('time').best).toBe(true);
    expect(tile('time').note).toBe('Was 00:30');
    expect(tile('kills').best).toBe(true);
    expect(tile('level').best).toBe(false);
    expect(tile('level').note).toBe('Best 99');
  });

  it('marks a chain as new only when earlier nights never saw it', () => {
    const r: RunResult = { ...died, chainsSeen: ['nailed-and-broken'] };
    const first = buildReport(r, { prev: { ...prev, nights: 0 } });
    expect(first.chains[0]!.fresh).toBe(false);
    expect(buildReport(r, { prev }).chains[0]!.fresh).toBe(true);
    const seen = buildReport(r, { prev: { ...prev, chainsSeen: ['nailed-and-broken'] } });
    expect(seen.chains[0]!.fresh).toBe(false);
  });
});

describe('a death under a headstone or in the earth', () => {
  function with_(attack: 'stone' | 'earth', by: 'brute' | 'shambler'): RunResult {
    const d = died.death!;
    return {
      ...died,
      death: {
        ...d,
        by,
        attack,
        text: deathText(by, attack),
        detail: {
          ...d.detail!,
          elite: false,
          sources: [
            { by, attack, elite: false, hits: 2, amount: 40 },
            { by: 'shambler', attack: 'touch', elite: false, hits: 9, amount: 30 },
          ],
        },
      },
    };
  }

  it('names the thrown headstone and the hands from the earth in plain words', () => {
    const stone = buildReport(with_('stone', 'brute'));
    expect(stone.cause).toBe("A Brute's thrown headstone killed you.");
    expect(stone.blows[0]!.what).toBe('2 Brute thrown headstones');
    const earth = buildReport(with_('earth', 'shambler'));
    expect(earth.cause).toBe('Hands from the earth killed you.');
    expect(earth.blows[0]!.what).toBe('2 hands from the earth');
    expect(earth.blows[1]!.what).toBe('9 Shambler touches');
  });
});

describe('a night given up', () => {
  const m = buildReport(left, { gaveUp: true });

  it('blames nothing, and still shows the build and the night', () => {
    expect(left.death).toBeUndefined();
    expect(m.gaveUp).toBe(true);
    expect(m.cause).toBe('You gave up the night.');
    expect(m.how).toBeNull();
    expect(m.blows).toEqual([]);
    expect(m.skills.length).toBeGreaterThan(0);
    expect(m.chart).not.toBeNull();
    expect(m.chart!.legend).not.toContain('death');
  });
});

describe('a result with no stats', () => {
  it('still reads: the plain parts only', () => {
    const { stats: _stats, ...plain } = died;
    const { detail: _detail, ...death } = died.death!;
    const bare: RunResult = { ...plain, death };
    const m = buildReport(bare);
    expect(m.hasStats).toBe(false);
    expect(m.how).toBeNull();
    expect(m.chart).toBeNull();
    expect(m.skills.map((k) => k.id)).toEqual(died.build.skills.map((k) => k.id));
    expect(m.tiles.map((t) => t.key)).toEqual(['time', 'level', 'kills', 'chains']);
  });
});

describe('skills the build does not hold', () => {
  it('calls the Arc’s row what the player saw when other skills dug the graves', () => {
    const r: RunResult = {
      ...died,
      build: {
        ...died.build,
        skills: [{ id: 'grasping-plot', rank: 5, oath: 'oath', endless: 0 }],
      },
      stats: {
        ...died.stats!,
        damage: 100,
        damageOther: 0,
        skills: [
          { id: 'grasping-plot', damage: 100, kills: 9, chainsStarted: 0, chainsFinished: 3 },
          { id: 'gravediggers-arc', damage: 0, kills: 0, chainsStarted: 3, chainsFinished: 0 },
        ],
      },
    };
    const arc = buildReport(r).skills.find((k) => k.id === 'gravediggers-arc')!;
    expect(arc.name).toBe('Fresh graves');
    expect(arc.detail).toBe('Dug by your other skills');
    // The Sexton's Ledger digs the Arc's graves without the Arc, and the row says so.
    const ledger = buildReport({
      ...r,
      build: { ...r.build, gear: { ...r.build.gear, relic: 'sextons-ledger' } },
    });
    expect(ledger.skills.find((k) => k.id === 'gravediggers-arc')!.detail).toBe(
      "Dug by your Sexton's Ledger",
    );
  });

  it('credits the Gravekeeper’s graves to him, on a line of his own, not to Fresh graves', () => {
    const r: RunResult = {
      ...died,
      build: {
        ...died.build,
        classId: 'ossuarist',
        skills: [{ id: 'grasping-plot', rank: 5, oath: null, endless: 0 }],
      },
      stats: {
        ...died.stats!,
        damage: 100,
        damageOther: 0,
        keeperChains: 41,
        skills: [
          { id: 'grasping-plot', damage: 100, kills: 9, chainsStarted: 0, chainsFinished: 41 },
        ],
      },
    };
    const m = buildReport(r);
    expect(m.keeperChains).toBe(41);
    expect(m.skills.map((k) => k.name)).not.toContain('Fresh graves');
    expect(buildReport(died).keeperChains).toBe(0);
  });
});

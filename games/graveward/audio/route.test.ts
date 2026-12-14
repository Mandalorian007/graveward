import { describe, expect, it } from 'vitest';
import { SKILLS } from '../content/skills';
import type { RunEvent, SkillId } from '../rules/types';
import { BANK } from './bank';
import { chainState, newCues, routeEvent, SKILL_SOUND } from './route';

const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

const ALL: RunEvent[] = [
  { type: 'cast', skill: 'coffin-nails', x: 1, z: 2, yaw: 0 },
  { type: 'hit', enemyId: 1, x: 0, z: 0, amount: 5, crit: false, skill: 'coffin-nails' },
  { type: 'kill', enemyId: 1, kind: 'shambler', x: 0, z: 0 },
  { type: 'state', state: 'pinned', enemyId: 1, x: 0, z: 0 },
  {
    type: 'chain',
    chainId: 'c',
    name: 'Nailed down',
    from: 'coffin-nails',
    to: 'hearse-wheel',
    x: 0,
    z: 0,
    first: true,
  },
  { type: 'hurt', amount: 10 },
  { type: 'shard', xp: 1 },
  { type: 'level', level: 2 },
  { type: 'elite-rise', enemyId: 9, kind: 'grave-knight', x: 0, z: 0 },
  { type: 'shrine', kind: 'font', x: 0, z: 0 },
  { type: 'grave-sealed', x: 0, z: 0 },
  { type: 'union', skill: 'passing-bell' },
  { type: 'vow', skill: 'passing-bell' },
  { type: 'boss', phase: 'rise' },
  { type: 'dawn' },
  { type: 'death' },
];

describe('event routing', () => {
  it('every event type makes a sound that exists', () => {
    const cues = newCues();
    const types = new Set<string>();
    for (const e of ALL) {
      const n = routeEvent(e, cues);
      expect(n, e.type).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) expect(BANK[cues[i]!.name], e.type).toBeDefined();
      types.add(e.type);
    }
    expect(types.size).toBe(16);
  });

  it('every skill has its own cast and a hit', () => {
    const casts = new Set<string>();
    for (const id of SKILL_IDS) {
      expect(SKILL_SOUND[id], id).toBeDefined();
      expect(BANK[SKILL_SOUND[id].cast]).toBeDefined();
      expect(BANK[SKILL_SOUND[id].hit]).toBeDefined();
      casts.add(SKILL_SOUND[id].cast);
    }
    // Funeral March is the coffin carrying the bell: it reuses the slam and adds the toll.
    expect(casts.size).toBe(SKILL_IDS.length - 1);
    const cues = newCues();
    expect(routeEvent({ type: 'cast', skill: 'funeral-march', x: 0, z: 0, yaw: 0 }, cues)).toBe(2);
    expect(cues[1]!.name).toBe('cast.bell');
  });

  it('a crit adds the crack', () => {
    const cues = newCues();
    const n = routeEvent(
      { type: 'hit', enemyId: 1, x: 0, z: 0, amount: 5, crit: true, skill: null },
      cues,
    );
    expect(n).toBe(2);
    expect(cues[0]!.name).toBe('hit.generic');
    expect(cues[1]!.name).toBe('hit.crit');
  });

  it('chain stingers follow the state between the two skills', () => {
    expect(chainState('coffin-nails', 'hearse-wheel')).toBe('pinned');
    expect(chainState('gravediggers-arc', 'vigil-candles')).toBe('grave');
    expect(chainState('vigil-candles', 'passing-bell')).toBe('candlelight');
    expect(chainState('last-words', 'murder-of-ravens')).toBe('named');
    const cues = newCues();
    const chain = (first: boolean): RunEvent => ({
      type: 'chain',
      chainId: 'x',
      name: 'x',
      from: 'vigil-candles',
      to: 'passing-bell',
      x: 0,
      z: 0,
      first,
    });
    routeEvent(chain(false), cues);
    expect(cues[0]!.name).toBe('chain.candle');
    routeEvent(chain(true), cues);
    expect(cues[0]!.name).toBe('chain.candle.first');
  });

  it('a streak of shards climbs in pitch, an octave at most', () => {
    const cues = newCues();
    routeEvent({ type: 'shard', xp: 1 }, cues, 0);
    const low = cues[0]!.rate;
    routeEvent({ type: 'shard', xp: 1 }, cues, 9);
    expect(cues[0]!.rate).toBeGreaterThan(low);
    routeEvent({ type: 'shard', xp: 1 }, cues, 999);
    expect(cues[0]!.rate).toBeCloseTo(2);
  });

  it('world events carry their position, hero events do not', () => {
    const cues = newCues();
    routeEvent({ type: 'kill', enemyId: 1, kind: 'brute', x: 3, z: -4 }, cues);
    expect(cues[0]).toMatchObject({ spatial: true, x: 3, z: -4, name: 'kill.brute' });
    routeEvent({ type: 'hurt', amount: 1 }, cues);
    expect(cues[0]!.spatial).toBe(false);
  });
});

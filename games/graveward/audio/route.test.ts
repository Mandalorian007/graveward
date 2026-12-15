import { describe, expect, it } from 'vitest';
import { SKILLS } from '../content/skills';
import { LUNGE } from '../rules/lunge';
import type { RunEvent, SkillId, Telegraph } from '../rules/types';
import { BANK } from './bank';
import {
  CHAIN_FIRST,
  CHAIN_FRESH,
  CHAIN_FRESH_AFTER,
  CHAIN_SMALL,
  ChainSizer,
  chainState,
  GEAR_SOUND,
  LANDING_SOUND,
  newCues,
  routeEvent,
  SHRINE_SOUND,
  SKILL_SOUND,
  STATE_SOUND,
  TELEGRAPH_SOUND,
  telegraphSound,
  WARD_SOUND,
} from './route';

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
    sx: 0,
    sz: 0,
    first: true,
  },
  { type: 'hurt', amount: 10, by: 'shambler', attack: 'touch', x: 0, z: 0 },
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
  { type: 'ward', by: 'warding-nail', x: 0, z: 0 },
  { type: 'gear', gear: 'headsmans-axe', x: 0, z: 0 },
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
    expect(types.size).toBe(18);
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
      sx: 0,
      sz: 0,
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
    routeEvent({ type: 'hurt', amount: 1, by: 'shambler', attack: 'touch', x: 5, z: 5 }, cues);
    // A blow is heard from its side, at full level however far it came from.
    expect(cues[0]).toMatchObject({ name: 'hurt', spatial: true, full: true, x: 5, z: 5 });
    routeEvent({ type: 'level', level: 2 }, cues);
    expect(cues[0]).toMatchObject({ spatial: false, full: false });
  });

  it('a chain sounds in three sizes', () => {
    const cues = newCues();
    const chain = (first: boolean): RunEvent => ({
      type: 'chain',
      chainId: 'c',
      name: 'Nailed down',
      from: 'coffin-nails',
      to: 'hearse-wheel',
      x: 0,
      z: 0,
      sx: 0,
      sz: 0,
      first,
    });
    const names = ([CHAIN_SMALL, CHAIN_FRESH, CHAIN_FIRST] as const).map((size) => {
      routeEvent(chain(false), cues, 0, size);
      return cues[0]!.name;
    });
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toMatch(/\.small$/);
    expect(names[2]).toMatch(/\.first$/);
    // Unsized (no sizer), the event's own flag decides.
    routeEvent(chain(true), cues);
    expect(cues[0]!.name).toBe(names[2]);
    routeEvent(chain(false), cues);
    expect(cues[0]!.name).toBe(names[1]);
  });

  it('sizes a chain like the screen does: first, fresh after a while, small on repeat', () => {
    const z = new ChainSizer();
    expect(z.size('a', true, 10)).toBe(CHAIN_FIRST);
    expect(z.size('a', false, 10.5)).toBe(CHAIN_SMALL);
    expect(z.size('a', false, 11)).toBe(CHAIN_SMALL);
    expect(z.size('b', false, 11)).toBe(CHAIN_FRESH);
    expect(z.size('a', false, 11 + CHAIN_FRESH_AFTER + 0.1)).toBe(CHAIN_FRESH);
    z.clear();
    expect(z.size('a', false, 12)).toBe(CHAIN_FRESH);
  });

  it('every windup has its warning, and a wraith lunge has its own', () => {
    const tel = (kind: Telegraph['kind'], len = 0, r = 3): Telegraph => ({
      id: 1,
      enemyId: 1,
      kind,
      x: 0,
      z: 0,
      yaw: 0,
      r,
      arc: 1,
      len,
      t: 0,
      grow: 0,
    });
    expect(telegraphSound(tel('charge', LUNGE.len, LUNGE.halfWidth))).toBe('warn.lunge');
    expect(telegraphSound(tel('charge', 14, 1.6))).toBe('warn.heavy');
    expect(telegraphSound(tel('cleave'))).toBe('warn.heavy');
    expect(telegraphSound(tel('slam'))).toBe('warn.heavy');
    expect(telegraphSound(tel('toll'))).toBe('warn.toll');
    expect(telegraphSound(tel('rise'))).toBeNull();
  });

  it('each hazard warns in its own voice, and the Grave Knight lunges in its own', () => {
    const tel = (kind: Telegraph['kind'], len = 0, r = 3): Telegraph => ({
      id: 1,
      enemyId: 1,
      kind,
      x: 0,
      z: 0,
      yaw: 0,
      r,
      arc: 1,
      len,
      t: 0,
      grow: 0,
    });
    const knight = telegraphSound(tel('charge', 8, 1.2), 'grave-knight');
    const wraith = telegraphSound(tel('charge', LUNGE.len, LUNGE.halfWidth), 'wraith');
    const boss = telegraphSound(tel('charge', 14, 1.6), 'bell-eater');
    const stone = telegraphSound(tel('stone'));
    const earth = telegraphSound(tel('earth'));
    expect(knight).toBe('warn.charge');
    expect(wraith).toBe('warn.lunge');
    expect(boss).toBe('warn.heavy');
    expect(stone).toBe('warn.stone');
    expect(earth).toBe('warn.earth');
    // Five different warnings, and the knight's cleave is still its heavy blow.
    expect(new Set([knight, wraith, boss, stone, earth]).size).toBe(5);
    expect(telegraphSound(tel('cleave'), 'grave-knight')).toBe('warn.heavy');
    // Each warning, and each landing, is a sound in the bank, and the two hazards land apart.
    for (const n of Object.values(TELEGRAPH_SOUND)) if (n) expect(BANK[n], n).toBeDefined();
    expect(LANDING_SOUND.stone).toBe('hazard.stone');
    expect(LANDING_SOUND.earth).toBe('hazard.earth');
    for (const k of ['cleave', 'slam', 'charge', 'toll', 'rise'] as const) {
      expect(LANDING_SOUND[k], k).toBeNull();
    }
  });

  it('each piece of gear that turns a blow has its own sound, heard from the striker', () => {
    const names = Object.values(WARD_SOUND);
    expect(new Set(names).size).toBe(names.length);
    const cues = newCues();
    for (const by of Object.keys(WARD_SOUND) as (keyof typeof WARD_SOUND)[]) {
      expect(routeEvent({ type: 'ward', by, x: -6, z: 0 }, cues)).toBe(1);
      const c = cues[0]!;
      expect(c.name).toBe(WARD_SOUND[by]);
      expect(BANK[c.name]).toBeDefined();
      expect(c.spatial && c.full).toBe(true);
      expect(c.x).toBe(-6);
    }
  });

  it('the Headsman’s Axe falls where it struck; Mourning Plate is heard at your feet', () => {
    const names = Object.values(GEAR_SOUND);
    expect(new Set(names).size).toBe(names.length);
    const cues = newCues();
    expect(routeEvent({ type: 'gear', gear: 'headsmans-axe', x: 8, z: 0 }, cues)).toBe(1);
    expect(cues[0]!.name).toBe('gear.axe');
    expect(cues[0]!.spatial && !cues[0]!.full).toBe(true);
    expect(cues[0]!.x).toBe(8);
    expect(routeEvent({ type: 'gear', gear: 'mourning-plate', x: 1, z: 2 }, cues)).toBe(1);
    expect(cues[0]!.name).toBe('gear.plate');
    expect(cues[0]!.spatial && cues[0]!.full).toBe(true);
  });

  it('the three new skills each cast and hit in a sound of their own', () => {
    const mine = ['fence-line', 'censer', 'restless-hound'] as const;
    const used = new Set<string>();
    for (const s of SKILL_IDS) {
      if ((mine as readonly string[]).includes(s)) continue;
      used.add(SKILL_SOUND[s].cast);
      used.add(SKILL_SOUND[s].hit);
    }
    for (const s of mine) {
      expect(used.has(SKILL_SOUND[s].cast), s).toBe(false);
      expect(used.has(SKILL_SOUND[s].hit), s).toBe(false);
      used.add(SKILL_SOUND[s].cast);
      used.add(SKILL_SOUND[s].hit);
    }
  });

  it('the boss raging has its own sound', () => {
    const cues = newCues();
    routeEvent({ type: 'boss', phase: 'rage' } as RunEvent, cues);
    expect(cues[0]!.name).toBe('boss.rage');
  });

  it('a chain stinger is always a state the first skill leaves and the second uses', () => {
    let pairs = 0;
    for (const from of SKILL_IDS) {
      for (const to of SKILL_IDS) {
        const shared = SKILLS[from].leaves.filter((s) => SKILLS[to].uses.includes(s));
        if (shared.length === 0) continue;
        pairs++;
        expect(shared, `${from} to ${to}`).toContain(chainState(from, to));
      }
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it('a state tick and a chain through that state share the state, and no two states share', () => {
    const cues = newCues();
    const ticks = new Set<string>();
    for (const state of ['grave', 'pinned', 'candlelight', 'named'] as const) {
      routeEvent({ type: 'state', state, enemyId: null, x: 0, z: 0 }, cues);
      expect(cues[0]!.name).toBe(STATE_SOUND[state]);
      ticks.add(cues[0]!.name);
    }
    expect(ticks.size).toBe(4);
    // Nothing but a `state` or `chain` event may play a state's sounds.
    for (const e of ALL) {
      if (e.type === 'state' || e.type === 'chain') continue;
      const n = routeEvent(e, cues);
      for (let i = 0; i < n; i++) expect(cues[i]!.name, e.type).not.toMatch(/^(state|chain)\./);
    }
  });

  it('every shrine kind has its own sound', () => {
    const cues = newCues();
    const seen = new Set<string>();
    for (const kind of Object.keys(SHRINE_SOUND) as (keyof typeof SHRINE_SOUND)[]) {
      routeEvent({ type: 'shrine', kind, x: 0, z: 0 }, cues);
      expect(BANK[cues[0]!.name]).toBeDefined();
      seen.add(cues[0]!.name);
    }
    expect(seen.size).toBe(3);
  });

  it('the boss rising and falling are different sounds', () => {
    const cues = newCues();
    routeEvent({ type: 'boss', phase: 'rise' }, cues);
    expect(cues[0]!.name).toBe('boss.rise');
    routeEvent({ type: 'boss', phase: 'dead' }, cues);
    expect(cues[0]!.name).toBe('boss.dead');
  });
});

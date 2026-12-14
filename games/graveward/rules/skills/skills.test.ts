import { describe, expect, it } from 'vitest';
import { CHAIN_IDS, CHAINS, type ChainId } from '../../content/skills';
import { createRun } from '../run';
import type { OwnedSkill, Run, RunEvent, RunInput, SkillId, StateId } from '../types';

const NINE: SkillId[] = [
  'gravediggers-arc',
  'coffin-nails',
  'hearse-wheel',
  'vigil-candles',
  'passing-bell',
  'last-words',
  'pallbearers',
  'grasping-plot',
  'murder-of-ravens',
  'fence-line',
  'censer',
  'restless-hound',
];

function own(id: SkillId, rank = 1, oath: OwnedSkill['oath'] = null): OwnedSkill {
  return { id, rank, oath, endless: 0 };
}

interface Tally {
  run: Run;
  events: RunEvent[];
  damage: Map<string, number>;
}

/**
 * A practice night (a steady crowd, no rite, no deaths) with only these skills. The hero walks
 * a slow circle so the crowd keeps arriving from every side.
 */
function practice(skills: OwnedSkill[], seconds: number, seed = 'skills'): Tally {
  const run = createRun({ seed, classId: 'warden', practice: { skills } });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const buf: RunEvent[] = [];
  const events: RunEvent[] = [];
  const damage = new Map<string, number>();
  const steps = Math.round(seconds * 60);
  for (let s = 0; s < steps; s++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') break;
      break;
    }
    const a = s / 600;
    input.moveX = Math.cos(a) * 0.35;
    input.moveZ = Math.sin(a) * 0.35;
    run.step(input, 1 / 60);
    run.drainEvents(buf);
    for (const e of buf) {
      // Events are pooled: they are good until the next drain, so keep a copy.
      events.push({ ...e });
      if (e.type === 'hit' && e.skill) damage.set(e.skill, (damage.get(e.skill) ?? 0) + e.amount);
    }
  }
  return { run, events, damage };
}

function states(t: Tally): Set<StateId> {
  const out = new Set<StateId>();
  for (const e of t.events) if (e.type === 'state') out.add(e.state);
  return out;
}

function chains(t: Tally, id: ChainId): Extract<RunEvent, { type: 'chain' }>[] {
  return t.events.filter(
    (e): e is Extract<RunEvent, { type: 'chain' }> => e.type === 'chain' && e.chainId === id,
  );
}

describe('the dealt skills', () => {
  for (const id of NINE) {
    it(`${id} casts itself and hurts the dead`, () => {
      const t = practice([own(id)], 20);
      expect(t.events.some((e) => e.type === 'cast' && e.skill === id)).toBe(true);
      expect(t.damage.get(id) ?? 0).toBeGreaterThan(0);
      for (const v of t.damage.values()) expect(Number.isFinite(v)).toBe(true);
    });

    it(`${id} grows stronger with rank`, () => {
      const low = practice([own(id, 1)], 25).damage.get(id) ?? 0;
      const high = practice([own(id, 5)], 25).damage.get(id) ?? 0;
      expect(high).toBeGreaterThan(low);
    });

    for (const oath of ['oath', 'awakened'] as const) {
      it(`${id} keeps working at rank 6 (${oath})`, () => {
        const t = practice([own(id, 6, oath)], 20);
        expect(t.damage.get(id) ?? 0).toBeGreaterThan(0);
        const hero = t.run.view.hero;
        expect(Number.isFinite(hero.x) && Number.isFinite(hero.z)).toBe(true);
      });
    }
  }

  it('every skill shows itself: actors with a part name, or ground', () => {
    for (const id of NINE) {
      const run = createRun({
        seed: 'parts',
        classId: 'warden',
        practice: { skills: [own(id, 3)] },
      });
      let drawn = false;
      for (let s = 0; s < 600 && !drawn; s++) {
        run.step({ moveX: 0, moveZ: 0 }, 1 / 60);
        const v = run.view;
        drawn = v.ground.some((g) => g.kind !== 'grave') || v.actors.some((a) => a.part !== '');
      }
      expect(drawn, id).toBe(true);
    }
  });
});

describe('the four states', () => {
  it('the Gravedigger leaves fresh graves', () => {
    expect(states(practice([own('gravediggers-arc', 3)], 20)).has('grave')).toBe(true);
  });
  it('Coffin Nails pin the dead', () => {
    expect(states(practice([own('coffin-nails', 3)], 15)).has('pinned')).toBe(true);
  });
  it('Vigil Candles cast candlelight', () => {
    expect(states(practice([own('vigil-candles', 3)], 15)).has('candlelight')).toBe(true);
  });
  it('Fence Line pins the dead', () => {
    expect(states(practice([own('fence-line', 3)], 15)).has('pinned')).toBe(true);
  });
  it('Last Words name the dead', () => {
    expect(states(practice([own('last-words', 3)], 15)).has('named')).toBe(true);
  });
});

/** Each chain: the skill that leaves the state, the skill that cashes it in. */
const PAIRS: Record<ChainId, [SkillId, SkillId]> = {
  'nailed-and-broken': ['coffin-nails', 'hearse-wheel'],
  'crushed-in-place': ['coffin-nails', 'pallbearers'],
  'pecked-where-they-stand': ['coffin-nails', 'murder-of-ravens'],
  'a-light-for-the-dead': ['gravediggers-arc', 'vigil-candles'],
  'the-graves-hold': ['gravediggers-arc', 'grasping-plot'],
  'toll-for-the-flame': ['vigil-candles', 'passing-bell'],
  'the-bell-knows-the-name': ['last-words', 'passing-bell'],
  'carried-by-candlelight': ['vigil-candles', 'pallbearers'],
  'carrion-call': ['last-words', 'murder-of-ravens'],
  'smoke-and-flame': ['vigil-candles', 'censer'],
  'up-from-the-grave': ['gravediggers-arc', 'restless-hound'],
  'run-to-ground': ['last-words', 'restless-hound'],
};

describe('the chains', () => {
  it('every chain has a name', () => {
    for (const id of CHAIN_IDS)
      expect(CHAINS.find((c) => c.id === id)!.name.length).toBeGreaterThan(0);
  });

  for (const id of CHAIN_IDS) {
    const [from, to] = PAIRS[id];
    it(`${id}: ${from} then ${to}, named the first time only`, () => {
      const t = practice([own(from, 4), own(to, 4)], 60);
      const fired = chains(t, id);
      expect(fired.length).toBeGreaterThan(0);
      expect(fired[0]!.first).toBe(true);
      expect(fired[0]!.name).toBe(CHAINS.find((c) => c.id === id)!.name);
      expect(fired[0]!.from).toBe(from);
      expect(fired[0]!.to).toBe(to);
      expect(fired.filter((e) => e.first).length).toBe(1);
    });

    it(`${id} never fires without ${from}`, () => {
      const t = practice([own(to, 4)], 30);
      expect(chains(t, id).length).toBe(0);
    });
  }
});

describe('union and vow', () => {
  it('Funeral March carries two coffins and tolls', () => {
    const t = practice([own('funeral-march', 1)], 20);
    expect(t.damage.get('funeral-march') ?? 0).toBeGreaterThan(0);
    const coffins = t.run.view.actors.filter((a) => a.part === 'coffin').length;
    expect(coffins).toBe(2);
  });

  it('the Ossuary Choir announces itself and echoes Candle casts', () => {
    const t = practice([own('passing-bell', 3), own('ossuary-choir', 1)], 20);
    expect(t.events.some((e) => e.type === 'vow' && e.skill === 'ossuary-choir')).toBe(true);
    const choristers = t.run.view.actors.filter((a) => a.part === 'chorister').length;
    expect(choristers).toBe(2);
    const echoes = t.events.filter((e) => e.type === 'cast' && e.skill === 'ossuary-choir');
    expect(echoes.length).toBeGreaterThan(0);
    const bell = t.damage.get('passing-bell') ?? 0;
    const solo = practice([own('passing-bell', 3)], 20).damage.get('passing-bell') ?? 0;
    expect(bell + (t.damage.get('ossuary-choir') ?? 0)).toBeGreaterThan(solo);
  });
});

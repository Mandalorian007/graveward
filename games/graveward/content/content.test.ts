import { describe, expect, it } from 'vitest';
import type { BuildState, Card, SkillId, StateId } from '../rules/types';
import { cardText, ENDLESS_DAMAGE_PER_RANK, skillChainLine } from './cards';
import { GEAR, GEAR_IDS, SLOT_NAME } from './gear';
import { DEALT_KEEPSAKES, KEEPSAKES } from './keepsakes';
import { DEALT_RITES, RITES } from './rites';
import { chainLinks, DEALT_SKILLS, maxRank, SKILLS, SPECIAL_SKILLS, STATE_NAME } from './skills';

/** The pitch's "First build: locked scope" table, verbatim (D-001). */
const PITCH_TABLE: Record<string, { leaves: StateId[]; uses: StateId[] }> = {
  'gravediggers-arc': { leaves: ['grave'], uses: [] },
  'coffin-nails': { leaves: ['pinned'], uses: [] },
  'hearse-wheel': { leaves: [], uses: ['pinned'] },
  'vigil-candles': { leaves: ['candlelight'], uses: ['grave'] },
  'passing-bell': { leaves: [], uses: ['candlelight', 'named'] },
  'last-words': { leaves: ['named'], uses: [] },
  pallbearers: { leaves: [], uses: ['candlelight', 'pinned'] },
  'grasping-plot': { leaves: ['pinned'], uses: ['grave'] },
  'murder-of-ravens': { leaves: [], uses: ['named', 'pinned'] },
};

const ALL_SKILLS = Object.keys(SKILLS) as SkillId[];

function emptyBuild(skills: SkillId[] = []): BuildState {
  return {
    classId: 'warden',
    skills: skills.map((id) => ({ id, rank: 1, oath: null, endless: 0 })),
    keepsakes: [],
    gear: {},
    rites: [],
    rerolls: 2,
    banishes: 1,
    banished: [],
  };
}

/** No vague copy: every rank line and Oath names something concrete. */
const VAGUE = /\b(better|improved?|stronger|enhanced?|more powerful|upgraded?)\b/i;

describe('skills content', () => {
  it('ids match their keys and are unique', () => {
    for (const [key, s] of Object.entries(SKILLS)) expect(s.id).toBe(key);
    expect(new Set(DEALT_SKILLS).size).toBe(9);
    for (const id of DEALT_SKILLS) expect(SKILLS[id].special).toBeNull();
    for (const id of SPECIAL_SKILLS) expect(SKILLS[id].special).not.toBeNull();
    expect(DEALT_SKILLS.length + SPECIAL_SKILLS.length).toBe(ALL_SKILLS.length);
  });

  it('leaves and uses equal the pitch table', () => {
    for (const id of DEALT_SKILLS) {
      expect({ leaves: SKILLS[id].leaves, uses: SKILLS[id].uses }).toEqual(PITCH_TABLE[id]);
    }
  });

  it('every dealt skill has four rank lines and an Oath; Awakened only on Arc, Candles, Bearers', () => {
    for (const id of DEALT_SKILLS) {
      const s = SKILLS[id];
      expect(s.ranks).toHaveLength(4);
      expect(s.oath?.name.length).toBeGreaterThan(0);
      expect(s.oath?.text).toMatch(/\.$/);
      for (const line of [...s.ranks, s.oath!.text]) expect(line).not.toMatch(VAGUE);
      expect(maxRank(id)).toBe(6);
    }
    expect(ALL_SKILLS.filter((id) => SKILLS[id].awakened)).toEqual([
      'gravediggers-arc',
      'vigil-candles',
      'pallbearers',
    ]);
    expect(SKILLS['ossuary-choir'].ranks).toHaveLength(4);
    expect(maxRank('ossuary-choir')).toBe(5);
    expect(maxRank('funeral-march')).toBe(6);
  });

  it('has a use line for exactly the states each skill uses', () => {
    for (const id of ALL_SKILLS) {
      const s = SKILLS[id];
      expect(Object.keys(s.useText).sort()).toEqual([...s.uses].sort());
      for (const line of Object.values(s.useText)) expect(line).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('Oath names are unique and differ from skill names', () => {
    const names = ALL_SKILLS.flatMap((id) =>
      [SKILLS[id].oath?.name, SKILLS[id].awakened?.name].filter(Boolean),
    );
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(ALL_SKILLS.map((id) => SKILLS[id].name)).not.toContain(n);
  });

  it('chainLinks reads the table in both directions', () => {
    expect(chainLinks('coffin-nails', 'hearse-wheel')).toEqual([
      { from: 'coffin-nails', to: 'hearse-wheel', state: 'pinned' },
    ]);
    expect(chainLinks('hearse-wheel', 'coffin-nails')).toEqual([
      { from: 'coffin-nails', to: 'hearse-wheel', state: 'pinned' },
    ]);
    expect(chainLinks('coffin-nails', 'grasping-plot')).toEqual([]);
    expect(chainLinks('gravediggers-arc', 'gravediggers-arc')).toEqual([]);
    // Every dealt skill chains with at least one other.
    for (const a of DEALT_SKILLS) {
      expect(DEALT_SKILLS.some((b) => chainLinks(a, b).length > 0)).toBe(true);
    }
  });
});

describe('keepsakes, gear and rites content', () => {
  it('four keepsakes with three rank lines and three effects each', () => {
    expect(DEALT_KEEPSAKES).toEqual(Object.keys(KEEPSAKES));
    for (const k of Object.values(KEEPSAKES)) {
      expect(k.ranks).toHaveLength(3);
      expect(k.effects).toHaveLength(3);
      expect(k.traits.length).toBeGreaterThan(0);
    }
  });

  it('ten gear items with names, plain text and a slot name', () => {
    expect(GEAR_IDS).toHaveLength(10);
    const names = GEAR_IDS.map((id) => GEAR[id].name);
    expect(new Set(names).size).toBe(10);
    for (const id of GEAR_IDS) {
      expect(GEAR[id].text).toMatch(/\.$/);
      expect(SLOT_NAME[GEAR[id].slot]).toBeTruthy();
      for (const r of GEAR[id].requires) expect(GEAR[id].touches).toContain(r);
    }
  });

  it('three rites, each with a rule, detail and flag', () => {
    expect(DEALT_RITES).toEqual(['salt', 'open-gate', 'mourning']);
    for (const id of DEALT_RITES) {
      expect(RITES[id].id).toBe(id);
      expect(RITES[id].flag).toBe(`rite:${id}`);
      expect(RITES[id].rule).toMatch(/\.$/);
      expect(RITES[id].detail).toMatch(/\.$/);
    }
  });
});

describe('cardText', () => {
  it('a new skill card: name, school, pitch line, states, gold line from the owner', () => {
    const b = emptyBuild(['coffin-nails']);
    const card: Card = {
      id: 'skill:hearse-wheel',
      kind: 'skill',
      skill: 'hearse-wheel',
      chainsWith: ['coffin-nails'],
    };
    expect(cardText(card, b)).toEqual({
      title: 'Hearse Wheel',
      kicker: 'New skill · Iron',
      body: 'A burning wheel rolls out through the horde and comes back.',
      leaves: [],
      uses: ['pinned'],
      chainLine:
        'With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.',
    });
  });

  it('the gold line reads from the owner when the card is the one that leaves', () => {
    expect(skillChainLine('coffin-nails', ['hearse-wheel'])).toBe(
      'With your Hearse Wheel: The wheel hits the Pinned three times as hard and breaks the pin.',
    );
    expect(skillChainLine('pallbearers', ['coffin-nails', 'vigil-candles'])).toBe(
      'Works with your Coffin Nails and Vigil Candles.',
    );
    expect(skillChainLine('last-words', ['coffin-nails'])).toBeNull();
  });

  it('rank, Oath, Awakened, keepsake and endless cards', () => {
    const b = emptyBuild(['vigil-candles', 'gravediggers-arc']);
    b.keepsakes.push({ id: 'whetstone', rank: 1 });
    const t = (card: Omit<Card, 'chainsWith'>) => cardText({ ...card, chainsWith: [] }, b);
    expect(
      t({ id: 'rank:vigil-candles:4', kind: 'rank', skill: 'vigil-candles', rank: 4 }),
    ).toMatchObject({ title: 'Vigil Candles', kicker: 'Rank 4', body: 'Two candles at a time' });
    expect(
      t({ id: 'oath:vigil-candles:oath', kind: 'oath', skill: 'vigil-candles', rank: 6 }),
    ).toMatchObject({ title: 'Wake', kicker: 'Oath · Vigil Candles' });
    expect(
      t({ id: 'oath:vigil-candles:awakened', kind: 'oath', skill: 'vigil-candles', rank: 6 }),
    ).toMatchObject({ title: 'Thousand Lights', kicker: 'Awakened Oath · Vigil Candles (Tallow)' });
    expect(t({ id: 'keep:tallow', kind: 'keepsake', keepsake: 'tallow' })).toMatchObject({
      title: 'Tallow',
      kicker: 'New keepsake',
      chainLine: 'Lifts your Vigil Candles. Unlocks Thousand Lights for your Vigil Candles.',
    });
    expect(
      t({ id: 'keep-rank:whetstone:2', kind: 'keepsake-rank', keepsake: 'whetstone', rank: 2 }),
    ).toMatchObject({
      kicker: 'Keepsake · Rank 2',
      body: 'Swings deal 50% more damage. Carvings deal 30% more.',
      chainLine: "Lifts your Gravedigger's Arc. Unlocks Six Feet Under for your Gravedigger's Arc.",
    });
    expect(
      t({ id: 'endless:gravediggers-arc', kind: 'endless', skill: 'gravediggers-arc' }),
    ).toMatchObject({ kicker: 'Endless rank 1', body: '10% more damage.', chainLine: null });
    expect(ENDLESS_DAMAGE_PER_RANK).toBe(0.1);
  });

  it('every possible card has copy', () => {
    const b = emptyBuild();
    const cards: Card[] = [];
    for (const id of ALL_SKILLS) {
      cards.push({ id: `skill:${id}`, kind: 'skill', skill: id, chainsWith: [] });
      cards.push({ id: `endless:${id}`, kind: 'endless', skill: id, chainsWith: [] });
      SKILLS[id].ranks.forEach((_, i) => {
        cards.push({
          id: `rank:${id}:${i + 2}`,
          kind: 'rank',
          skill: id,
          rank: i + 2,
          chainsWith: [],
        });
      });
      if (SKILLS[id].oath)
        cards.push({ id: `oath:${id}:oath`, kind: 'oath', skill: id, chainsWith: [] });
      if (SKILLS[id].awakened) {
        cards.push({ id: `oath:${id}:awakened`, kind: 'oath', skill: id, chainsWith: [] });
      }
    }
    for (const id of DEALT_KEEPSAKES) {
      cards.push({ id: `keep:${id}`, kind: 'keepsake', keepsake: id, chainsWith: [] });
      for (const r of [2, 3]) {
        cards.push({
          id: `keep-rank:${id}:${r}`,
          kind: 'keepsake-rank',
          keepsake: id,
          rank: r,
          chainsWith: [],
        });
      }
    }
    for (const c of cards) {
      const t = cardText(c, b);
      expect(t.title, c.id).toBeTruthy();
      expect(t.kicker, c.id).toBeTruthy();
      expect(t.body, c.id).toBeTruthy();
    }
    expect(Object.keys(STATE_NAME)).toHaveLength(4);
  });
});

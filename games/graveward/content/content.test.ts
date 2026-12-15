import { describe, expect, it } from 'vitest';
import type { BuildState, Card, SkillId, StateId } from '../rules/types';
import { cardText, ENDLESS_DAMAGE_PER_RANK, skillChainLine, unionText } from './cards';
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
  // Wave 4: the three the pitch held for later.
  'fence-line': { leaves: ['pinned'], uses: [] },
  censer: { leaves: [], uses: ['candlelight'] },
  'restless-hound': { leaves: [], uses: ['grave', 'named'] },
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
/** Words a first-time player has not been taught, or that hide a number. */
const JARGON = /\b(half again|paces|echo(es)?|lifts?|buffs?|procs?|stacks?|aoe|cooldowns?)\b/i;

describe('skills content', () => {
  it('ids match their keys and are unique', () => {
    for (const [key, s] of Object.entries(SKILLS)) expect(s.id).toBe(key);
    expect(new Set(DEALT_SKILLS).size).toBe(12);
    for (const id of DEALT_SKILLS) expect(SKILLS[id].special).toBeNull();
    for (const id of SPECIAL_SKILLS) expect(SKILLS[id].special).not.toBeNull();
    expect(DEALT_SKILLS.length + SPECIAL_SKILLS.length).toBe(ALL_SKILLS.length);
  });

  it('leaves and uses equal the pitch table', () => {
    for (const id of DEALT_SKILLS) {
      expect({ leaves: SKILLS[id].leaves, uses: SKILLS[id].uses }).toEqual(PITCH_TABLE[id]);
    }
  });

  it('every dealt skill has four rank lines, an Oath and an Awakened Oath', () => {
    for (const id of DEALT_SKILLS) {
      const s = SKILLS[id];
      expect(s.ranks).toHaveLength(4);
      expect(s.oath?.name.length).toBeGreaterThan(0);
      expect(s.oath?.text).toMatch(/\.$/);
      for (const line of [...s.ranks, s.oath!.text]) expect(line).not.toMatch(VAGUE);
      for (const line of [s.blurb, ...s.ranks, s.oath!.text, ...Object.values(s.useText)]) {
        expect(line, id).not.toMatch(JARGON);
      }
      expect(maxRank(id)).toBe(6);
    }
    expect(ALL_SKILLS.filter((id) => SKILLS[id].awakened)).toEqual(DEALT_SKILLS);
    for (const id of DEALT_SKILLS) {
      const a = SKILLS[id].awakened!;
      expect(a.text, id).toMatch(/\.$/);
      expect(a.text, id).not.toMatch(VAGUE);
      expect(a.text, id).not.toMatch(JARGON);
    }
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

  it('twenty gear items with names, plain text and a slot name', () => {
    expect(GEAR_IDS).toHaveLength(20);
    const names = GEAR_IDS.map((id) => GEAR[id].name);
    expect(new Set(names).size).toBe(20);
    for (const id of GEAR_IDS) {
      expect(GEAR[id].text).toMatch(/\.$/);
      expect(SLOT_NAME[GEAR[id].slot]).toBeTruthy();
      // Card copy stays short: two plain sentences at most.
      expect(GEAR[id].text.length).toBeLessThanOrEqual(160);
      for (const r of GEAR[id].requires) expect(GEAR[id].touches).toContain(r);
      // A stand-in piece is real gear from another slot (you could never wear both otherwise).
      for (const g of GEAR[id].orGear ?? []) {
        expect(GEAR[g].slot).not.toBe(GEAR[id].slot);
        expect(GEAR[id].requires.length).toBeGreaterThan(0);
      }
    }
  });

  it('five rites, each with a rule, detail and flag', () => {
    expect(DEALT_RITES).toEqual(['salt', 'open-gate', 'mourning', 'quiet-hour', 'bound-dead']);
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
        'With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin. Both at rank 6 merge into Breaking Wheel.',
    });
  });

  it('the gold line reads from the owner when the card is the one that leaves', () => {
    expect(skillChainLine('coffin-nails', ['hearse-wheel'])).toBe(
      'With your Hearse Wheel: The wheel hits the Pinned three times as hard and breaks the pin. Both at rank 6 merge into Breaking Wheel.',
    );
    // A union part with no chain to its partner still lights gold, with the merge.
    expect(skillChainLine('last-words', ['murder-of-ravens'])).toMatch(/Carrion Verdict/);
    expect(skillChainLine('pallbearers', ['coffin-nails', 'vigil-candles'])).toBe(
      'Works with your Coffin Nails and Vigil Candles.',
    );
    expect(skillChainLine('last-words', ['coffin-nails'])).toBeNull();
  });

  it('the gold line keeps the full sentence when every match does the same thing', () => {
    expect(skillChainLine('pallbearers', ['coffin-nails', 'grasping-plot'])).toBe(
      'With your Coffin Nails and Grasping Plot: The coffin crushes the Pinned for three times the damage.',
    );
    // A Candle skill card also says the Choir repeats it, next to its other match.
    expect(skillChainLine('vigil-candles', ['gravediggers-arc', 'ossuary-choir'])).toBe(
      "With your Gravedigger's Arc: A candle lights itself on every fresh grave you pass. Your Ossuary Choir repeats it.",
    );
    expect(skillChainLine('last-words', ['ossuary-choir'])).toBe('Your Ossuary Choir repeats it.');
  });

  it('the vow card says it takes no skill slot, and when it has nothing to repeat', () => {
    const vow: Card = {
      id: 'skill:ossuary-choir',
      kind: 'skill',
      skill: 'ossuary-choir',
      chainsWith: [],
    };
    expect(cardText(vow, emptyBuild(['pallbearers', 'grasping-plot']))).toEqual({
      title: 'Ossuary Choir',
      kicker: 'Vow earned · Takes no skill slot',
      body: 'Two skeletal choristers stand behind you. Each repeats your Candle skills a beat later, at half strength. You own no Candle skills yet. Earned by two Bone skills at rank 6. You can hold one vow.',
      leaves: [],
      uses: [],
      chainLine: null,
    });
    const withBell = cardText(vow, emptyBuild(['pallbearers', 'passing-bell', 'last-words']));
    expect(withBell.body).toBe(
      'Two skeletal choristers stand behind you. Each repeats your Candle skills a beat later, at half strength. Earned by two Bone skills at rank 6. You can hold one vow.',
    );
    expect(withBell.chainLine).toBe('Repeats your Passing Bell and Last Words.');
  });

  it('the union says plainly that both Oaths are given up, by name', () => {
    const b = emptyBuild(['passing-bell', 'coffin-nails', 'pallbearers']);
    b.skills[0] = { id: 'passing-bell', rank: 6, oath: 'oath', endless: 0 };
    b.skills[2] = { id: 'pallbearers', rank: 6, oath: 'awakened', endless: 0 };
    const t = unionText('funeral-march', b);
    expect(t).toEqual({
      title: 'Funeral March',
      kicker: 'Union · Passing Bell + Pallbearers',
      body: 'The coffin carries the bell. Every slam tolls. It replaces your Passing Bell and Pallbearers and frees a skill slot. You give up both of their Oaths: Death Knell and Procession. It is a Bone skill: the Ossuary Choir does not repeat its toll.',
      leaves: [],
      uses: ['candlelight', 'pinned', 'named'],
      chainLine:
        'With your Coffin Nails: The coffin crushes the Pinned for three times the damage.',
    });
    // Without the parts in the build the cost is still stated.
    expect(unionText('funeral-march', emptyBuild()).body).toContain(
      'You give up both of their Oaths.',
    );
    expect(
      cardText(
        { id: 'skill:funeral-march', kind: 'skill', skill: 'funeral-march', chainsWith: [] },
        b,
      ),
    ).toEqual(t);
  });

  it('the pitch Oaths and rank lines are verbatim', () => {
    const arc = SKILLS['gravediggers-arc'];
    expect(arc.ranks).toEqual([
      '40% more damage',
      'Sweeps a full half-circle',
      '40% more damage, and graves last longer',
      'A second swing behind you',
    ]);
    expect(arc.oath).toEqual({
      name: 'Sexton',
      text: 'Fresh graves pull nearby dead toward them.',
    });
    expect(arc.awakened).toMatchObject({
      name: 'Six Feet Under',
      text: 'The swing opens a trench that swallows weakened enemies.',
    });
    const candles = SKILLS['vigil-candles'];
    expect(candles.ranks).toEqual([
      'Candles burn longer',
      '50% more scorch damage',
      'Two candles at a time',
      'A wider pool of light',
    ]);
    expect(candles.oath).toEqual({ name: 'Wake', text: 'Standing in candlelight heals you.' });
    expect(candles.awakened).toMatchObject({
      name: 'Thousand Lights',
      text: 'Flame arcs between candles, building walls of fire.',
    });
    const bearers = SKILLS.pallbearers;
    expect(bearers.ranks).toEqual([
      'The coffin slams more often',
      '50% more slam damage',
      'A second coffin',
      'A wider slam',
    ]);
    expect(bearers.oath).toEqual({
      name: 'Honor Guard',
      text: 'The bearers block enemies and their shots.',
    });
    expect(bearers.awakened).toMatchObject({
      name: 'Procession',
      text: 'The coffins march through the horde to the nearest elite.',
    });
  });

  it('rank, Oath, Awakened, keepsake and endless cards', () => {
    const b = emptyBuild(['vigil-candles', 'gravediggers-arc']);
    b.keepsakes.push({ id: 'whetstone', rank: 1 });
    const t = (card: Omit<Card, 'chainsWith'>) => cardText({ ...card, chainsWith: [] }, b);
    expect(
      t({ id: 'rank:vigil-candles:4', kind: 'rank', skill: 'vigil-candles', rank: 4 }),
    ).toMatchObject({ title: 'Vigil Candles', kicker: 'Rank 4', body: 'Two candles at a time.' });
    expect(
      t({ id: 'oath:vigil-candles:oath', kind: 'oath', skill: 'vigil-candles', rank: 6 }),
    ).toMatchObject({ title: 'Wake', kicker: 'Oath · Vigil Candles rank 6' });
    expect(
      t({ id: 'oath:vigil-candles:awakened', kind: 'oath', skill: 'vigil-candles', rank: 6 }),
    ).toMatchObject({
      title: 'Thousand Lights',
      kicker: 'Awakened Oath · Vigil Candles rank 6 · needs Tallow',
      body: 'Flame arcs between candles, building walls of fire.',
    });
    expect(t({ id: 'keep:tallow', kind: 'keepsake', keepsake: 'tallow' })).toMatchObject({
      title: 'Tallow',
      kicker: 'New keepsake',
      chainLine:
        "Boosts your Vigil Candles and Gravedigger's Arc. Unlocks an Awakened Oath for your Vigil Candles: Thousand Lights.",
    });
    expect(
      t({ id: 'keep-rank:whetstone:2', kind: 'keepsake-rank', keepsake: 'whetstone', rank: 2 }),
    ).toMatchObject({
      kicker: 'Keepsake · Rank 2',
      body: 'Swings deal 50% more damage. Skills that mark an enemy deal 30% more.',
      // Already carried: the Oath it unlocked is not news on a rank card.
      chainLine: "Boosts your Gravedigger's Arc.",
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
      expect(t.body, c.id).toMatch(/^[A-Z0-9].*\.$/);
    }
    expect(Object.keys(STATE_NAME)).toHaveLength(4);
  });
});

import { describe, expect, it } from 'vitest';
import { SKILLS } from '../content/skills';
import type { Card, RunHud, SkillId } from '../rules/types';
import {
  buildOf,
  canBanish,
  cardCopy,
  chainHalvesLine,
  clock,
  gearCopy,
  joinNames,
  keepsakeText,
  riteCopy,
  STATE_HELP,
  STATE_ORDER,
  skillMaxRank,
  stateLinks,
  unionCopy,
} from './copy';

const hud = (slots: RunHud['slots']): RunHud => ({
  time: 0,
  dawnAt: 600,
  level: 3,
  xp01: 0,
  kills: 0,
  chainsFired: 0,
  hp: 100,
  hpMax: 100,
  hp01: 1,
  guard01: 1,
  slots,
  keepsakes: [],
  gear: {},
  rites: [],
  rerolls: 1,
  banishes: 1,
  canReroll: true,
  boss: null,
});

const NAILS = hud([{ id: 'coffin-nails', rank: 2, oath: null, endless: 0, cooldown01: 0 }]);
const WHEEL: Card = {
  id: 'skill:hearse-wheel',
  kind: 'skill',
  skill: 'hearse-wheel',
  chainsWith: ['coffin-nails'],
};

describe('card copy', () => {
  it('has exactly the cardText shape, with the chain line naming your skill', () => {
    const v = cardCopy(WHEEL, buildOf(NAILS));
    expect(Object.keys(v).sort()).toEqual([
      'body',
      'chainLine',
      'kicker',
      'leaves',
      'title',
      'uses',
    ]);
    expect(v.title).toBe('Hearse Wheel');
    expect(v.kicker).toContain('New skill');
    expect(v.chainLine).toMatch(/^With your Coffin Nails: /);
    expect(v.uses).toEqual(['pinned']);
    expect(v.leaves).toEqual([]);
  });

  it('has no chain line when nothing matches', () => {
    const v = cardCopy(
      { id: 'skill:last-words', kind: 'skill', skill: 'last-words', chainsWith: [] },
      buildOf(hud([])),
    );
    expect(v.chainLine).toBeNull();
    expect(v.leaves).toEqual(['named']);
  });

  it('reads ranks, Oaths and keepsakes', () => {
    const b = buildOf(NAILS);
    const rank = cardCopy(
      { id: 'rank:coffin-nails:3', kind: 'rank', skill: 'coffin-nails', rank: 3, chainsWith: [] },
      b,
    );
    expect(rank.kicker).toContain('Rank 3');
    const oath = cardCopy(
      { id: 'oath:pallbearers:oath', kind: 'oath', skill: 'pallbearers', chainsWith: [] },
      b,
    );
    expect(oath.kicker).toContain('Oath');
    expect(oath.kicker).toContain('Pallbearers');
    const keep = cardCopy(
      { id: 'keep:spare-nails', kind: 'keepsake', keepsake: 'spare-nails', chainsWith: [] },
      b,
    );
    expect(keep.title).toBe('Spare Nails');
    expect(keep.leaves).toEqual([]);
    expect(keep.chainLine).toContain('Coffin Nails');
  });

  it('reads a card the tables do not know without throwing', () => {
    const v = cardCopy(
      { id: 'skill:grave-wind', kind: 'skill', skill: 'grave-wind' as never, chainsWith: [] },
      buildOf(null),
    );
    expect(v.title).toBe('Grave wind');
    expect(v.chainLine).toBeNull();
    expect(unionCopy('nope' as never, buildOf(null)).kicker).toBe('Union');
  });

  it('names the union and what it is made of', () => {
    const v = unionCopy('funeral-march', buildOf(NAILS));
    expect(v.title).toBe('Funeral March');
    expect(v.body.length).toBeGreaterThan(0);
  });

  it('only new skills and keepsakes can be banished', () => {
    expect(canBanish(WHEEL)).toBe(true);
    expect(canBanish({ id: 'k', kind: 'keepsake', keepsake: 'tallow', chainsWith: [] })).toBe(true);
    expect(
      canBanish({ id: 'r', kind: 'rank', skill: 'coffin-nails', rank: 3, chainsWith: [] }),
    ).toBe(false);
    expect(canBanish({ id: 'o', kind: 'oath', skill: 'pallbearers', chainsWith: [] })).toBe(false);
  });
});

describe('stateLinks', () => {
  it('names the skill of yours that leaves what a card uses', () => {
    const b = buildOf(NAILS);
    const links = stateLinks(WHEEL, cardCopy(WHEEL, b), b);
    expect(links.uses).toEqual([
      { state: 'pinned', partners: ['Coffin Nails'], partnerIds: ['coffin-nails'] },
    ]);
    expect(links.leaves).toEqual([]);
  });

  it('names the skill of yours that uses what a card leaves', () => {
    const b = buildOf(
      hud([{ id: 'hearse-wheel', rank: 1, oath: null, endless: 0, cooldown01: 0 }]),
    );
    const nails: Card = {
      id: 'skill:coffin-nails',
      kind: 'skill',
      skill: 'coffin-nails',
      chainsWith: [],
    };
    const links = stateLinks(nails, cardCopy(nails, b), b);
    expect(links.leaves).toEqual([
      { state: 'pinned', partners: ['Hearse Wheel'], partnerIds: ['hearse-wheel'] },
    ]);
  });

  it('never pairs a skill with itself, and reads chainsWith when the HUD is missing', () => {
    const rank: Card = {
      id: 'rank:coffin-nails:3',
      kind: 'rank',
      skill: 'coffin-nails',
      rank: 3,
      chainsWith: [],
    };
    const b = buildOf(NAILS);
    for (const l of stateLinks(rank, cardCopy(rank, b), b).leaves) expect(l.partners).toEqual([]);
    const none = buildOf(null);
    expect(stateLinks(WHEEL, cardCopy(WHEEL, none), none).uses[0]!.partners).toEqual([
      'Coffin Nails',
    ]);
  });
});

describe('small copy', () => {
  it('turns the HUD model into the build cardText reads', () => {
    const b = buildOf({
      ...NAILS,
      keepsakes: [{ id: 'tallow', rank: 2 }],
      gear: { helm: 'veiled-helm' },
      rites: ['salt'],
      rerolls: 3,
    });
    expect(b.skills).toEqual([{ id: 'coffin-nails', rank: 2, oath: null, endless: 0 }]);
    expect(b.keepsakes).toEqual([{ id: 'tallow', rank: 2 }]);
    expect(b.gear).toEqual({ helm: 'veiled-helm' });
    expect(b.rites).toEqual(['salt']);
    expect(b.rerolls).toBe(3);
    expect(buildOf(null).skills).toEqual([]);
  });

  it('counts the endless ranks a slot already holds', () => {
    const b = buildOf(
      hud([{ id: 'coffin-nails', rank: 6, oath: 'oath', endless: 2, cooldown01: 0 }]),
    );
    const next = cardCopy(
      { id: 'endless:coffin-nails', kind: 'endless', skill: 'coffin-nails', chainsWith: [] },
      b,
    );
    expect(next.kicker).toBe('Endless rank 3');
  });

  it('reads gear, rites and keepsakes by id, and unknown ids as plain words', () => {
    expect(gearCopy('veiled-helm')?.name).toBe('Veiled Helm');
    expect(gearCopy('no-such-thing')).toBeNull();
    const salt = riteCopy('salt');
    expect(salt.name.length).toBeGreaterThan(0);
    expect(salt.rule.length).toBeGreaterThan(0);
    expect(salt.detail.length).toBeGreaterThan(0);
    expect(riteCopy('nope' as never)).toEqual({
      name: 'Nope',
      rule: '',
      detail: '',
      feel: '',
    });
    expect(salt.feel.length).toBeGreaterThan(0);
    expect(keepsakeText('tallow', 1)).not.toBe(keepsakeText('tallow', 3));
    expect(keepsakeText('tallow', 9)).toBe(keepsakeText('tallow', 3));
    expect(skillMaxRank('coffin-nails')).toBeGreaterThan(0);
  });

  it('has one plain line for each of the four states', () => {
    expect(STATE_ORDER).toEqual(['grave', 'pinned', 'candlelight', 'named']);
    for (const id of STATE_ORDER) expect(STATE_HELP[id].length).toBeGreaterThan(10);
  });

  it('joins several names in plain words', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('formats the clock', () => {
    expect(clock(390)).toBe('06:30');
    expect(clock(5.7)).toBe('00:05');
    expect(clock(-3)).toBe('00:00');
  });
});

describe('chainHalvesLine', () => {
  const ids = Object.keys(SKILLS) as SkillId[];
  const names = ids.map((id) => SKILLS[id].name);
  const count = (line: string, name: string) => line.split(name).length - 1;

  it('names two different skills as the two halves', () => {
    expect(chainHalvesLine('coffin-nails', 'hearse-wheel')).toBe(
      'Coffin Nails sets it up. Hearse Wheel sets it off.',
    );
  });

  it('names the two halves a union joins when it chains into itself', () => {
    expect(chainHalvesLine('breaking-wheel', 'breaking-wheel')).toBe(
      'Coffin Nails and Hearse Wheel, joined, set it up and set it off.',
    );
  });

  it('never names one thing twice, for every union and vow on either end', () => {
    const special = ids.filter((id) => SKILLS[id].special !== null);
    expect(special.length).toBeGreaterThan(0);
    for (const s of special) {
      for (const t of ids) {
        for (const line of [chainHalvesLine(s, t), chainHalvesLine(t, s)]) {
          expect(line.length).toBeGreaterThan(0);
          for (const name of names)
            expect(count(line, name), `${line} / ${name}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

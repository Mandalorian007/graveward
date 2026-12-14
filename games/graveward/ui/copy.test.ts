import { describe, expect, it } from 'vitest';
import type { Card, RunHud } from '../rules/types';
import { cardView, clock, joinNames } from './copy';

const hud = (slots: RunHud['slots']): RunHud => ({
  time: 0,
  dawnAt: 600,
  level: 3,
  xp01: 0,
  kills: 0,
  hp01: 1,
  guard01: 1,
  slots,
  keepsakes: [],
  gear: {},
  rites: [],
  rerolls: 1,
  banishes: 1,
  boss: null,
});

describe('cardView', () => {
  it('lights the chain line with the skills it chains with', () => {
    const card: Card = {
      id: 'skill:hearse-wheel',
      kind: 'skill',
      skill: 'hearse-wheel',
      chainsWith: ['coffin-nails'],
    };
    const v = cardView(card);
    expect(v.chainLine).toBe('Chains with your Coffin Nails');
    expect(v.title).toBe('Hearse Wheel');
    expect(v.kicker).toBe('New skill');
    expect(v.showStates).toBe(true);
    expect(v.uses).toEqual(['pinned']);
    expect(v.leaves).toEqual([]);
  });

  it('has no chain line when nothing matches', () => {
    const v = cardView({
      id: 'skill:last-words',
      kind: 'skill',
      skill: 'last-words',
      chainsWith: [],
    });
    expect(v.chainLine).toBeNull();
    expect(v.leaves).toEqual(['named']);
  });

  it('joins several names in plain words', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('reads ranks, Oaths and keepsakes', () => {
    const rank = cardView({
      id: 'rank:coffin-nails:3',
      kind: 'rank',
      skill: 'coffin-nails',
      rank: 3,
      chainsWith: [],
    });
    expect(rank.kicker).toBe('Rank 3');
    expect(rank.rank).toBe(3);
    const oath = cardView({
      id: 'oath:pallbearers:oath',
      kind: 'oath',
      skill: 'pallbearers',
      chainsWith: [],
    });
    expect(oath.kicker).toBe('Oath');
    expect(oath.sub).toContain('Pallbearers');
    const keep = cardView(
      { id: 'keep:spare-nails', kind: 'keepsake', keepsake: 'spare-nails', chainsWith: [] },
      hud([{ id: 'coffin-nails', rank: 2, oath: null, cooldown01: 0 }]),
    );
    expect(keep.title).toBe('Spare Nails');
    expect(keep.showStates).toBe(false);
    expect(keep.chainLine).toBe('Lifts your Coffin Nails');
  });

  it('formats the clock', () => {
    expect(clock(390)).toBe('06:30');
    expect(clock(5.7)).toBe('00:05');
    expect(clock(-3)).toBe('00:00');
  });
});

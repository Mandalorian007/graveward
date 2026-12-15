/**
 * Wave 4 of the build: the two new unions, the deed vows (one vow a night), the Awakened Oaths
 * of the first nine skills, and the rites (three of five at dusk, three more at midnight).
 */
import { describe, expect, it } from 'vitest';
import { cardText } from '../../content/cards';
import { RITES } from '../../content/rites';
import { maxRank, SKILLS, UNION_PARTS, VOWS } from '../../content/skills';
import { createRandom } from '../rng';
import type { BuildState, OwnedSkill, RiteId, SkillId } from '../types';
import {
  applyCard,
  applyRite,
  applyUnion,
  availableUnion,
  computeModifiers,
  dealCards,
  dealRites,
  earnVow,
  heldVow,
  mergedAway,
  openVows,
  unionReady,
  vowEarned,
} from './index';

function build(partial: Partial<BuildState> = {}): BuildState {
  return {
    classId: 'warden',
    skills: [],
    keepsakes: [],
    gear: {},
    rites: [],
    rerolls: 2,
    banishes: 1,
    banished: [],
    ...partial,
  };
}

const sk = (id: SkillId, rank = 1, oath: OwnedSkill['oath'] = null): OwnedSkill => ({
  id,
  rank,
  oath,
  endless: 0,
});

describe('the new unions', () => {
  it('Carrion Verdict is Last Words and the ravens, both at rank 6', () => {
    expect(UNION_PARTS['carrion-verdict']).toEqual(['last-words', 'murder-of-ravens']);
    const b = build({ skills: [sk('last-words', 6, 'oath'), sk('murder-of-ravens', 5)] });
    expect(unionReady(b, 'carrion-verdict')).toBe(false);
    b.skills[1] = sk('murder-of-ravens', 6, 'awakened');
    expect(availableUnion(b)).toBe('carrion-verdict');
    applyUnion(b, 'carrion-verdict');
    expect(b.skills.map((s) => s.id)).toEqual(['carrion-verdict']);
    expect(b.skills[0]).toMatchObject({ rank: 6, oath: null });
    expect(mergedAway(b, 'last-words')).toBe(true);
    expect(mergedAway(b, 'murder-of-ravens')).toBe(true);
    expect(availableUnion(b)).toBeNull();
  });

  it('Breaking Wheel is Coffin Nails and Hearse Wheel', () => {
    const b = build({ skills: [sk('coffin-nails', 6, 'oath'), sk('hearse-wheel', 6, 'oath')] });
    expect(availableUnion(b)).toBe('breaking-wheel');
    applyUnion(b, 'breaking-wheel');
    expect(b.skills).toHaveLength(1);
    expect(SKILLS['breaking-wheel'].special).toBe('union');
    expect(maxRank('breaking-wheel')).toBe(6);
  });

  it('two unions can both be made in one night', () => {
    const b = build({
      skills: [
        sk('coffin-nails', 6, 'oath'),
        sk('hearse-wheel', 6, 'oath'),
        sk('last-words', 6, 'oath'),
        sk('murder-of-ravens', 6, 'oath'),
      ],
    });
    applyUnion(b, availableUnion(b)!);
    applyUnion(b, availableUnion(b)!);
    expect(b.skills.map((s) => s.id).sort()).toEqual(['breaking-wheel', 'carrion-verdict']);
  });

  it('a merged part is never dealt again', () => {
    const b = build({ skills: [sk('carrion-verdict', 6)] });
    const rng = createRandom('merged');
    for (let lv = 2; lv < 60; lv++) {
      for (const c of dealCards(b, lv, rng)) {
        expect(c.skill === 'last-words' || c.skill === 'murder-of-ravens').toBe(false);
      }
    }
  });

  it('a part card says what it merges into, with the gold line when you own the other', () => {
    const owned = build({ skills: [sk('murder-of-ravens', 3)] });
    const t = cardText(
      { id: 'skill:last-words', kind: 'skill', skill: 'last-words', chainsWith: [] },
      owned,
    );
    expect(t.chainLine).toMatch(/Carrion Verdict/);
  });
});

describe('the deed vows', () => {
  it('there are three vows and one may be held', () => {
    expect(VOWS).toEqual(['ossuary-choir', 'unmarked-grave', 'deathwatch']);
    const b = build({ skills: [sk('gravediggers-arc', 2)] });
    expect(openVows(b)).toEqual([]);
    expect(earnVow(b, 'unmarked-grave')).toBe(true);
    expect(earnVow(b, 'unmarked-grave')).toBe(false);
    expect(vowEarned(b, 'unmarked-grave')).toBe(true);
    expect(vowEarned(b, 'deathwatch')).toBe(false);
    expect(openVows(b)).toEqual(['unmarked-grave']);
    earnVow(b, 'deathwatch');
    expect(openVows(b)).toEqual(['unmarked-grave', 'deathwatch']);
    applyCard(b, { id: 'skill:deathwatch', kind: 'skill', skill: 'deathwatch', chainsWith: [] });
    expect(heldVow(b)).toBe('deathwatch');
    expect(openVows(b)).toEqual([]);
    // The second is refused once one is held.
    applyCard(b, {
      id: 'skill:unmarked-grave',
      kind: 'skill',
      skill: 'unmarked-grave',
      chainsWith: [],
    });
    expect(b.skills.some((s) => s.id === 'unmarked-grave')).toBe(false);
  });

  it('an unearned vow is refused and never dealt', () => {
    const b = build({ skills: [sk('gravediggers-arc', 2)] });
    applyCard(b, {
      id: 'skill:unmarked-grave',
      kind: 'skill',
      skill: 'unmarked-grave',
      chainsWith: [],
    });
    expect(b.skills).toHaveLength(1);
    const rng = createRandom('vow');
    for (let lv = 2; lv < 30; lv++) {
      for (const c of dealCards(b, lv, rng)) expect(c.skill).not.toBe('unmarked-grave');
    }
  });

  it('an earned vow waits in every hand until taken', () => {
    const b = build({ skills: [sk('gravediggers-arc', 2)] });
    earnVow(b, 'deathwatch');
    const rng = createRandom('wait');
    for (let lv = 2; lv < 20; lv++) {
      expect(dealCards(b, lv, rng).some((c) => c.skill === 'deathwatch')).toBe(true);
    }
  });

  it('a vow card names its deed', () => {
    const b = build();
    earnVow(b, 'unmarked-grave');
    const t = cardText(
      { id: 'skill:unmarked-grave', kind: 'skill', skill: 'unmarked-grave', chainsWith: [] },
      b,
    );
    expect(`${t.body} ${t.chainLine ?? ''}`).toMatch(/three open graves sealed/i);
  });
});

describe('Awakened Oaths', () => {
  it('every one of the first nine skills has both an Oath and an Awakened Oath', () => {
    for (const s of Object.values(SKILLS)) {
      if (s.special) continue;
      expect(s.oath, s.id).not.toBeNull();
      expect(s.awakened, s.id).not.toBeNull();
      expect(s.awakened!.needs, s.id).toBeTruthy();
      expect(s.awakened!.text.length, s.id).toBeLessThan(110);
    }
  });

  it('an Awakened card names the keepsake that woke it', () => {
    const b = build({
      skills: [sk('hearse-wheel', 5)],
      keepsakes: [{ id: 'spare-nails', rank: 1 }],
    });
    const t = cardText(
      { id: 'oath:hearse-wheel:awakened', kind: 'oath', skill: 'hearse-wheel', chainsWith: [] },
      b,
    );
    expect(t.chainLine).toMatch(/Spare Nails/i);
  });
});

describe('rites', () => {
  it('deals three of five at dusk, and three you did not take at midnight', () => {
    const all = Object.keys(RITES) as RiteId[];
    expect(all).toHaveLength(5);
    const seen = new Set<RiteId>();
    for (let s = 0; s < 40; s++) {
      const rng = createRandom(`rites${s}`);
      const dusk = dealRites(rng);
      expect(dusk).toHaveLength(3);
      expect(new Set(dusk).size).toBe(3);
      for (const r of dusk) seen.add(r);
      const midnight = dealRites(rng, [dusk[0]!]);
      expect(midnight).toHaveLength(3);
      expect(midnight).not.toContain(dusk[0]);
    }
    expect(seen.size).toBe(5);
  });

  it('two rites stack', () => {
    const b = build();
    applyRite(b, 'salt');
    applyRite(b, 'quiet-hour');
    expect(b.rites).toEqual(['salt', 'quiet-hour']);
    const m = computeModifiers(b);
    expect(m.flags).toContain('rite:salt');
    expect(m.flags).toContain('rite:quiet-hour');
    expect(m.cooldown).toBeCloseTo(0.7);
    expect(m.groundRadius).toBeCloseTo(2);
  });

  it('the Bound Dead is a flag the world reads', () => {
    const b = build();
    applyRite(b, 'bound-dead');
    expect(computeModifiers(b).flags).toContain('rite:bound-dead');
  });
});

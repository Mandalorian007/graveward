import { describe, expect, it } from 'vitest';
import doc from '../../../../docs/design/build-design.md?raw';
import { cardText } from '../../content/cards';
import { GEAR, GEAR_IDS, isGearId } from '../../content/gear';
import { KEEPSAKES } from '../../content/keepsakes';
import { RITES } from '../../content/rites';
import { chains, maxRank, SKILLS, unionOf } from '../../content/skills';
import { createRandom, type Random } from '../rng';
import type { BuildState, Card, KeepsakeId, OwnedSkill, SkillId } from '../types';
import { printNight } from './deal-print';
import {
  advances,
  applyCard,
  applyGear,
  applyRite,
  applyUnion,
  availableUnion,
  banishCard,
  canBanish,
  canReroll,
  cardFamily,
  computeModifiers,
  computeModifiersInto,
  createBuild,
  dealCards,
  dealRites,
  emptyModifiers,
  endlessMultiplier,
  gearMatches,
  gearUsable,
  IRON_STARTERS,
  rerollCards,
  rollReliquary,
  SKILL_SLOTS,
  skillSlotsUsed,
  vowReady,
  vowSkill,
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

function sk(id: SkillId, rank = 1, oath: OwnedSkill['oath'] = null, endless = 0): OwnedSkill {
  return { id, rank, oath, endless };
}

/** Every rule a dealt hand must obey, checked against the build it was dealt to. */
function checkHand(b: BuildState, hand: readonly Card[]): void {
  expect(hand).toHaveLength(3);
  expect(new Set(hand.map((c) => c.id)).size).toBe(3);
  expect(hand.some(advances)).toBe(true);
  const owned = new Map(b.skills.map((s) => [s.id, s]));
  // Once earned, the vow is in every hand until it is taken or banished.
  if (vowReady(b) && !owned.has('ossuary-choir') && !b.banished.includes('skill:ossuary-choir')) {
    expect(hand.map((c) => c.id)).toContain('skill:ossuary-choir');
  }
  for (const c of hand) {
    expect(b.banished).not.toContain(cardFamily(c));
    for (const w of c.chainsWith) expect(owned.has(w)).toBe(true);
    const text = cardText(c, b);
    expect(text.title.length).toBeGreaterThan(0);
    expect(text.body.length).toBeGreaterThan(0);
    expect(text.kicker.length).toBeGreaterThan(0);
    switch (c.kind) {
      case 'skill': {
        const id = c.skill!;
        expect(owned.has(id)).toBe(false);
        expect(c.id).toBe(`skill:${id}`);
        if (id === 'ossuary-choir') expect(vowReady(b)).toBe(true);
        else {
          expect(SKILLS[id].special).toBeNull();
          expect(skillSlotsUsed(b)).toBeLessThan(SKILL_SLOTS);
        }
        if (owned.has('funeral-march')) expect(['passing-bell', 'pallbearers']).not.toContain(id);
        const expected = b.skills
          .filter(
            (s) =>
              chains(id, s.id) ||
              (id === 'ossuary-choir' && SKILLS[s.id].school === 'candle') ||
              (s.id === 'ossuary-choir' && SKILLS[id].school === 'candle') ||
              (unionOf(id) !== null && unionOf(id) === unionOf(s.id)),
          )
          .map((s) => s.id);
        expect(c.chainsWith).toEqual(expected);
        expect(text.chainLine === null).toBe(expected.length === 0);
        break;
      }
      case 'rank': {
        const s = owned.get(c.skill!)!;
        expect(c.rank).toBe(s.rank + 1);
        expect(c.rank).toBeGreaterThanOrEqual(2);
        expect(c.rank).toBeLessThanOrEqual(5);
        expect(c.id).toBe(`rank:${s.id}:${c.rank}`);
        break;
      }
      case 'oath': {
        const s = owned.get(c.skill!)!;
        expect(s.rank).toBe(5);
        expect(maxRank(s.id)).toBe(6);
        if (c.id.endsWith(':awakened')) {
          const needs = SKILLS[s.id].awakened!.needs;
          expect(b.keepsakes.some((k) => k.id === needs)).toBe(true);
        } else {
          expect(c.id).toBe(`oath:${s.id}:oath`);
        }
        break;
      }
      case 'keepsake':
        expect(b.keepsakes.length).toBeLessThan(4);
        expect(b.keepsakes.some((k) => k.id === c.keepsake)).toBe(false);
        break;
      case 'keepsake-rank': {
        const k = b.keepsakes.find((x) => x.id === c.keepsake)!;
        expect(c.rank).toBe(k.rank + 1);
        expect(c.rank).toBeLessThanOrEqual(3);
        break;
      }
      case 'endless':
        expect(owned.has(c.skill!)).toBe(true);
        expect(c.chainsWith).toEqual([]);
        break;
    }
  }
}

function checkBuild(b: BuildState): void {
  // Six slots, plus the vow in its own slot, always last.
  expect(skillSlotsUsed(b)).toBeLessThanOrEqual(6);
  expect(b.skills.length).toBeLessThanOrEqual(7);
  const choirAt = b.skills.findIndex((s) => s.id === 'ossuary-choir');
  if (choirAt >= 0) expect(choirAt).toBe(b.skills.length - 1);
  expect(b.keepsakes.length).toBeLessThanOrEqual(4);
  expect(new Set(b.skills.map((s) => s.id)).size).toBe(b.skills.length);
  for (const s of b.skills) {
    expect(s.rank).toBeGreaterThanOrEqual(1);
    expect(s.rank).toBeLessThanOrEqual(maxRank(s.id));
    if (s.rank === 6 && SKILLS[s.id].special !== 'union') expect(s.oath).not.toBeNull();
    if (s.oath === 'awakened') expect(SKILLS[s.id].awakened).not.toBeNull();
  }
  for (const k of b.keepsakes) {
    expect(k.rank).toBeGreaterThanOrEqual(1);
    expect(k.rank).toBeLessThanOrEqual(3);
  }
  for (const [slot, id] of Object.entries(b.gear)) {
    expect(isGearId(id!)).toBe(true);
    expect(GEAR[id as keyof typeof GEAR].slot).toBe(slot);
  }
}

/** A whole random night: random picks, rerolls, banishes, reliquaries and the union. */
function randomNight(seed: number, levels: number): { b: BuildState; hands: string[][] } {
  const rng = createRandom(seed);
  const cards = rng.fork('cards');
  const relic = rng.fork('relic');
  const player: Random = rng.fork('player');
  const b = createBuild('warden', rng.fork('build'));
  applyRite(b, player.pick(dealRites(rng.fork('rite'))));
  const hands: string[][] = [];
  for (let level = 2; level <= levels; level++) {
    let hand = dealCards(b, level, cards);
    checkHand(b, hand);
    if (player.chance(0.1)) {
      const before = b.rerolls;
      const can = canReroll(b, hand, level);
      const next = rerollCards(b, hand, level, cards);
      if (can) {
        expect(before).toBeGreaterThan(0);
        expect(b.rerolls).toBe(before - 1);
        hand = next!;
        checkHand(b, hand);
        // A reroll that is paid for always changes the hand.
      } else {
        expect(next).toBeNull();
        expect(b.rerolls).toBe(before);
      }
    }
    // Banish, then reroll: the banished family stays out of the rerolled hand too.
    if (player.chance(0.05) && b.banished.length > 0 && canReroll(b, hand, level)) {
      hand = rerollCards(b, hand, level, cards)!;
      checkHand(b, hand);
    }
    if (player.chance(0.1)) {
      const target = player.pick(hand);
      const before = b.banishes;
      const next = banishCard(b, hand, target.id, level, cards);
      if (!canBanish(target)) {
        expect(next).toBeNull();
        expect(b.banishes).toBe(before);
      } else if (before > 0) {
        expect(b.banishes).toBe(before - 1);
        expect(b.banished).toContain(cardFamily(target));
        const stayed = hand.filter((c) => c !== target);
        const at = hand.indexOf(target);
        hand = next!;
        checkHand(b, hand);
        expect(hand.map((c) => c.id)).not.toContain(target.id);
        // The two that stay do not move; the new card takes the banished card's place.
        expect(hand.filter((_, i) => i !== at)).toEqual(stayed);
        if (canReroll(b, hand, level)) {
          hand = rerollCards(b, hand, level, cards)!;
          checkHand(b, hand);
        }
      } else expect(next).toBeNull();
    }
    hands.push(hand.map((c) => c.id));
    applyCard(b, player.pick(hand));
    checkBuild(b);
    if (level % 4 === 0) {
      const union = availableUnion(b);
      if (union && player.chance(0.7)) applyUnion(b, union);
      else {
        const items = rollReliquary(b, relic);
        expect(items).toHaveLength(2);
        applyGear(b, player.pick(items));
      }
      checkBuild(b);
    }
  }
  return { b, hands };
}

describe('createBuild', () => {
  it('starts the Warden with one Iron skill at rank 1, no gear, 2 rerolls and 1 banish', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const b = createBuild('warden', createRandom(seed));
      expect(b.skills).toHaveLength(1);
      expect(IRON_STARTERS).toContain(b.skills[0]!.id);
      expect(b.skills[0]).toEqual({ id: b.skills[0]!.id, rank: 1, oath: null, endless: 0 });
      expect(b.keepsakes).toEqual([]);
      expect(b.gear).toEqual({});
      expect(b.rerolls).toBe(2);
      expect(b.banishes).toBe(1);
    }
    const starts = new Set(
      Array.from({ length: 30 }, (_, i) => createBuild('warden', createRandom(i)).skills[0]!.id),
    );
    expect(starts.size).toBe(3);
  });
});

describe('dealCards: property-style over seeds', () => {
  it('obeys every deal rule over 300 random 40-level nights', () => {
    for (let seed = 1; seed <= 300; seed++) randomNight(seed, 40);
  }, 600_000);

  it('is deterministic per seed', () => {
    for (const seed of [3, 77, 1234]) {
      expect(randomNight(seed, 30).hands).toEqual(randomNight(seed, 30).hands);
    }
    expect(randomNight(3, 30).hands).not.toEqual(randomNight(4, 30).hands);
  });

  it('reaches Oaths, keepsakes and full slots over a long night', () => {
    let oaths = 0;
    let keeps = 0;
    let full = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { b } = randomNight(seed, 60);
      oaths += b.skills.filter((s) => s.oath).length;
      keeps += b.keepsakes.length;
      if (skillSlotsUsed(b) === 6) full++;
    }
    expect(oaths).toBeGreaterThan(100);
    expect(keeps).toBeGreaterThan(100);
    expect(full).toBeGreaterThan(50);
  });

  it('the vow is earned and taken on some random nights, with all six slots still usable', () => {
    let choirs = 0;
    let seven = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { b } = randomNight(seed, 80);
      if (vowSkill(b)) choirs++;
      if (b.skills.length === 7) seven++;
    }
    expect(choirs).toBeGreaterThan(10);
    expect(seven).toBeGreaterThan(5);
  }, 120_000);

  it('favours cards that chain with what you own', () => {
    // Own Coffin Nails: Wheel, Pallbearers and Ravens use Pinned; Arc, Candles, Bell and Last
    // Words do not chain with it. Count how often each kind shows up in the first deal.
    let chained = 0;
    let plain = 0;
    for (let seed = 1; seed <= 4000; seed++) {
      const b = build({ skills: [sk('coffin-nails', 5, null)] });
      b.skills[0]!.rank = 6;
      b.skills[0]!.oath = 'oath';
      for (const c of dealCards(b, 10, createRandom(seed))) {
        if (c.kind !== 'skill') continue;
        // Hearse Wheel is left out: it is also the other half of Breaking Wheel, so the union
        // weight lifts it on top of the chain.
        if (['pallbearers', 'murder-of-ravens'].includes(c.skill!)) chained++;
        if (['gravediggers-arc', 'passing-bell', 'last-words'].includes(c.skill!)) plain++;
      }
    }
    const ratio = chained / 2 / (plain / 3);
    expect(ratio).toBeGreaterThan(1.25);
    expect(ratio).toBeLessThan(1.8);
  });

  it('always offers something you own on level 2', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const b = createBuild('warden', createRandom(seed));
      const hand = dealCards(b, 2, createRandom(seed + 1000));
      expect(hand.some((c) => c.kind === 'rank' && c.skill === b.skills[0]!.id)).toBe(true);
    }
  });

  it('offers both Oaths at rank 5 only when the keepsake is carried', () => {
    const seen = { oath: 0, awakened: 0 };
    for (let seed = 1; seed <= 200; seed++) {
      const b = build({
        skills: ['gravediggers-arc', 'coffin-nails', 'hearse-wheel', 'last-words', 'passing-bell']
          .map((id) => sk(id as SkillId, 6, 'oath'))
          .concat([sk('vigil-candles', 5)]),
        keepsakes: (['tallow', 'whetstone', 'spare-nails', 'black-ribbon'] as KeepsakeId[]).map(
          (id) => ({ id, rank: 3 }),
        ),
      });
      const hand = dealCards(b, 12, createRandom(seed));
      if (hand.some((c) => c.id === 'oath:vigil-candles:oath')) seen.oath++;
      if (hand.some((c) => c.id === 'oath:vigil-candles:awakened')) seen.awakened++;
    }
    expect(seen.oath).toBe(200);
    expect(seen.awakened).toBe(200);
    const noTallow = build({ skills: [sk('vigil-candles', 5)] });
    for (let seed = 1; seed <= 100; seed++) {
      const ids = dealCards(noTallow, 12, createRandom(seed)).map((c) => c.id);
      expect(ids).not.toContain('oath:vigil-candles:awakened');
    }
  });

  it('deals only endless ranks once everything is maxed', () => {
    const b = build({
      skills: [
        'gravediggers-arc',
        'coffin-nails',
        'hearse-wheel',
        'last-words',
        'passing-bell',
        'vigil-candles',
      ].map((id) => sk(id as SkillId, 6, 'oath')),
      keepsakes: (['tallow', 'whetstone', 'spare-nails', 'black-ribbon'] as KeepsakeId[]).map(
        (id) => ({ id, rank: 3 }),
      ),
    });
    for (let seed = 1; seed <= 50; seed++) {
      const hand = dealCards(b, 40, createRandom(seed));
      expect(hand.every((c) => c.kind === 'endless')).toBe(true);
      checkHand(b, hand);
    }
    const arc = b.skills[0]!;
    applyCard(b, {
      id: 'endless:gravediggers-arc',
      kind: 'endless',
      skill: arc.id,
      chainsWith: [],
    });
    applyCard(b, {
      id: 'endless:gravediggers-arc',
      kind: 'endless',
      skill: arc.id,
      chainsWith: [],
    });
    expect(arc.endless).toBe(2);
    expect(endlessMultiplier(arc)).toBeCloseTo(1.2);
  });

  it('never deals the union or a skill past six slots', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const b = build({
        skills: [
          'gravediggers-arc',
          'coffin-nails',
          'hearse-wheel',
          'last-words',
          'passing-bell',
          'vigil-candles',
        ].map((id) => sk(id as SkillId)),
      });
      for (const c of dealCards(b, 5, createRandom(seed))) {
        expect(c.kind).not.toBe('skill');
        expect(c.skill).not.toBe('funeral-march');
      }
    }
  });
});

describe('reroll, banish, salvage', () => {
  it('spends two rerolls, then refuses; a replaced piece pays one back', () => {
    const b = createBuild('warden', createRandom(1));
    const rng = createRandom(2);
    let hand = dealCards(b, 2, rng);
    hand = rerollCards(b, hand, 2, rng)!;
    hand = rerollCards(b, hand, 2, rng)!;
    expect(b.rerolls).toBe(0);
    expect(rerollCards(b, hand, 2, rng)).toBeNull();
    // An empty slot pays nothing; the piece a new one replaces is salvaged for one reroll.
    const [first, second] = GEAR_IDS.filter((id) => GEAR[id].slot === 'boots');
    expect(applyGear(b, first!)).toBeNull();
    expect(b.rerolls).toBe(0);
    expect(applyGear(b, first!)).toBeNull();
    expect(b.rerolls).toBe(0);
    expect(applyGear(b, second!)).toBe(first);
    expect(b.gear.boots).toBe(second);
    expect(b.rerolls).toBe(1);
    expect(rerollCards(b, hand, 2, rng)).not.toBeNull();
  });

  it('a banished skill never comes back, and the other two cards stay', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const b = createBuild('warden', createRandom(seed));
      const rng = createRandom(seed + 7);
      const hand = dealCards(b, 3, rng);
      const own = hand.find((c) => c.kind === 'rank');
      if (own) expect(banishCard(b, hand, own.id, 3, rng)).toBeNull();
      expect(b.banishes).toBe(1);
      const target = hand.find((c) => c.kind === 'skill');
      if (!target) continue;
      const next = banishCard(b, hand, target.id, 3, rng)!;
      for (const c of hand) if (c !== target) expect(next.map((x) => x.id)).toContain(c.id);
      expect(banishCard(b, next, next[0]!.id, 3, rng)).toBeNull();
      for (let level = 4; level < 40; level++) {
        const h = dealCards(b, level, rng);
        for (const c of h) expect(cardFamily(c)).not.toBe(cardFamily(target));
        applyCard(b, h[0]!);
      }
    }
  });
});

describe('union and vow', () => {
  it('offers Funeral March only when Bell and Bearers are both rank 6, and merges them', () => {
    const b = build({
      skills: [sk('passing-bell', 6, 'oath', 2), sk('coffin-nails'), sk('pallbearers', 5)],
    });
    expect(availableUnion(b)).toBeNull();
    b.skills[2] = sk('pallbearers', 6, 'awakened', 3);
    expect(availableUnion(b)).toBe('funeral-march');
    applyUnion(b, 'funeral-march');
    expect(b.skills.map((s) => s.id)).toEqual(['funeral-march', 'coffin-nails']);
    expect(b.skills[0]).toEqual({ id: 'funeral-march', rank: 6, oath: null, endless: 3 });
    expect(availableUnion(b)).toBeNull();
    // Its parts are never offered again.
    for (let seed = 1; seed <= 100; seed++) {
      for (const c of dealCards(b, 10, createRandom(seed))) {
        expect(['passing-bell', 'pallbearers']).not.toContain(c.skill);
      }
    }
  });

  it('deals Ossuary Choir once two Bone skills reach rank 6', () => {
    const b = build({ skills: [sk('pallbearers', 6, 'oath'), sk('grasping-plot', 5)] });
    expect(vowReady(b)).toBe(false);
    b.skills[1] = sk('grasping-plot', 6, 'oath');
    expect(vowReady(b)).toBe(true);
    for (let seed = 1; seed <= 50; seed++) {
      expect(dealCards(b, 15, createRandom(seed)).map((c) => c.id)).toContain(
        'skill:ossuary-choir',
      );
    }
    applyCard(b, {
      id: 'skill:ossuary-choir',
      kind: 'skill',
      skill: 'ossuary-choir',
      chainsWith: [],
    });
    expect(b.skills.at(-1)).toEqual(sk('ossuary-choir'));
    for (let r = 2; r <= 5; r++) {
      applyCard(b, {
        id: `rank:ossuary-choir:${r}`,
        kind: 'rank',
        skill: 'ossuary-choir',
        rank: r,
        chainsWith: [],
      });
    }
    expect(b.skills.at(-1)!.rank).toBe(5);
    // The Choir has no Oath: it tops out at 5 and goes endless.
    const choirCards = dealCards(b, 30, createRandom(9)).filter((c) => c.skill === 'ossuary-choir');
    for (const c of choirCards) expect(c.kind).toBe('endless');
    // Funeral March counts as a Bone skill at rank 6.
    expect(
      vowReady(build({ skills: [sk('funeral-march', 6), sk('murder-of-ravens', 6, 'oath')] })),
    ).toBe(true);
  });

  it('the Choir lights a gold line with your Candle skills', () => {
    const b = build({
      skills: [sk('pallbearers', 6, 'oath'), sk('grasping-plot', 6, 'oath'), sk('vigil-candles')],
    });
    const choir = dealCards(b, 15, createRandom(1)).find((c) => c.skill === 'ossuary-choir')!;
    expect(choir.chainsWith).toEqual(['vigil-candles']);
    expect(cardText(choir, b).chainLine).toBe('Repeats your Vigil Candles.');
    expect(cardText(choir, b).kicker).toBe('Vow earned · Takes no skill slot');
  });

  it('the vow needs no free slot: with six skills it is in every hand until taken', () => {
    const six = () =>
      build({
        skills: [
          sk('pallbearers', 6, 'oath'),
          sk('grasping-plot', 6, 'oath'),
          sk('coffin-nails', 3),
          sk('hearse-wheel', 2),
          sk('vigil-candles', 4),
          sk('last-words'),
        ],
      });
    for (let seed = 1; seed <= 100; seed++) {
      const b = six();
      const rng = createRandom(seed);
      let hand = dealCards(b, 20, rng);
      checkHand(b, hand);
      expect(hand.filter((c) => c.kind === 'skill').map((c) => c.id)).toEqual([
        'skill:ossuary-choir',
      ]);
      // A reroll keeps it in the hand.
      hand = rerollCards(b, hand, 20, rng)!;
      checkHand(b, hand);
      // Leaving it unpicked brings it back next level.
      applyCard(b, hand.find((c) => c.skill !== 'ossuary-choir')!);
      hand = dealCards(b, 21, rng);
      const vow = hand.find((c) => c.id === 'skill:ossuary-choir')!;
      expect(vow.chainsWith).toEqual(['vigil-candles', 'last-words']);
      applyCard(b, vow);
      expect(b.skills).toHaveLength(7);
      expect(b.skills.at(-1)).toEqual(sk('ossuary-choir'));
      expect(vowSkill(b)).toBe(b.skills.at(-1));
      expect(skillSlotsUsed(b)).toBe(6);
      // Taken: it is not offered again, and its ranks are dealt like any other skill's.
      for (let level = 22; level < 40; level++) {
        hand = dealCards(b, level, rng);
        checkHand(b, hand);
        expect(hand.map((c) => c.id)).not.toContain('skill:ossuary-choir');
        applyCard(b, hand.find((c) => c.skill === 'ossuary-choir') ?? hand[0]!);
      }
      expect(vowSkill(b)!.rank).toBeGreaterThan(1);
    }
  });

  it('the vow does not use a slot: a skill taken after it goes in before it', () => {
    const b = build({
      skills: [
        sk('pallbearers', 6, 'oath'),
        sk('passing-bell', 6, 'oath'),
        sk('grasping-plot', 6, 'oath'),
        sk('coffin-nails'),
        sk('ossuary-choir', 2),
      ],
    });
    expect(skillSlotsUsed(b)).toBe(4);
    const card = (id: SkillId): Card => ({
      id: `skill:${id}`,
      kind: 'skill',
      skill: id,
      chainsWith: [],
    });
    applyCard(b, card('hearse-wheel'));
    applyCard(b, card('last-words'));
    expect(b.skills.map((s) => s.id)).toEqual([
      'pallbearers',
      'passing-bell',
      'grasping-plot',
      'coffin-nails',
      'hearse-wheel',
      'last-words',
      'ossuary-choir',
    ]);
    // Six slots are full now: a seventh slotted skill is refused, and none is dealt.
    applyCard(b, card('vigil-candles'));
    expect(b.skills).toHaveLength(7);
    for (let seed = 1; seed <= 50; seed++) {
      for (const c of dealCards(b, 30, createRandom(seed))) expect(c.kind).not.toBe('skill');
    }
    // The union frees a slot and leaves the vow last.
    applyUnion(b, 'funeral-march');
    expect(b.skills.map((s) => s.id)).toEqual([
      'funeral-march',
      'grasping-plot',
      'coffin-nails',
      'hearse-wheel',
      'last-words',
      'ossuary-choir',
    ]);
    expect(skillSlotsUsed(b)).toBe(5);
    applyCard(b, card('vigil-candles'));
    expect(b.skills.at(-2)!.id).toBe('vigil-candles');
    expect(b.skills.at(-1)!.id).toBe('ossuary-choir');
  });

  it('a banished vow stays away, and the banish frees its place in the hand', () => {
    const b = build({ skills: [sk('pallbearers', 6, 'oath'), sk('grasping-plot', 6, 'oath')] });
    const rng = createRandom(5);
    const hand = dealCards(b, 15, rng);
    const next = banishCard(b, hand, 'skill:ossuary-choir', 15, rng)!;
    checkHand(b, next);
    expect(b.banished).toEqual(['skill:ossuary-choir']);
    for (let level = 16; level < 30; level++) {
      expect(dealCards(b, level, rng).map((c) => c.id)).not.toContain('skill:ossuary-choir');
    }
  });
});

describe('applyCard refuses illegal cards', () => {
  const oath = (id: SkillId, which: 'oath' | 'awakened'): Card => ({
    id: `oath:${id}:${which}`,
    kind: 'oath',
    skill: id,
    rank: 6,
    chainsWith: [],
  });
  const skill = (id: SkillId): Card => ({
    id: `skill:${id}`,
    kind: 'skill',
    skill: id,
    chainsWith: [],
  });

  it('an Awakened Oath needs its keepsake, and a skill that has one', () => {
    const b = build({ skills: [sk('vigil-candles', 5), sk('coffin-nails', 5)] });
    applyCard(b, oath('vigil-candles', 'awakened'));
    expect(b.skills[0]).toEqual(sk('vigil-candles', 5));
    applyCard(b, oath('coffin-nails', 'awakened'));
    expect(b.skills[1]).toEqual(sk('coffin-nails', 5));
    b.keepsakes.push({ id: 'tallow', rank: 1 });
    applyCard(b, oath('vigil-candles', 'awakened'));
    expect(b.skills[0]).toEqual(sk('vigil-candles', 6, 'awakened'));
    // Taking one Oath closes the other.
    applyCard(b, oath('vigil-candles', 'oath'));
    expect(b.skills[0]!.oath).toBe('awakened');
    applyCard(b, oath('coffin-nails', 'oath'));
    expect(b.skills[1]).toEqual(sk('coffin-nails', 6, 'oath'));
  });

  it('no union by card, no vow before it is earned, no union parts once merged', () => {
    const b = build({ skills: [sk('funeral-march', 6), sk('murder-of-ravens', 5)] });
    applyCard(b, skill('ossuary-choir'));
    applyCard(b, skill('passing-bell'));
    applyCard(b, skill('pallbearers'));
    expect(b.skills.map((s) => s.id)).toEqual(['funeral-march', 'murder-of-ravens']);
    const fresh = build({ skills: [sk('coffin-nails')] });
    applyCard(fresh, skill('funeral-march'));
    applyCard(fresh, skill('not-a-skill' as SkillId));
    applyCard(fresh, {
      id: 'keep:nope',
      kind: 'keepsake',
      keepsake: 'nope' as KeepsakeId,
      chainsWith: [],
    });
    expect(fresh.skills).toEqual([sk('coffin-nails')]);
    expect(fresh.keepsakes).toEqual([]);
    b.skills[1] = sk('murder-of-ravens', 6, 'oath');
    applyCard(b, skill('ossuary-choir'));
    expect(b.skills.at(-1)).toEqual(sk('ossuary-choir'));
  });
});

describe('edge cases', () => {
  it('a reroll in endless avoids the hand it threw away', () => {
    const b = build({
      skills: [
        'gravediggers-arc',
        'coffin-nails',
        'hearse-wheel',
        'last-words',
        'passing-bell',
        'vigil-candles',
      ].map((id) => sk(id as SkillId, 6, 'oath')),
      keepsakes: (['tallow', 'whetstone', 'spare-nails', 'black-ribbon'] as KeepsakeId[]).map(
        (id) => ({ id, rank: 3 }),
      ),
    });
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRandom(seed);
      b.rerolls = 1;
      const hand = dealCards(b, 40, rng);
      const next = rerollCards(b, hand, 40, rng)!;
      checkHand(b, next);
      for (const c of next) expect(hand.map((x) => x.id)).not.toContain(c.id);
    }
  });

  it('deals fewer than three only when fewer legal cards exist, and never a duplicate', () => {
    // One skill, everything else banished: the only legal cards are its rank and an endless rank.
    const banished = [
      ...Object.keys(SKILLS).map((id) => `skill:${id}`),
      ...Object.keys(KEEPSAKES).map((id) => `keep:${id}`),
    ].filter((id) => id !== 'skill:coffin-nails');
    for (let seed = 1; seed <= 50; seed++) {
      const b = build({ skills: [sk('coffin-nails', 3)], banished: [...banished] });
      const rng = createRandom(seed);
      const hand = dealCards(b, 9, rng);
      expect(hand.map((c) => c.id).sort()).toEqual(['endless:coffin-nails', 'rank:coffin-nails:4']);
      // Nothing else could be dealt, so a reroll is refused and costs nothing.
      const rerolls = b.rerolls;
      expect(canReroll(b, hand, 9)).toBe(false);
      expect(rerollCards(b, hand, 9, rng)).toBeNull();
      expect(b.rerolls).toBe(rerolls);
      b.skills[0] = sk('coffin-nails', 6, 'oath');
      expect(dealCards(b, 10, rng).map((c) => c.id)).toEqual(['endless:coffin-nails']);
    }
  });

  it('with two slotted skills maxed and the vow earned, the hand is the vow plus endless ranks or new things', () => {
    const b = build({
      skills: [sk('pallbearers', 6, 'oath'), sk('grasping-plot', 6, 'oath')],
      keepsakes: (['tallow', 'whetstone', 'spare-nails', 'black-ribbon'] as KeepsakeId[]).map(
        (id) => ({ id, rank: 3 }),
      ),
    });
    for (let seed = 1; seed <= 100; seed++) {
      const hand = dealCards(b, 20, createRandom(seed));
      checkHand(b, hand);
      expect(hand[0]!.id).toBe('skill:ossuary-choir');
      expect(hand.filter((c) => c.kind === 'endless').length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('union', () => {
  it('Funeral March goes endless and keeps counting as a Bone skill at rank 6', () => {
    const b = build({ skills: [sk('pallbearers', 6, 'oath'), sk('passing-bell', 6, 'oath')] });
    applyUnion(b, 'funeral-march');
    expect(b.skills).toEqual([sk('funeral-march', 6)]);
    for (let seed = 1; seed <= 50; seed++) {
      const hand = dealCards(b, 20, createRandom(seed));
      checkHand(b, hand);
      for (const c of hand) if (c.skill === 'funeral-march') expect(c.kind).toBe('endless');
    }
    expect(
      vowReady(build({ skills: [sk('funeral-march', 6), sk('grasping-plot', 6, 'oath')] })),
    ).toBe(true);
  });
});

describe('computeModifiers', () => {
  it('is neutral for an empty build', () => {
    expect(computeModifiers(build())).toEqual(emptyModifiers());
  });

  it.each([
    ['whetstone', 1, { swing: 1.25, mark: 1.15 }],
    ['whetstone', 2, { swing: 1.5, mark: 1.3 }],
    ['whetstone', 3, { swing: 1.75, mark: 1.45 }],
  ] as const)('%s rank %i lifts swings and carvings', (id, rank, dmg) => {
    const m = computeModifiers(build({ keepsakes: [{ id, rank }] }));
    expect(m.damage.swing).toBeCloseTo(dmg.swing);
    expect(m.damage.mark).toBeCloseTo(dmg.mark);
    expect(m.damage.thrown).toBe(1);
  });

  it.each([1, 2, 3])('Spare Nails, Tallow and Black Ribbon at rank %i', (rank) => {
    const m = computeModifiers(
      build({
        keepsakes: [
          { id: 'spare-nails', rank },
          { id: 'tallow', rank },
          { id: 'black-ribbon', rank },
        ],
      }),
    );
    expect(m.extraProjectiles).toBe(rank);
    expect(m.extraSummons).toBe(rank);
    expect(m.groundDuration).toBeCloseTo(1 + 0.25 * rank);
    expect(m.damage).toEqual(emptyModifiers().damage);
  });

  it('folds gear and rites into numbers and flags', () => {
    const b = build({
      gear: { armor: 'mourning-plate', boots: 'pallbearers-tread', weapon: 'long-spade' },
      rites: ['salt'],
      keepsakes: [{ id: 'tallow', rank: 2 }],
    });
    const m = computeModifiers(b);
    expect(m.maxLife).toBeCloseTo(1.3);
    expect(m.moveSpeed).toBeCloseTo(0.88);
    expect(m.groundRadius).toBe(2);
    expect(m.groundDuration).toBeCloseTo(0.75);
    expect(m.flags.sort()).toEqual([
      'long-spade',
      'mourning-plate',
      'pallbearers-tread',
      'rite:salt',
    ]);
  });

  it('computeModifiersInto raises flags in slot order and leaves an unchanged list alone', () => {
    // Gear picked up in a different order gives the same flags in the same order.
    const a = build({ gear: { relic: 'rosary-of-teeth', weapon: 'long-spade' }, rites: ['salt'] });
    const b = build({ gear: { weapon: 'long-spade', relic: 'rosary-of-teeth' }, rites: ['salt'] });
    const want = ['long-spade', 'rosary-of-teeth', 'rite:salt'];
    expect(computeModifiers(a).flags).toEqual(want);
    expect(computeModifiers(b).flags).toEqual(want);
    // Folding the same build again writes nothing to the flags array (no clear-and-refill).
    const out = emptyModifiers();
    let writes = 0;
    out.flags = new Proxy<string[]>([], {
      set(target, key, value) {
        writes++;
        return Reflect.set(target, key, value);
      },
    });
    computeModifiersInto(a, out);
    expect([...out.flags]).toEqual(want);
    writes = 0;
    computeModifiersInto(b, out);
    computeModifiersInto(a, out);
    expect(writes).toBe(0);
    expect([...out.flags]).toEqual(want);
    // A shorter list trims in place; stale flags do not linger.
    computeModifiersInto(build({ gear: { boots: 'restless-boots' } }), out);
    expect([...out.flags]).toEqual(['restless-boots']);
    // The build is only read.
    const frozen = build({
      keepsakes: [{ id: 'whetstone', rank: 2 }],
      gear: { helm: 'veiled-helm' },
    });
    Object.freeze(frozen.keepsakes);
    Object.freeze(frozen.gear);
    Object.freeze(frozen);
    expect(() => computeModifiersInto(frozen, out)).not.toThrow();
    expect(out.damage.swing).toBeCloseTo(1.5);
  });

  it('computeModifiersInto reuses the same block and flags array', () => {
    const out = emptyModifiers();
    const flags = out.flags;
    computeModifiersInto(build({ rites: ['open-gate'] }), out);
    expect(out.flags).toBe(flags);
    expect(out.flags).toEqual(['rite:open-gate']);
    computeModifiersInto(build(), out);
    expect(out.flags).toEqual([]);
  });
});

describe('gear', () => {
  it('rollReliquary gives two different items you do not wear, usable ones first', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = createRandom(seed);
      const b = createBuild('warden', rng.fork('b'));
      applyGear(b, 'veiled-helm');
      const items = rollReliquary(b, rng);
      expect(items).toHaveLength(2);
      expect(items[0]).not.toBe(items[1]);
      for (const id of items) {
        expect(id).not.toBe('veiled-helm');
        expect(gearUsable(b, id as keyof typeof GEAR)).toBe(true);
      }
    }
  });

  it('prefers empty slots and items that touch your skills', () => {
    let touch = 0;
    let emptySlot = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const b = build({
        skills: [sk('gravediggers-arc')],
        gear: { helm: 'veiled-helm', armor: 'grave-shroud', boots: 'restless-boots' },
      });
      for (const id of rollReliquary(b, createRandom(seed))) {
        if (id === 'long-spade') touch++;
        if (GEAR[id as keyof typeof GEAR].slot === 'relic') emptySlot++;
      }
    }
    // Long Spade is one of two pieces that work with the Arc (Sexton's Boots is the other, in a
    // full slot), and it alone sits in an empty slot: it should lead.
    expect(touch).toBeGreaterThan(1300);
    // Two of the thirteen other usable pieces are relics (the one empty slot left for the
    // second pick): by chance alone they would turn up some 300 times in 2000.
    expect(emptySlot).toBeGreaterThan(750);
  });

  it('a casket is never two dead picks: one piece works with a skill you own', () => {
    let caskets = 0;
    let matched = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const rng = createRandom(seed);
      const b = createBuild('warden', rng.fork('b'));
      // A night's worth: skills arrive, caskets are opened and worn one after another.
      const more = ['vigil-candles', 'last-words', 'pallbearers'] as const;
      for (let n = 0; n < 6; n++) {
        if (n > 0 && n <= more.length) b.skills.push(sk(more[n - 1]!));
        const items = rollReliquary(b, rng) as (keyof typeof GEAR)[];
        expect(items).toHaveLength(2);
        const left = GEAR_IDS.filter(
          (id) => !Object.values(b.gear).includes(id) && gearMatches(b, id),
        );
        caskets++;
        if (items.some((id) => gearMatches(b, id))) matched++;
        // While any piece that works with your skills is left, the casket holds one.
        else expect(left).toEqual([]);
        // Nothing offered is useless to this build.
        for (const id of items) expect(gearUsable(b, id)).toBe(true);
        applyGear(b, items[rng.int(0, 1)]!);
      }
    }
    expect(matched).toBe(caskets);
  });

  it('gear that makes a state stands in for the skill another piece needs', () => {
    const b = build({ skills: [sk('gravediggers-arc')] });
    expect(gearUsable(b, 'sextons-ledger')).toBe(false);
    expect(gearUsable(b, 'tallow-mail')).toBe(false);
    b.gear.helm = 'deathwatch-helm';
    expect(gearUsable(b, 'sextons-ledger')).toBe(true);
    b.gear.boots = 'lamplighters-boots';
    expect(gearUsable(b, 'tallow-mail')).toBe(true);
    expect(gearUsable(b, 'crown-of-tapers')).toBe(true);
    // Usable through a stand-in is not the gold line: that is for a skill you own.
    expect(gearMatches(b, 'tallow-mail')).toBe(false);
    expect(gearMatches(b, 'long-spade')).toBe(true);
    expect(gearMatches(b, 'nailers-hammer')).toBe(false);
  });

  it('applyGear replaces the slot and ignores unknown ids', () => {
    const b = build();
    applyGear(b, 'long-spade');
    applyGear(b, 'nailers-hammer');
    applyGear(b, 'not-an-item');
    expect(b.gear).toEqual({ weapon: 'nailers-hammer' });
  });

  it('has twenty items, four per slot, each raising its own flag', () => {
    expect(GEAR_IDS).toHaveLength(20);
    const per: Record<string, number> = {};
    for (const id of GEAR_IDS) {
      per[GEAR[id].slot] = (per[GEAR[id].slot] ?? 0) + 1;
      expect(GEAR[id].flag).toBe(id);
      expect(GEAR[id].id).toBe(id);
    }
    expect(per).toEqual({ weapon: 4, helm: 4, armor: 4, boots: 4, relic: 4 });
  });

  it('every gear and rite flag and param is documented in build-design.md', () => {
    for (const id of GEAR_IDS) {
      expect(doc).toContain(`\`${GEAR[id].flag}\``);
      for (const p of Object.keys(GEAR[id].params)) expect(doc).toContain(`\`${p}\``);
    }
    for (const r of Object.values(RITES)) {
      expect(doc).toContain(`\`${r.flag}\``);
      for (const p of Object.keys(r.params)) expect(doc).toContain(`\`${p}\``);
    }
  });
});

describe('rites', () => {
  it('offers three of the five at dusk; a rite is taken once', () => {
    const dusk = dealRites(createRandom(1));
    expect(dusk).toHaveLength(3);
    expect(new Set(dusk).size).toBe(3);
    const b = build();
    applyRite(b, 'mourning');
    applyRite(b, 'mourning');
    expect(b.rites).toEqual(['mourning']);
  });
});

describe('keepsakes', () => {
  it('each keepsake keys exactly the Awakened Oaths the pitch and waves 4 and 6 give it', () => {
    const keys = Object.values(SKILLS)
      .filter((s) => s.awakened)
      .map((s) => [s.id, s.awakened!.needs]);
    expect(keys).toEqual([
      ['gravediggers-arc', 'whetstone'],
      ['coffin-nails', 'spare-nails'],
      ['hearse-wheel', 'spare-nails'],
      ['vigil-candles', 'tallow'],
      ['passing-bell', 'tallow'],
      ['last-words', 'whetstone'],
      ['pallbearers', 'black-ribbon'],
      ['grasping-plot', 'tallow'],
      ['murder-of-ravens', 'black-ribbon'],
      ['fence-line', 'tallow'],
      ['censer', 'whetstone'],
      ['restless-hound', 'black-ribbon'],
    ]);
    expect(Object.keys(KEEPSAKES)).toHaveLength(4);
  });
});

describe('deal printout', () => {
  it('prints a 24-level night', () => {
    const lines = printNight('1', 24);
    expect(lines.length).toBeGreaterThan(24 * 4);
    expect(lines.at(-1)).toMatch(/^End: /);
  });
});

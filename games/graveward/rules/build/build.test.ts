import { describe, expect, it } from 'vitest';
import doc from '../../../../docs/design/build-design.md?raw';
import { cardText } from '../../content/cards';
import { GEAR, GEAR_IDS, isGearId } from '../../content/gear';
import { KEEPSAKES } from '../../content/keepsakes';
import { RITES } from '../../content/rites';
import { chains, maxRank, SKILLS } from '../../content/skills';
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
  cardFamily,
  computeModifiers,
  computeModifiersInto,
  createBuild,
  dealCards,
  dealRites,
  emptyModifiers,
  endlessMultiplier,
  IRON_STARTERS,
  rerollCards,
  rollReliquary,
  SKILL_SLOTS,
  salvageReliquary,
  vowReady,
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
        expect(b.skills.length).toBeLessThan(SKILL_SLOTS);
        expect(c.id).toBe(`skill:${id}`);
        if (id === 'ossuary-choir') expect(vowReady(b)).toBe(true);
        else expect(SKILLS[id].special).toBeNull();
        if (owned.has('funeral-march')) expect(['passing-bell', 'pallbearers']).not.toContain(id);
        const expected = b.skills
          .filter(
            (s) =>
              chains(id, s.id) ||
              (id === 'ossuary-choir' && SKILLS[s.id].school === 'candle') ||
              (s.id === 'ossuary-choir' && SKILLS[id].school === 'candle'),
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
  expect(b.skills.length).toBeLessThanOrEqual(6);
  expect(b.keepsakes.length).toBeLessThanOrEqual(4);
  expect(new Set(b.skills.map((s) => s.id)).size).toBe(b.skills.length);
  for (const s of b.skills) {
    expect(s.rank).toBeGreaterThanOrEqual(1);
    expect(s.rank).toBeLessThanOrEqual(maxRank(s.id));
    if (s.rank === 6 && s.id !== 'funeral-march') expect(s.oath).not.toBeNull();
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
      const next = rerollCards(b, hand, level, cards);
      if (before > 0) {
        expect(b.rerolls).toBe(before - 1);
        hand = next!;
        checkHand(b, hand);
      } else expect(next).toBeNull();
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
        hand = next!;
        checkHand(b, hand);
        expect(hand.map((c) => c.id)).not.toContain(target.id);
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
        if (player.chance(0.2)) salvageReliquary(b);
        else applyGear(b, player.pick(items));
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
  });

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
      if (b.skills.length === 6) full++;
    }
    expect(oaths).toBeGreaterThan(100);
    expect(keeps).toBeGreaterThan(100);
    expect(full).toBeGreaterThan(50);
  });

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
        if (['hearse-wheel', 'pallbearers', 'murder-of-ravens'].includes(c.skill!)) chained++;
        if (['gravediggers-arc', 'passing-bell', 'last-words'].includes(c.skill!)) plain++;
      }
    }
    expect(chained / plain).toBeGreaterThan(1.25);
    expect(chained / plain).toBeLessThan(1.8);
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
  it('spends two rerolls, then refuses; salvage refunds one', () => {
    const b = createBuild('warden', createRandom(1));
    const rng = createRandom(2);
    let hand = dealCards(b, 2, rng);
    hand = rerollCards(b, hand, 2, rng)!;
    hand = rerollCards(b, hand, 2, rng)!;
    expect(b.rerolls).toBe(0);
    expect(rerollCards(b, hand, 2, rng)).toBeNull();
    salvageReliquary(b);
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

  it('deals Ossuary Choir once two Bone skills reach rank 6, while a slot is free', () => {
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
    expect(cardText(choir, b).kicker).toBe('Vow · Earned tonight');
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
        const req = GEAR[id as keyof typeof GEAR].requires;
        expect(req.length === 0 || b.skills.some((s) => req.includes(s.id))).toBe(true);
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
    // Five usable items left: long-spade (empty + touches), rosary (empty), mourning plate,
    // epitaph mask is unusable, tread. Long Spade should lead.
    expect(touch).toBeGreaterThan(1300);
    expect(emptySlot).toBeGreaterThan(1000);
  });

  it('applyGear replaces the slot and ignores unknown ids', () => {
    const b = build();
    applyGear(b, 'long-spade');
    applyGear(b, 'nailers-hammer');
    applyGear(b, 'not-an-item');
    expect(b.gear).toEqual({ weapon: 'nailers-hammer' });
  });

  it('has ten items, two per slot, each raising its own flag', () => {
    expect(GEAR_IDS).toHaveLength(10);
    const per: Record<string, number> = {};
    for (const id of GEAR_IDS) {
      per[GEAR[id].slot] = (per[GEAR[id].slot] ?? 0) + 1;
      expect(GEAR[id].flag).toBe(id);
      expect(GEAR[id].id).toBe(id);
    }
    expect(per).toEqual({ weapon: 2, helm: 2, armor: 2, boots: 2, relic: 2 });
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
  it('offers all three at dusk; a rite is taken once', () => {
    expect(dealRites(createRandom(1))).toEqual(['salt', 'open-gate', 'mourning']);
    const b = build();
    applyRite(b, 'mourning');
    applyRite(b, 'mourning');
    expect(b.rites).toEqual(['mourning']);
  });
});

describe('keepsakes', () => {
  it('each keepsake keys exactly the Awakened Oaths the pitch gives it', () => {
    const keys = Object.values(SKILLS)
      .filter((s) => s.awakened)
      .map((s) => [s.id, s.awakened!.needs]);
    expect(keys).toEqual([
      ['gravediggers-arc', 'whetstone'],
      ['vigil-candles', 'tallow'],
      ['pallbearers', 'black-ribbon'],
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

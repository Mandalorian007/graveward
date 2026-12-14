// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Card, Choice, RunHud, RunResult } from '../rules/types';
import { dawnPanel, digitIndex, endPanel, levelUpPanel, reliquaryPanel, ritePanel } from './panels';

const CARDS: Card[] = [
  { id: 'skill:hearse-wheel', kind: 'skill', skill: 'hearse-wheel', chainsWith: ['coffin-nails'] },
  { id: 'skill:vigil-candles', kind: 'skill', skill: 'vigil-candles', chainsWith: [] },
  { id: 'keep:tallow', kind: 'keepsake', keepsake: 'tallow', chainsWith: [] },
];

function hud(over: Partial<RunHud> = {}): RunHud {
  return {
    time: 100,
    dawnAt: 600,
    level: 4,
    xp01: 0.5,
    kills: 10,
    hp01: 1,
    guard01: 1,
    slots: [{ id: 'coffin-nails', rank: 2, oath: null, cooldown01: 0 }],
    keepsakes: [],
    gear: { helm: 'veiled-helm' },
    rites: [],
    rerolls: 2,
    banishes: 1,
    boss: null,
    ...over,
  };
}

function levelUp(h: RunHud) {
  const pick = vi.fn<(c: Choice) => void>();
  const view = levelUpPanel(document, { cards: CARDS, hud: h, intro: true, pick });
  return { pick, view, el: view.element };
}

describe('digitIndex', () => {
  it('maps number keys to zero-based indices', () => {
    expect(digitIndex('Digit1')).toBe(0);
    expect(digitIndex('Numpad3')).toBe(2);
    expect(digitIndex('KeyA')).toBe(-1);
  });
});

describe('level-up panel', () => {
  it('renders leaves and uses lines with state chips, and the gold chain line', () => {
    const { el } = levelUp(hud());
    const cards = el.querySelectorAll('.gw-card');
    expect(cards).toHaveLength(3);
    const wheel = cards[0]!;
    expect(wheel.textContent).toContain('Leaves');
    expect(wheel.textContent).toContain('nothing');
    expect(wheel.querySelector('.gw-state[data-state="pinned"]')).not.toBeNull();
    expect(wheel.querySelector('.gw-chain')?.textContent).toMatch(/^With your Coffin Nails: /);
    // The chip that chains is lit, and says which of your skills is on the other end.
    const lit = wheel.querySelector('.gw-state[data-state="pinned"]')!;
    expect(lit.hasAttribute('data-lit')).toBe(true);
    expect(wheel.querySelector('.gw-with')?.textContent).toBe('from your Coffin Nails');
    expect(el.querySelector('.gw-goldkey')?.textContent).toBe('Gold');
    const candles = cards[1]!;
    expect(candles.querySelector('.gw-chain')).toBeNull();
    expect(candles.querySelector('.gw-state[data-lit]')).toBeNull();
    expect(candles.querySelector('.gw-with')).toBeNull();
    expect(candles.querySelector('.gw-state[data-state="candlelight"]')).not.toBeNull();
    expect(candles.querySelector('.gw-state[data-state="grave"]')?.textContent).toBe(
      'Fresh graves',
    );
    // Keepsakes show no state lines but say what they lift.
    const tallow = cards[2]!;
    expect(tallow.querySelector('.gw-states')).toBeNull();
    expect(el.textContent).toContain('Level up');
  });

  it('picks with 1, 2 and 3', () => {
    const { pick, view } = levelUp(hud());
    expect(view.key('Digit2')).toBe(true);
    expect(pick).toHaveBeenCalledWith({ kind: 'card', cardId: 'skill:vigil-candles' });
    view.key('Numpad3');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'card', cardId: 'keep:tallow' });
    expect(view.key('Digit4')).toBe(false);
  });

  it('picks by click', () => {
    const { pick, el } = levelUp(hud());
    (el.querySelectorAll('.gw-card')[0] as HTMLElement).click();
    expect(pick).toHaveBeenCalledWith({ kind: 'card', cardId: 'skill:hearse-wheel' });
  });

  it('shows reroll and banish counts and uses them', () => {
    const { pick, view, el } = levelUp(hud({ rerolls: 2, banishes: 1 }));
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.gw-actions .gw-btn')];
    expect(buttons[0]!.querySelector('.gw-count')?.textContent).toBe('2 left');
    expect(buttons[1]!.querySelector('.gw-count')?.textContent).toBe('1 left');
    view.key('KeyR');
    expect(pick).toHaveBeenCalledWith({ kind: 'reroll' });
    view.key('KeyB');
    expect(el.dataset.banish).toBe('');
    view.key('Digit1');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'banish', cardId: 'skill:hearse-wheel' });
  });

  it('Esc leaves banish mode', () => {
    const { pick, view, el } = levelUp(hud());
    view.key('KeyB');
    expect(view.key('Escape')).toBe(true);
    expect(el.dataset.banish).toBeUndefined();
    view.key('Digit1');
    expect(pick).toHaveBeenCalledWith({ kind: 'card', cardId: 'skill:hearse-wheel' });
  });

  it('disables reroll and banish at zero', () => {
    const { pick, view, el } = levelUp(hud({ rerolls: 0, banishes: 0 }));
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.gw-actions .gw-btn')];
    expect(buttons.every((b) => b.disabled)).toBe(true);
    expect(buttons[0]!.querySelector('.gw-count')?.textContent).toBe('0 left');
    // R and B are still ours at zero: they must not fall through to the game or the browser.
    expect(view.key('KeyR')).toBe(true);
    expect(view.key('KeyB')).toBe(true);
    expect(el.dataset.banish).toBeUndefined();
    view.key('Digit1');
    expect(pick).toHaveBeenCalledTimes(1);
    expect(pick).toHaveBeenCalledWith({ kind: 'card', cardId: 'skill:hearse-wheel' });
  });

  it('takes explicit counts over the HUD model', () => {
    const pick = vi.fn();
    const view = levelUpPanel(document, {
      cards: CARDS,
      hud: hud({ rerolls: 2 }),
      rerolls: 1,
      banishes: 0,
      intro: false,
      pick,
    });
    expect(view.element.querySelector('.gw-count')?.textContent).toBe('1 left');
    expect(view.element.dataset.intro).toBeUndefined();
  });

  it('lights "for your" on a card that leaves what your skill uses', () => {
    const pick = vi.fn();
    const view = levelUpPanel(document, {
      cards: [{ id: 'skill:coffin-nails', kind: 'skill', skill: 'coffin-nails', chainsWith: [] }],
      hud: hud({ slots: [{ id: 'hearse-wheel', rank: 1, oath: null, cooldown01: 0 }] }),
      intro: false,
      pick,
    });
    const card = view.element.querySelector('.gw-card')!;
    expect(card.querySelector('.gw-state[data-state="pinned"]')?.hasAttribute('data-lit')).toBe(
      true,
    );
    expect(card.querySelector('.gw-with')?.textContent).toBe('for your Hearse Wheel');
  });

  it('says nothing about gold when no card chains', () => {
    const pick = vi.fn();
    const view = levelUpPanel(document, {
      cards: [CARDS[1]!],
      hud: hud({ slots: [] }),
      intro: false,
      pick,
    });
    expect(view.element.querySelector('.gw-goldkey')).toBeNull();
  });

  it('will not banish a rank or an Oath, and says so', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const rank: Card = {
      id: 'rank:coffin-nails:3',
      kind: 'rank',
      skill: 'coffin-nails',
      rank: 3,
      chainsWith: [],
    };
    const view = levelUpPanel(document, {
      cards: [rank, CARDS[1]!],
      hud: hud(),
      intro: false,
      pick,
    });
    const cards = view.element.querySelectorAll<HTMLElement>('.gw-card');
    expect(cards[0]!.hasAttribute('data-nobanish')).toBe(true);
    expect(cards[0]!.querySelector('.gw-banished')?.textContent).toBe('Cannot be banished');
    expect(cards[1]!.hasAttribute('data-nobanish')).toBe(false);
    view.key('KeyB');
    expect(view.element.dataset.banish).toBe('');
    expect(view.key('Digit1')).toBe(true);
    cards[0]!.click();
    expect(pick).not.toHaveBeenCalled();
    view.key('Digit2');
    expect(pick).toHaveBeenCalledWith({ kind: 'banish', cardId: 'skill:vigil-candles' });
  });

  it('disables Banish when no card on offer can be banished', () => {
    const pick = vi.fn();
    const rank: Card = {
      id: 'rank:coffin-nails:3',
      kind: 'rank',
      skill: 'coffin-nails',
      rank: 3,
      chainsWith: [],
    };
    const view = levelUpPanel(document, { cards: [rank], hud: hud(), intro: false, pick });
    const banish = view.element.querySelectorAll<HTMLButtonElement>('.gw-actions .gw-btn')[1]!;
    expect(banish.disabled).toBe(true);
    view.key('KeyB');
    expect(view.element.dataset.banish).toBeUndefined();
  });
});

describe('reliquary panel', () => {
  it('compares with the slot, and picks gear, union and salvage', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = reliquaryPanel(document, {
      items: ['veiled-helm', 'bell-ringers-rope'],
      union: 'funeral-march',
      hud: hud({ gear: { helm: 'veiled-helm' } }),
      pick,
    });
    const items = view.element.querySelectorAll('.gw-item');
    expect(items[0]!.querySelector('.gw-compare')?.textContent).toContain(
      'Replaces your Veiled Helm',
    );
    expect(items[1]!.querySelector('.gw-compare')?.textContent).toBe('Fills your empty relic slot');
    expect(view.element.querySelector('.gw-union')?.textContent).toContain('Funeral March');
    view.key('Digit2');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'gear', gearId: 'bell-ringers-rope' });
    view.key('Digit3');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'union' });
    view.key('KeyS');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'salvage' });
  });

  it('has no union card without a union', () => {
    const pick = vi.fn();
    const view = reliquaryPanel(document, { items: ['a', 'b'], union: null, hud: null, pick });
    expect(view.element.querySelector('.gw-union')).toBeNull();
    expect(view.key('Digit3')).toBe(false);
    expect(view.element.textContent).toContain('A');
  });
});

describe('rite panel', () => {
  it('names three rites and picks one', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = ritePanel(document, { rites: ['salt', 'open-gate', 'mourning'], hud: null, pick });
    expect(view.element.querySelectorAll('.gw-card')).toHaveLength(3);
    expect(view.element.textContent).toContain('Rite of the Open Gate');
    // Each rite says the rule and then exactly what changes.
    expect(view.element.querySelectorAll('.gw-rule')).toHaveLength(3);
    expect(view.element.querySelector('.gw-detail')?.textContent?.length).toBeGreaterThan(0);
    view.key('Digit3');
    expect(pick).toHaveBeenCalledWith({ kind: 'rite', rite: 'mourning' });
  });
});

describe('dawn panel', () => {
  it('offers leave and stay with the next exit time', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = dawnPanel(document, { nextExitAt: 900, hud: null, pick });
    expect(view.element.textContent).toContain('15:00');
    view.key('KeyS');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'stay' });
    view.key('KeyL');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'leave' });
  });

  it('offers only leave at the last exit', () => {
    const pick = vi.fn();
    const view = dawnPanel(document, { nextExitAt: null, hud: null, pick });
    expect(view.element.querySelectorAll('.gw-btn')).toHaveLength(1);
    expect(view.key('KeyS')).toBe(false);
    expect(pick).not.toHaveBeenCalled();
  });
});

describe('end panel', () => {
  const result: RunResult = {
    won: false,
    time: 431,
    level: 14,
    kills: 1912,
    build: {
      classId: 'warden',
      skills: [{ id: 'coffin-nails', rank: 5, oath: null, endless: 0 }],
      keepsakes: [{ id: 'tallow', rank: 2 }],
      gear: { relic: 'bell-ringers-rope' },
      rites: ['salt'],
      rerolls: 0,
      banishes: 0,
      banished: [],
    },
    chainsSeen: ['nail-wheel'],
  };

  it('shows the result, the build and the chains found', () => {
    const view = endPanel(document, {
      result,
      chainNames: new Map([['nail-wheel', 'Nail and Wheel']]),
    });
    const t = view.element.textContent ?? '';
    expect(t).toContain('You fell');
    expect(t).toContain('07:11');
    expect(t).toContain('1912');
    expect(t).toContain('Coffin Nails');
    expect(t).toContain('Tallow');
    expect(t).toContain("Bell-Ringer's Rope");
    expect(t).toContain('Rite of Salt');
    expect(view.element.querySelector('.gw-chainlist')?.textContent).toBe('Nail and Wheel');
    expect(view.element.querySelectorAll('.gw-btn')).toHaveLength(0);
  });

  it('has again and title buttons when wired', () => {
    const onAgain = vi.fn();
    const onTitle = vi.fn();
    const view = endPanel(document, { result: { ...result, won: true }, onAgain, onTitle });
    expect(view.element.textContent).toContain('You saw the dawn');
    (view.focus as HTMLElement).click();
    expect(onAgain).toHaveBeenCalled();
    view.key('Escape');
    expect(onTitle).toHaveBeenCalled();
  });
});

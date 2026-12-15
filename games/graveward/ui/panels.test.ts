// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Card, Choice, RunHud, RunResult } from '../rules/types';
import {
  bestMatch,
  bestReason,
  bestWhy,
  dawnPanel,
  digitIndex,
  endPanel,
  fitCount,
  levelUpPanel,
  matchScore,
  padCode,
  reliquaryLede,
  reliquaryPanel,
  ritePanel,
} from './panels';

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
    chainsFired: 0,
    hp: 100,
    hpMax: 100,
    hp01: 1,
    guard01: 1,
    slots: [{ id: 'coffin-nails', rank: 2, oath: null, endless: 0, cooldown01: 0 }],
    keepsakes: [],
    gear: { helm: 'veiled-helm' },
    rites: [],
    rerolls: 2,
    banishes: 1,
    canReroll: true,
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
    expect(wheel.querySelector('.gw-chain-text')?.textContent).toMatch(/^With your Coffin Nails: /);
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
      hud: hud({ slots: [{ id: 'hearse-wheel', rank: 1, oath: null, endless: 0, cooldown01: 0 }] }),
      intro: false,
      pick,
    });
    const card = view.element.querySelector('.gw-card')!;
    expect(card.querySelector('.gw-state[data-state="pinned"]')?.hasAttribute('data-lit')).toBe(
      true,
    );
    expect(card.querySelector('.gw-with')?.textContent).toBe('for your Hearse Wheel');
  });

  it('puts gold on one card only, the best fit, and says why in words', () => {
    const pick = vi.fn();
    const slot = (id: 'coffin-nails' | 'passing-bell' | 'pallbearers' | 'gravediggers-arc') => ({
      id,
      rank: 1,
      oath: null,
      endless: 0,
      cooldown01: 0,
    });
    const view = levelUpPanel(document, {
      cards: [
        CARDS[0]!,
        { id: 'skill:vigil-candles', kind: 'skill', skill: 'vigil-candles', chainsWith: [] },
        { id: 'skill:fence-line', kind: 'skill', skill: 'fence-line', chainsWith: [] },
      ],
      hud: hud({
        slots: [
          slot('coffin-nails'),
          slot('passing-bell'),
          slot('pallbearers'),
          slot('gravediggers-arc'),
        ],
      }),
      intro: false,
      pick,
    });
    const cards = [...view.element.querySelectorAll<HTMLElement>('.gw-card')];
    const gold = cards.filter((c) => c.hasAttribute('data-chain'));
    expect(gold).toHaveLength(1);
    expect(gold[0]).toBe(cards[1]);
    expect(cards[1]!.querySelector('.gw-why')?.textContent).toBe(
      'Best fit: works with 3 of your skills.',
    );
    // The other card that fits keeps its line, in plain colours, and no "why".
    expect(cards[0]!.hasAttribute('data-match')).toBe(true);
    expect(cards[0]!.querySelector('.gw-why')).toBeNull();
    expect(cards[0]!.querySelector('.gw-chain-text')?.textContent).toMatch(/^With your Coffin/);
  });

  it('scores fits: more of your skills named first, then a new skill over a rank', () => {
    const t = (chainLine: string | null) => ({ chainLine }) as Parameters<typeof matchScore>[1];
    const owned = ['Coffin Nails', 'Passing Bell', 'Pallbearers'];
    const skill: Card = { id: 'a', kind: 'skill', skill: 'censer', chainsWith: [] };
    const keep: Card = { id: 'b', kind: 'keepsake', keepsake: 'tallow', chainsWith: [] };
    const one = t('With your Coffin Nails: more.');
    const three = t('Works with your Coffin Nails, Passing Bell and Pallbearers.');
    expect(fitCount(skill, t(null), owned)).toBe(0);
    expect(fitCount(skill, three, owned)).toBe(3);
    expect(matchScore(skill, one, owned)).toBeGreaterThan(matchScore(keep, one, owned));
    expect(matchScore(keep, three, owned)).toBeGreaterThan(matchScore(skill, one, owned));
    expect(bestMatch([keep, skill], [one, one], owned)).toBe(1);
    expect(bestMatch([keep, keep], [one, one], owned)).toBe(0);
    expect(bestMatch([keep], [t(null)], owned)).toBe(-1);
    expect(bestWhy(1)).toBe('Best fit for your skills.');
    expect(bestWhy(3)).toBe('Best fit: works with 3 of your skills.');
  });

  it('leans gold to the skill the night began with, and says so truly', () => {
    const slot = (id: 'hearse-wheel' | 'pallbearers' | 'murder-of-ravens') => ({
      id,
      rank: 2,
      oath: null,
      endless: 0,
      cooldown01: 0,
    });
    const view = levelUpPanel(document, {
      cards: [
        {
          id: 'skill:vigil-candles',
          kind: 'skill',
          skill: 'vigil-candles',
          chainsWith: ['pallbearers'],
        },
        { id: 'rank:hearse-wheel:3', kind: 'rank', skill: 'hearse-wheel', rank: 3, chainsWith: [] },
        { id: 'keep:tallow', kind: 'keepsake', keepsake: 'tallow', chainsWith: [] },
      ],
      // The Warden began with Hearse Wheel and has one skill that Vigil Candles works with.
      hud: hud({ slots: [slot('hearse-wheel'), slot('pallbearers'), slot('murder-of-ravens')] }),
      intro: false,
      pick: vi.fn(),
    });
    const cards = [...view.element.querySelectorAll<HTMLElement>('.gw-card')];
    const gold = cards.filter((c) => c.hasAttribute('data-chain'));
    expect(gold).toHaveLength(1);
    expect(gold[0]).toBe(cards[1]);
    expect(cards[1]!.querySelector('.gw-why')?.textContent).toBe(
      'Best fit: grows Hearse Wheel, the skill you began with.',
    );
  });

  it('scores the class pull: own ranks, then cards that work with the first skill', () => {
    const t = (chainLine: string | null) => ({ chainLine }) as Parameters<typeof matchScore>[1];
    const owned = ['Hearse Wheel', 'Pallbearers', 'Grasping Plot'];
    const own: Card = { id: 'r', kind: 'rank', skill: 'hearse-wheel', rank: 3, chainsWith: [] };
    const bone: Card = { id: 'b', kind: 'skill', skill: 'murder-of-ravens', chainsWith: [] };
    const iron: Card = { id: 'i', kind: 'skill', skill: 'coffin-nails', chainsWith: [] };
    const two = t('Works with your Pallbearers and Grasping Plot.');
    const withStart = t('Works with your Hearse Wheel and Pallbearers.');
    const one = t('Works with your Pallbearers.');
    // A rank of the first skill beats a new skill that works with one other; two others win.
    expect(matchScore(own, t(null), owned, 'hearse-wheel')).toBeGreaterThan(
      matchScore(bone, one, owned, 'hearse-wheel'),
    );
    expect(matchScore(bone, two, owned, 'hearse-wheel')).toBeGreaterThan(
      matchScore(own, t(null), owned, 'hearse-wheel'),
    );
    expect(matchScore(iron, withStart, owned, 'hearse-wheel')).toBeGreaterThan(
      matchScore(bone, two, owned, 'hearse-wheel'),
    );
    // Without a start, a rank that names nothing is not a fit.
    expect(matchScore(own, t(null), owned)).toBe(0);
    expect(bestReason(iron, withStart, owned, 'hearse-wheel')).toBe(
      'Best fit: works with Hearse Wheel, your first skill, and 1 more.',
    );
    expect(bestReason(bone, two, owned, 'hearse-wheel')).toBe(
      'Best fit: works with 2 of your skills.',
    );
  });

  it('says salvage only when a piece on offer would push one off', () => {
    expect(reliquaryLede(['veiled-helm'], {}, false)).toBe('Choose one to wear.');
    expect(reliquaryLede(['veiled-helm'], { helm: 'veiled-helm' }, false)).toBe(
      'Choose one to wear.',
    );
    expect(reliquaryLede(['veiled-helm'], {}, true)).toBe('Choose one.');
    expect(reliquaryLede(['veiled-helm'], { helm: 'deathwatch-helm' }, false)).toBe(
      'Choose one to wear. A piece you take off is salvaged for a reroll.',
    );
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
  it('says the whole trade on each piece, and picks gear or the union', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = reliquaryPanel(document, {
      items: ['epitaph-mask', 'bell-ringers-rope'],
      union: 'funeral-march',
      hud: hud({ gear: { helm: 'veiled-helm' } }),
      pick,
    });
    const items = view.element.querySelectorAll('.gw-item');
    const lose = items[0]!.querySelector('[data-trade="lose"]')!;
    expect(lose.textContent).toContain('You give up');
    expect(lose.textContent).toContain('Veiled Helm');
    expect(lose.textContent).toContain('Salvaged: +1 reroll');
    expect(items[0]!.querySelector('[data-trade="gain"]')?.textContent).toContain('You gain');
    expect(items[0]!.getAttribute('aria-label')).toContain('You give up Veiled Helm');
    expect(items[1]!.querySelector('[data-trade="free"]')?.textContent).toContain(
      'Nothing: your relic slot is empty',
    );
    expect(view.element.querySelector('.gw-union')?.textContent).toContain('Funeral March');
    view.key('Digit2');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'gear', gearId: 'bell-ringers-rope' });
    view.key('Digit3');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'union' });
  });

  it('cannot be left without a piece: no Salvage, no skip, no key that closes it', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = reliquaryPanel(document, {
      items: ['epitaph-mask', 'bell-ringers-rope'],
      union: null,
      hud: hud(),
      pick,
    });
    expect(view.element.querySelector('.gw-union')).toBeNull();
    // The only buttons are the pieces themselves.
    const buttons = [...view.element.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    expect(buttons.every((b) => b.classList.contains('gw-item'))).toBe(true);
    expect(view.element.textContent).not.toMatch(/skip|leave|close|take nothing/i);
    for (const code of [
      'Escape',
      'Digit3',
      'Digit4',
      'KeyR',
      'KeyB',
      'KeyS',
      'PadX',
      'PadY',
      'Backspace',
    ]) {
      expect(view.key(code)).toBe(false);
    }
    expect(pick).not.toHaveBeenCalled();
  });

  it('warns when a piece does nothing for this build', () => {
    const view = reliquaryPanel(document, {
      items: ['bell-ringers-rope', 'rosary-of-teeth'],
      union: null,
      hud: hud(),
      pick: vi.fn(),
    });
    expect(view.element.querySelector('.gw-trade-warn')?.textContent).toMatch(
      /^Does nothing until you own /,
    );
  });

  it("says each piece's own price under what you give up", () => {
    const view = reliquaryPanel(document, {
      items: ['coffin-lid-plate', 'deathwatch-helm'],
      union: null,
      hud: hud({ gear: { helm: 'veiled-helm' } }),
      pick: vi.fn(),
    });
    const [lid, watch] = [...view.element.querySelectorAll('.gw-item')];
    // An empty slot still costs what the piece costs.
    const free = lid!.querySelector('[data-trade="lose"]')!;
    expect(free.querySelector('.gw-trade-cost')?.textContent).toBe('You have 15% less life.');
    expect(free.textContent).toContain('Your armor slot is empty.');
    expect(lid!.getAttribute('aria-label')).toContain('You give up: You have 15% less life.');
    // Over a worn piece: the price first, then the piece it pushes off.
    const lose = watch!.querySelector('[data-trade="lose"]')!;
    expect(lose.querySelector('.gw-trade-cost')?.textContent).toBe(
      'The Named hit you a quarter harder.',
    );
    expect(lose.textContent).toContain('Veiled Helm');
  });

  it('names in gold the skills you own that a piece works with', () => {
    const view = reliquaryPanel(document, {
      items: ['long-spade', 'coffin-lid-plate'],
      union: null,
      hud: hud({
        slots: [{ id: 'gravediggers-arc', rank: 1, oath: null, endless: 0, cooldown01: 0 }],
      }),
      pick: vi.fn(),
    });
    const [spade, lid] = [...view.element.querySelectorAll('.gw-item')];
    const line = spade!.querySelector('.gw-trade-with');
    expect(line?.textContent).toBe("Works with your Gravedigger's Arc");
    expect(line?.querySelector('.gw-mine svg')).not.toBeNull();
    expect(spade!.getAttribute('aria-label')).toContain("Works with your Gravedigger's Arc.");
    expect(lid!.querySelector('.gw-trade-with')).toBeNull();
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
    // The first rite is the dusk step, and each card says what kind of night it makes.
    expect(view.element.hasAttribute('data-dusk')).toBe(true);
    expect(view.element.textContent).toContain('Dusk');
    expect(view.element.querySelectorAll('.gw-feel')).toHaveLength(3);
    view.key('Digit3');
    expect(pick).toHaveBeenCalledWith({ kind: 'rite', rite: 'mourning' });
  });
});

describe('dawn panel', () => {
  it('offers leave and stay with the next exit time', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = dawnPanel(document, { nextExitAt: 900, hud: null, pick });
    expect(view.element.textContent).toContain('15:00');
    // No move key (W A S D) and no letter answers it: 1 leaves, 2 stays.
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyL']) expect(view.key(code)).toBe(false);
    expect(pick).not.toHaveBeenCalled();
    view.key('Digit2');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'stay' });
    view.key('Digit1');
    expect(pick).toHaveBeenLastCalledWith({ kind: 'leave' });
    // On a pad: A leaves (the lit button), Y stays. B on a keyboard is not Y: it does nothing.
    const before = pick.mock.calls.length;
    expect(view.key('KeyB')).toBe(false);
    expect(view.key('KeyR')).toBe(false);
    expect(pick.mock.calls.length).toBe(before);
    expect(padCode('KeyB', true)).toBe('KeyB');
    expect(padCode('KeyB', false)).toBe('PadY');
    expect(padCode('KeyR', false)).toBe('PadX');
    view.key(padCode('KeyB', false));
    expect(pick).toHaveBeenLastCalledWith({ kind: 'stay' });
    const pads = [...view.element.querySelectorAll<HTMLElement>('.gw-key')].map(
      (k) => k.dataset.pad,
    );
    expect(pads).toEqual(['A', 'Y']);
  });

  it('offers only leave at the last exit', () => {
    const pick = vi.fn();
    const view = dawnPanel(document, { nextExitAt: null, hud: null, pick });
    expect(view.element.querySelectorAll('.gw-btn')).toHaveLength(1);
    expect(view.key('KeyS')).toBe(false);
    expect(pick).not.toHaveBeenCalled();
  });
});

describe('level-up edge hands', () => {
  const ENDLESS: Card = {
    id: 'endless:coffin-nails',
    kind: 'endless',
    skill: 'coffin-nails',
    chainsWith: [],
  };
  const VOW: Card = {
    id: 'skill:ossuary-choir',
    kind: 'skill',
    skill: 'ossuary-choir',
    chainsWith: [],
  };

  it('greys Reroll with a reason when the hand cannot change', () => {
    const pick = vi.fn<(c: Choice) => void>();
    const view = levelUpPanel(document, {
      cards: [ENDLESS],
      hud: hud({ canReroll: false }),
      intro: false,
      pick,
    });
    const reroll = view.element.querySelector<HTMLButtonElement>('.gw-actions .gw-btn')!;
    expect(reroll.disabled).toBe(true);
    expect(reroll.textContent).toContain('No other cards to deal');
    expect(reroll.getAttribute('aria-label')).toBe('Reroll: no other cards to deal. 2 left');
    expect(view.key('KeyR')).toBe(true);
    expect(pick).not.toHaveBeenCalled();
    // One card: the words and the key hint say so.
    expect(view.element.querySelector('.gw-cards')!.getAttribute('data-count')).toBe('1');
    expect(view.element.querySelector('.gw-lede')!.textContent).toContain('One card is left');
    expect(view.element.querySelector('.gw-hint')!.textContent).toContain('Press 1, or tap');
    expect(view.key('Digit2')).toBe(false);
    view.key('Digit1');
    expect(pick).toHaveBeenCalledWith({ kind: 'card', cardId: 'endless:coffin-nails' });
  });

  it('says "none left" when the rerolls are spent, whatever the hand', () => {
    const view = levelUpPanel(document, {
      cards: CARDS,
      hud: hud({ rerolls: 0, canReroll: false }),
      intro: false,
      pick: vi.fn(),
    });
    const reroll = view.element.querySelector<HTMLButtonElement>('.gw-actions .gw-btn')!;
    expect(reroll.disabled).toBe(true);
    expect(reroll.textContent).toContain('0 left');
  });

  it('shows the vow card as one that takes no slot, and an endless rank', () => {
    const view = levelUpPanel(document, {
      cards: [VOW, ENDLESS],
      hud: hud(),
      intro: false,
      pick: vi.fn(),
    });
    const [vow, endless] = [...view.element.querySelectorAll<HTMLElement>('.gw-card')];
    expect(vow!.dataset.kind).toBe('vow');
    expect(vow!.textContent).toContain('Vow earned · Takes no skill slot');
    expect(vow!.textContent).toContain('Ossuary Choir');
    expect(endless!.dataset.kind).toBe('endless');
    expect(endless!.textContent).toContain('Endless rank 1');
    expect(endless!.querySelector('.gw-pips')).toBeNull();
    expect(view.element.querySelector('.gw-lede')!.textContent).toContain('Two cards are left');
    // The rules decide what can be banished: an endless rank cannot.
    expect(endless!.hasAttribute('data-nobanish')).toBe(true);
  });
});

describe('end panel', () => {
  const result: RunResult = {
    won: false,
    time: 431,
    dawnAt: 600,
    death: { by: 'grave-knight', attack: 'cleave', text: "A Grave Knight's cleave" },
    level: 14,
    kills: 1912,
    chainsFired: 808,
    build: {
      classId: 'warden',
      skills: [
        { id: 'coffin-nails', rank: 5, oath: null, endless: 0 },
        { id: 'pallbearers', rank: 6, oath: 'oath', endless: 2 },
        { id: 'ossuary-choir', rank: 1, oath: null, endless: 0 },
      ],
      keepsakes: [{ id: 'tallow', rank: 2 }],
      gear: { relic: 'bell-ringers-rope' },
      rites: ['salt'],
      rerolls: 0,
      banishes: 0,
      banished: [],
    },
    chainsSeen: ['nailed-and-broken', 'nail-wheel'],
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
    // Names come from the chain table, with the mark of the state; an unknown id falls back.
    const pills = view.element.querySelectorAll('.gw-chainlist > span');
    expect(pills[0]!.textContent).toBe('Nailed and broken');
    expect(pills[0]!.querySelector('svg')).not.toBeNull();
    expect(pills[1]!.textContent).toBe('Nail and Wheel');
    expect(view.element.querySelectorAll('.gw-btn')).toHaveLength(0);
  });

  it('counts chains two ways and names each: how many fired, how many kinds were found', () => {
    const view = endPanel(document, { result });
    const stats = [...view.element.querySelectorAll('.gw-stat')].map((s) => s.textContent);
    expect(stats).toContain('808Chains fired');
    expect(stats.some((s) => /^2 of \d+Kinds found$/.test(s ?? ''))).toBe(true);
  });

  it('says what killed you and how far dawn was', () => {
    const t = endPanel(document, { result }).element.textContent ?? '';
    expect(t).toContain("A Grave Knight's cleave killed you.");
    expect(t).toContain('Dawn was 02:49 away.');
    expect(t).toContain('Step out of the shape');
    const touch = endPanel(document, {
      result: {
        ...result,
        time: 652,
        death: { by: 'shambler', attack: 'touch', text: 'A Shambler' },
      },
    });
    expect(touch.element.textContent).toContain('A Shambler killed you.');
    expect(touch.element.textContent).toContain('You held on 00:52 past dawn.');
    expect(touch.element.querySelector('.gw-tip')).toBeNull();
  });

  it('tells a win and a given-up night apart from a fall', () => {
    const { death: _d, ...alive } = result;
    const won = endPanel(document, { result: { ...alive, won: true, time: 683 } });
    expect(won.element.textContent).toContain('You saw the dawn');
    expect(won.element.textContent).toContain('You stayed 01:23 past dawn.');
    const gone = endPanel(document, { result: alive });
    expect(gone.element.textContent).toContain('You left the yard');
    expect(gone.element.textContent).toContain('You gave up the night.');
    expect(gone.element.textContent).not.toContain('killed you');
    // The shell knows a give-up for certain, even when a blow landed on the same tick.
    expect(endPanel(document, { result, gaveUp: true }).element.textContent).toContain(
      'You gave up the night.',
    );
    const given = endPanel(document, { result, gaveUp: true });
    expect(given.element.textContent).not.toContain('killed you');
    expect(given.element.dataset.gaveUp).toBe('true');
  });

  it('says which bests the night beat, in one line, and nothing when it beat none', () => {
    const view = endPanel(document, { result, newBests: ['time', 'kills'] });
    expect(view.element.querySelector('.gw-best')!.textContent).toBe(
      'New best: longest night, most slain.',
    );
    expect(
      endPanel(document, { result, newBests: [] }).element.querySelector('.gw-best'),
    ).toBeNull();
    expect(endPanel(document, { result }).element.querySelector('.gw-best')).toBeNull();
  });

  it('lists the vow as a vow, a union as a union, and endless ranks', () => {
    const view = endPanel(document, {
      result: {
        ...result,
        build: {
          ...result.build,
          skills: [
            ...result.build.skills,
            { id: 'funeral-march', rank: 1, oath: null, endless: 0 },
          ],
        },
      },
    });
    const rows = [...view.element.querySelectorAll('.gw-entry')].map((e) => e.textContent);
    expect(rows).toContain('Pallbearers · Honor Guard · endless 2');
    expect(rows).toContain('Ossuary Choir · vow · rank 1');
    expect(rows).toContain('Funeral March · union · rank 1');
    expect(view.element.querySelectorAll('.gw-entry[data-vow]')).toHaveLength(1);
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

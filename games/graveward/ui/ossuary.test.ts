// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CLASSES } from '../content/classes';
import { OSSUARY } from '../content/ossuary';
import { emptyOssuary, type OssuaryState } from '../rules/ossuary';
import { STATE_COLOR } from '../rules/types';
import { endPanel } from './index';
import { titlePanel } from './menus';
import { carryLine, nicheChange, nicheStatus, ossuaryPanel } from './ossuary';

function open(start: Partial<OssuaryState> = {}) {
  let state: OssuaryState = { ...emptyOssuary(), ...start };
  const onBack = vi.fn();
  const view = ossuaryPanel({
    state,
    onChange: (next) => {
      state = next;
    },
    onBack,
  });
  document.body.replaceChildren(view.element);
  const niche = (id: string) =>
    view.element.querySelector<HTMLButtonElement>(`[data-niche="${id}"].gw-oss-niche`)!;
  const purse = () => view.element.querySelector('[data-ossuary-purse] b')!.textContent;
  return { view, niche, purse, onBack, state: () => state };
}

describe('the Ossuary panel', () => {
  it('shows every niche on four shelves, with what is open and what is not', () => {
    const t = open({ remembrance: 25 });
    expect(t.view.element.querySelectorAll('.gw-oss-niche').length).toBe(OSSUARY.length);
    expect(t.view.element.querySelectorAll('.gw-oss-shelf').length).toBe(4);
    expect(t.view.element.querySelectorAll('.gw-oss-shelf[data-open]').length).toBe(1);
    expect(t.purse()).toBe('25');
    expect(t.niche('iron-hand').dataset.state).toBe('ok');
    expect(t.niche('reroll-1').dataset.state).toBe('poor');
    expect(t.niche('banish-1').dataset.state).toBe('locked');
    expect(t.view.element.textContent).toContain('Opens when you hold 3 niches (3 more)');
    // First focus is something you can buy.
    expect((t.view.focus as HTMLElement).dataset.niche).toBe('iron-hand');
  });

  it('buying takes the price, marks the niche yours and tells the save', () => {
    const t = open({ remembrance: 60 });
    t.niche('iron-hand').click();
    expect(t.state()).toMatchObject({ remembrance: 40, owned: ['iron-hand'] });
    expect(t.purse()).toBe('40');
    expect(t.niche('iron-hand').dataset.state).toBe('owned');
    expect(t.niche('iron-hand').textContent).toContain('Yours');
    // The choice it opened is there at once.
    const chip = t.view.element.querySelector<HTMLButtonElement>(
      '[data-carry="skill:coffin-nails"]',
    )!;
    chip.click();
    expect(t.state().startSkill).toBe('coffin-nails');
    expect(t.view.element.querySelector('[data-ossuary-next]')!.textContent).toContain(
      'Coffin Nails',
    );
  });

  it('a niche you cannot afford is not bought, and says how much more it takes', () => {
    const t = open({ remembrance: 12 });
    t.niche('reroll-1').click();
    expect(t.state().owned).toEqual([]);
    t.niche('reroll-1').focus();
    const detail = t.view.element.querySelector('.gw-oss-detail')!;
    expect(detail.textContent).toContain('One more reroll each night.');
    expect(detail.textContent).toContain('You need 18 more.');
  });

  it('take it all back asks once, then refunds everything', () => {
    const t = open({ remembrance: 5, earned: 55, owned: ['iron-hand', 'reroll-1'] });
    const respec = t.view.element.querySelector<HTMLButtonElement>('[data-action="respec"]')!;
    respec.click();
    expect(t.state().owned.length).toBe(2);
    expect(respec.textContent).toContain('Sure?');
    respec.click();
    expect(t.state()).toMatchObject({ remembrance: 55, owned: [] });
    expect(t.purse()).toBe('55');
    expect(respec.disabled).toBe(true);
  });

  it('Esc and Back leave', () => {
    const t = open();
    expect(t.view.key('Escape')).toBe(true);
    t.view.element.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    expect(t.onBack).toHaveBeenCalledTimes(2);
    expect(t.view.key('KeyR')).toBe(false);
  });

  it('uses no state colour', () => {
    const t = open({ remembrance: 9999, owned: OSSUARY.map((e) => e.id) });
    const html = `${t.view.element.outerHTML}${document.getElementById('gw-ossuary-style')?.textContent}`;
    for (const c of Object.values(STATE_COLOR)) expect(html.toLowerCase()).not.toContain(c);
  });
});

describe('plain words', () => {
  it('says where each niche stands', () => {
    const s = { ...emptyOssuary(), remembrance: 25 };
    const by = (id: string) => OSSUARY.find((e) => e.id === id)!;
    expect(nicheStatus(s, by('iron-hand'))).toBe('Costs 20 remembrance. You have 25.');
    expect(nicheStatus(s, by('reroll-1'))).toBe('Costs 30 remembrance. You need 5 more.');
    expect(nicheStatus(s, by('banish-1'))).toContain('opens when you hold 3 niches. You hold 0.');
    const three = { ...s, owned: ['iron-hand', 'reach-1', 'ember'] };
    expect(nicheStatus(three, by('reroll-2'))).toBe('Costs 80. Buy "A second look" first.');
    expect(nicheStatus(three, by('ember'))).toBe('Yours.');
  });

  it('says what a niche would change, with the numbers', () => {
    const s = emptyOssuary();
    const by = (id: string) => OSSUARY.find((e) => e.id === id)!;
    expect(nicheChange(s, by('reroll-1'))).toBe('Rerolls each night: 2 now, 3 with this.');
    expect(nicheChange(s, by('life-1'))).toBe('Life: 100 now, 105 with this.');
    expect(nicheChange(s, by('iron-hand'))).toContain('Hearse Wheel');
    for (const e of OSSUARY) expect(nicheChange(s, e).length).toBeGreaterThan(10);
  });

  it('tells the Lamplighter a skill from another school is for the Warden only', () => {
    const by = (id: string) => OSSUARY.find((e) => e.id === id)!;
    const lamp = CLASSES.lamplighter;
    const s = { ...emptyOssuary(), owned: ['iron-hand'], startSkill: 'coffin-nails' as const };
    expect(nicheChange(s, by('iron-hand'), lamp)).toContain(
      'For the Warden only: the Lamplighter keeps her own Candle skill.',
    );
    expect(nicheChange(s, by('iron-hand'), CLASSES.warden)).not.toContain('Warden only');
    expect(carryLine(s, lamp)).toMatch(/^a Candle skill the night chooses, no keepsake/);
    expect(carryLine(s, CLASSES.warden)).toMatch(/^Coffin Nails, /);
  });

  it('says what the next night starts with', () => {
    expect(carryLine(emptyOssuary())).toBe(
      'an Iron skill the night chooses, no keepsake, 2 rerolls, 1 banish, 100 life.',
    );
    expect(
      carryLine({
        ...emptyOssuary(),
        owned: ['iron-hand', 'reroll-1', 'banish-1', 'life-1', 'keep-tallow', 'ember', 'casket'],
        startSkill: 'hearse-wheel',
        startKeepsake: 'tallow',
        lastLost: true,
      }),
    ).toBe(
      'Hearse Wheel, Tallow, 3 rerolls, 2 banishes, 105 life. A reliquary waits at dusk. The Ember is lit: a card waits at dusk.',
    );
  });
});

describe('the two doors into it', () => {
  it('the title shows the Ossuary only when it is given one', () => {
    const base = { onBegin: vi.fn(), onSettings: vi.fn() };
    expect(titlePanel(base).element.querySelector('[data-action="ossuary"]')).toBeNull();
    const onOpen = vi.fn();
    const view = titlePanel({ ...base, ossuary: { remembrance: 42, onOpen } });
    const door = view.element.querySelector<HTMLButtonElement>('[data-action="ossuary"]')!;
    expect(door.textContent).toContain('42 remembrance');
    door.click();
    expect(onOpen).toHaveBeenCalled();
    // Begin is still first and still has focus.
    expect((view.focus as HTMLElement).textContent).toContain('Begin');
  });

  it('the end screen says what the night paid, in one line', () => {
    const view = endPanel(document, {
      result: {
        won: false,
        time: 200,
        level: 5,
        kills: 50,
        build: {
          classId: 'warden',
          skills: [],
          keepsakes: [],
          gear: {},
          rites: [],
          rerolls: 0,
          banishes: 0,
          banished: [],
        },
        chainsSeen: [],
        chainsFired: 0,
        dawnAt: 600,
      },
      note: '+10 remembrance. 10 to spend in the Ossuary.',
    });
    const notes = view.element.querySelectorAll('.gw-end-note');
    expect(notes.length).toBe(1);
    expect(notes[0]!.textContent).toBe('+10 remembrance. 10 to spend in the Ossuary.');
  });
});

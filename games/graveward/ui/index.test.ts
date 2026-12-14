// @vitest-environment happy-dom
import { PanelStack } from '@thunderclap-engine/engine/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GwCtx } from '../game/ctx';
import type { Choice, Pending, RunHud } from '../rules/types';
import { configureUi, openChoice } from './index';
import { shared } from './shared';

function fakeCtx(armMs = 0) {
  const panels = document.createElement('div');
  document.body.append(panels);
  const stack = new PanelStack(panels);
  const ctx = { ui: { layers: { panels }, stack } } as unknown as GwCtx;
  configureUi(ctx, { armMs });
  return { ctx, stack, panels };
}

function press(code: string, repeat = false) {
  document.dispatchEvent(new KeyboardEvent('keydown', { code, repeat, bubbles: true }));
}

const LEVEL_UP: Pending = {
  kind: 'level-up',
  cards: [
    {
      id: 'skill:hearse-wheel',
      kind: 'skill',
      skill: 'hearse-wheel',
      chainsWith: ['coffin-nails'],
    },
    { id: 'skill:last-words', kind: 'skill', skill: 'last-words', chainsWith: [] },
    { id: 'keep:tallow', kind: 'keepsake', keepsake: 'tallow', chainsWith: [] },
  ],
};

const HUD: RunHud = {
  time: 100,
  dawnAt: 600,
  level: 5,
  xp01: 0,
  kills: 0,
  hp01: 1,
  guard01: 1,
  slots: [],
  keepsakes: [],
  gear: {},
  rites: [],
  rerolls: 2,
  banishes: 1,
  boss: null,
};

afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.gwModal;
});

describe('openChoice', () => {
  it('pushes a modal panel and picks with a number key', () => {
    const { ctx, stack } = fakeCtx();
    const choose = vi.fn<(c: Choice) => void>();
    const close = openChoice(ctx, LEVEL_UP, choose);
    expect(stack.size).toBe(1);
    expect(stack.hasModal).toBe(true);
    expect(document.documentElement.dataset.gwModal).toBe('1');
    press('Digit3');
    expect(choose).toHaveBeenCalledWith({ kind: 'card', cardId: 'keep:tallow' });
    // One pick per panel.
    press('Digit1');
    expect(choose).toHaveBeenCalledTimes(1);
    close();
    expect(stack.size).toBe(0);
    expect(document.documentElement.dataset.gwModal).toBeUndefined();
  });

  it('ignores keys and taps until armed, and key repeats', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = fakeCtx(300);
      const choose = vi.fn();
      openChoice(ctx, LEVEL_UP, choose);
      press('Digit1');
      (document.querySelector('.gw-card') as HTMLElement).click();
      expect(choose).not.toHaveBeenCalled();
      vi.advanceTimersByTime(320);
      press('Digit1', true);
      expect(choose).not.toHaveBeenCalled();
      press('Digit1');
      expect(choose).toHaveBeenCalledWith({ kind: 'card', cardId: 'skill:hearse-wheel' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the counts left after a reroll when re-opened in the same tick', () => {
    const { ctx } = fakeCtx();
    shared(ctx).hud = HUD;
    let close: () => void = () => {};
    const choose = vi.fn((c: Choice) => {
      close();
      if (c.kind === 'reroll') close = openChoice(ctx, LEVEL_UP, choose);
    });
    close = openChoice(ctx, LEVEL_UP, choose);
    expect(document.querySelector('.gw-panel')?.hasAttribute('data-intro')).toBe(true);
    press('KeyR');
    expect(choose).toHaveBeenCalledWith({ kind: 'reroll' });
    const counts = [...document.querySelectorAll('.gw-count')].map((e) => e.textContent);
    expect(counts).toEqual(['1', '1']);
    // The banner plays once per level.
    expect(document.querySelector('.gw-panel')?.hasAttribute('data-intro')).toBe(false);
  });

  it('only the top panel takes keys', () => {
    const { ctx, stack } = fakeCtx();
    const choose = vi.fn();
    openChoice(ctx, { kind: 'rite', rites: ['salt', 'open-gate', 'mourning'] }, choose);
    stack.push({ content: document.createElement('div'), modal: true });
    press('Digit1');
    expect(choose).not.toHaveBeenCalled();
    stack.pop();
    press('Digit1');
    expect(choose).toHaveBeenCalledWith({ kind: 'rite', rite: 'salt' });
  });

  it('opens every pending kind', () => {
    const { ctx } = fakeCtx();
    const onEnd = vi.fn();
    configureUi(ctx, { onEnd, armMs: 0 });
    const kinds: Pending[] = [
      { kind: 'reliquary', items: ['veiled-helm', 'long-spade'], union: null },
      { kind: 'dawn', nextExitAt: 900 },
      {
        kind: 'ended',
        result: {
          won: true,
          time: 620,
          level: 20,
          kills: 3000,
          chainsSeen: [],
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
        },
      },
    ];
    for (const p of kinds) {
      const close = openChoice(ctx, p, vi.fn());
      expect(document.querySelector(`[data-panel]`)).not.toBeNull();
      close();
    }
  });

  it('plays sounds through the configured hook', () => {
    const { ctx } = fakeCtx();
    const sound = vi.fn();
    configureUi(ctx, { sound });
    openChoice(ctx, { kind: 'dawn', nextExitAt: null }, vi.fn());
    expect(sound).toHaveBeenCalledWith('open');
    press('KeyL');
    expect(sound).toHaveBeenCalledWith('pick');
  });
});

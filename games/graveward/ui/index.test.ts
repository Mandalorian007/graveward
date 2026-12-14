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
  chainsFired: 0,
  hp: 100,
  hpMax: 100,
  hp01: 1,
  guard01: 1,
  slots: [],
  keepsakes: [],
  gear: {},
  rites: [],
  rerolls: 2,
  banishes: 1,
  canReroll: true,
  boss: null,
};

const ENDED: Pending = {
  kind: 'ended',
  result: {
    won: true,
    time: 620,
    dawnAt: 600,
    level: 20,
    kills: 3000,
    chainsSeen: [],
    chainsFired: 0,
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
    expect(counts).toEqual(['1 left', '1 left']);
    // The banner plays once per level.
    expect(document.querySelector('.gw-panel')?.hasAttribute('data-intro')).toBe(false);
  });

  it('leaves browser shortcuts alone', () => {
    const { ctx } = fakeCtx();
    shared(ctx).hud = HUD;
    const choose = vi.fn();
    openChoice(ctx, LEVEL_UP, choose);
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      const e = new KeyboardEvent('keydown', {
        code: 'KeyR',
        bubbles: true,
        cancelable: true,
        [mod]: true,
      });
      document.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(choose).not.toHaveBeenCalled();
  });

  it('swallows an Enter held from before the panel armed', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = fakeCtx(300);
      openChoice(ctx, LEVEL_UP, vi.fn());
      const down = new KeyboardEvent('keydown', { code: 'Enter', bubbles: true, cancelable: true });
      document.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      vi.advanceTimersByTime(320);
      const up = new KeyboardEvent('keyup', { code: 'Enter', bubbles: true, cancelable: true });
      document.dispatchEvent(up);
      expect(up.defaultPrevented).toBe(true);
      // A fresh press afterwards is the player's own.
      const up2 = new KeyboardEvent('keyup', { code: 'Enter', bubbles: true, cancelable: true });
      document.dispatchEvent(up2);
      expect(up2.defaultPrevented).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('undims the HUD and stops listening when the stack is cleared under it', () => {
    const { ctx, stack } = fakeCtx();
    const choose = vi.fn();
    const close = openChoice(
      ctx,
      { kind: 'rite', rites: ['salt', 'open-gate', 'mourning'] },
      choose,
    );
    expect(document.documentElement.dataset.gwModal).toBe('1');
    stack.clear();
    expect(document.documentElement.dataset.gwModal).toBeUndefined();
    press('Digit1');
    expect(choose).not.toHaveBeenCalled();
    // Closing afterwards is harmless and does not count down twice.
    close();
    expect(document.documentElement.dataset.gwModal).toBeUndefined();
  });

  it('answers the end panel once', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = fakeCtx();
      const onEnd = vi.fn();
      configureUi(ctx, { onEnd, armMs: 0 });
      openChoice(ctx, ENDED, vi.fn());
      const again = document.querySelector<HTMLButtonElement>('.gw-actions .gw-btn')!;
      // The end panel holds its buttons a little longer, so a mashed key cannot skip it.
      again.click();
      expect(onEnd).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      again.click();
      again.click();
      press('Escape');
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(onEnd).toHaveBeenCalledWith('again');
    } finally {
      vi.useRealTimers();
    }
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
      ENDED,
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
    // A letter that moves the Warden never answers a panel.
    press('KeyL');
    press('KeyS');
    expect(sound).not.toHaveBeenCalledWith('pick');
    press('Digit1');
    expect(sound).toHaveBeenCalledWith('pick');
  });
});

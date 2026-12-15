// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { pausePanel, settingsPanel, titlePanel } from './menus';

describe('title panel', () => {
  it('begins the night and opens settings', () => {
    const onBegin = vi.fn();
    const onSettings = vi.fn();
    const view = titlePanel({ onBegin, onSettings, version: 'v0.1.0', best: null });
    expect(view.element.textContent).toContain('Graveward');
    expect(view.element.textContent).toContain('v0.1.0');
    (view.focus as HTMLElement).click();
    expect(onBegin).toHaveBeenCalled();
  });
});

describe('codex button', () => {
  it('is on the title and the pause menu only when there is a codex to open', () => {
    const onCodex = vi.fn();
    const bare = titlePanel({ onBegin: vi.fn(), onSettings: vi.fn(), version: 'v0', best: null });
    expect(bare.element.querySelector('[data-action="codex"]')).toBeNull();
    const title = titlePanel({
      onBegin: vi.fn(),
      onSettings: vi.fn(),
      onCodex,
      version: 'v0',
      best: null,
    });
    title.element.querySelector<HTMLButtonElement>('[data-action="codex"]')!.click();
    const paused = pausePanel({
      onResume: vi.fn(),
      onSettings: vi.fn(),
      onGiveUp: vi.fn(),
      onCodex,
    });
    paused.element.querySelector<HTMLButtonElement>('[data-action="codex"]')!.click();
    expect(onCodex).toHaveBeenCalledTimes(2);
  });
});

describe('pause panel', () => {
  it('asks twice before giving up, and Esc resumes', () => {
    const onGiveUp = vi.fn();
    const onResume = vi.fn();
    const view = pausePanel({ onResume, onSettings: vi.fn(), onGiveUp });
    const give = view.element.querySelector<HTMLButtonElement>('[data-action="give-up"]')!;
    give.click();
    expect(onGiveUp).not.toHaveBeenCalled();
    expect(give.textContent).toContain('again');
    give.click();
    expect(onGiveUp).toHaveBeenCalledTimes(1);
    view.key('Escape');
    expect(onResume).toHaveBeenCalled();
  });
});

describe('pause legend', () => {
  it('names the four states, and the build when there is one', () => {
    const bare = pausePanel({ onResume: vi.fn(), onSettings: vi.fn(), onGiveUp: vi.fn() });
    const states = [...bare.element.querySelectorAll('.gw-legend .gw-state')].map(
      (e) => (e as HTMLElement).dataset.state,
    );
    expect(states).toEqual(['grave', 'pinned', 'candlelight', 'named']);
    expect(bare.element.textContent).toContain('Guard.');
    // The edge arrows' places, each named with what it does.
    const places = bare.element.querySelector('[data-tips="places"]')!.textContent ?? '';
    for (const name of ['Font', 'Pyre', 'Storm shrine']) expect(places).toContain(name);
    expect(bare.element.textContent).not.toContain('Your build');
    const full = pausePanel({
      onResume: vi.fn(),
      onSettings: vi.fn(),
      onGiveUp: vi.fn(),
      hud: {
        time: 100,
        dawnAt: 600,
        level: 4,
        xp01: 0,
        kills: 10,
        chainsFired: 0,
        hp: 100,
        hpMax: 100,
        hp01: 1,
        guard01: 1,
        slots: [{ id: 'coffin-nails', rank: 2, oath: null, endless: 0, cooldown01: 0 }],
        keepsakes: [],
        gear: {},
        rites: [],
        rerolls: 0,
        banishes: 0,
        canReroll: true,
        boss: null,
      },
    });
    expect(full.element.textContent).toContain('Your build');
    expect(full.element.textContent).toContain('Coffin Nails');
  });
});

describe('settings panel', () => {
  it('reports changes as patches', () => {
    const onChange = vi.fn();
    const onBack = vi.fn();
    const view = settingsPanel({
      values: {
        master: 0.8,
        music: 0.5,
        sfx: 1,
        shake: 0.5,
        damageNumbers: true,
        reducedFlashes: false,
        adaptive: true,
      },
      persistent: false,
      onChange,
      onBack,
    });
    const music = view.element.querySelector<HTMLInputElement>('#gw-set-music')!;
    expect(music.value).toBe('50');
    music.value = '25';
    music.dispatchEvent(new Event('input'));
    expect(onChange).toHaveBeenLastCalledWith({ music: 0.25 });
    const nums = view.element.querySelector<HTMLInputElement>('#gw-set-damageNumbers')!;
    nums.checked = false;
    nums.dispatchEvent(new Event('change'));
    expect(onChange).toHaveBeenLastCalledWith({ damageNumbers: false });
    expect(view.element.textContent).toContain('will not keep');
    view.key('Escape');
    expect(onBack).toHaveBeenCalled();
  });
});

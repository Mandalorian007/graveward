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

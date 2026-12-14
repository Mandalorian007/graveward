// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { type RunEvent, type RunHud, STATE_COLOR, UI_GOLD } from '../rules/types';
import { buildHud, type HudCtx } from './hud';
import { configureUi } from './shared';

const CAM = { viewProjection: new Float32Array(16), screen: { x: 0, y: 0, width: 1, height: 1 } };

function setup() {
  const layer = document.createElement('div');
  document.body.append(layer);
  const spawn = vi.fn();
  const floats = {
    live: 0,
    pooled: 0,
    max: 48,
    spawn,
    update: vi.fn(),
    clear: vi.fn(),
    dispose: vi.fn(),
  };
  const ctx: HudCtx = { ui: { layers: { hud: layer }, floats: () => floats } };
  return { ctx, layer, spawn, view: buildHud(ctx) };
}

function model(over: Partial<RunHud> = {}): RunHud {
  return {
    time: 210,
    dawnAt: 600,
    level: 6,
    xp01: 0.4,
    kills: 321,
    hp01: 0.8,
    guard01: 0.5,
    slots: [
      { id: 'coffin-nails', rank: 3, oath: null, cooldown01: 0.5 },
      { id: 'pallbearers', rank: 6, oath: 'oath', cooldown01: 0 },
    ],
    keepsakes: [{ id: 'tallow', rank: 2 }],
    gear: { weapon: 'long-spade' },
    rites: ['salt'],
    rerolls: 1,
    banishes: 1,
    boss: null,
    ...over,
  };
}

describe('HUD', () => {
  it('shows the dawn clock, level, kills, slots and carried things', () => {
    const { layer, view } = setup();
    view.update(model(), CAM);
    const t = layer.textContent ?? '';
    expect(layer.querySelector('.gw-clock')?.textContent).toBe('Dawn in06:30');
    expect(t).toContain('Level 6');
    expect(t).toContain('321');
    expect(t).toContain('Rite of Salt');
    const slots = layer.querySelectorAll('.gw-slot');
    expect(slots).toHaveLength(6);
    expect(slots[0]!.querySelectorAll('.gw-pip[data-on]')).toHaveLength(3);
    expect(slots[1]!.hasAttribute('data-oath')).toBe(true);
    expect(slots[2]!.hasAttribute('data-filled')).toBe(false);
    expect(layer.querySelectorAll('.gw-chip[data-on]')).toHaveLength(2);
  });

  it('counts past dawn', () => {
    const { layer, view } = setup();
    view.update(model({ time: 615 }), CAM);
    expect(layer.querySelector('.gw-clock')?.textContent).toBe('Past dawn+00:15');
  });

  it('writes nothing to the DOM when nothing changed', async () => {
    const { layer, view } = setup();
    const m = model();
    view.update(m, CAM);
    const seen: MutationRecord[] = [];
    const obs = new MutationObserver((r) => seen.push(...r));
    obs.observe(layer, { subtree: true, childList: true, attributes: true, characterData: true });
    view.update(m, CAM);
    view.update({ ...m, time: m.time + 0.01 }, CAM);
    await Promise.resolve();
    obs.disconnect();
    expect(seen).toHaveLength(0);
  });

  it('shows the elite plate', () => {
    const { layer, view } = setup();
    view.update(model({ boss: { name: 'Grave Knight', hp01: 0.5, enemyId: 3 } }), CAM);
    const plate = layer.querySelector<HTMLElement>('.gw-plate')!;
    expect(plate.hidden).toBe(false);
    expect(plate.textContent).toBe('Grave Knight');
    view.update(model(), CAM);
    expect(plate.hidden).toBe(true);
  });

  it('spawns damage numbers, crits bigger, and names a first chain once', () => {
    const { layer, view, spawn, ctx } = setup();
    view.update(model(), CAM);
    const events: RunEvent[] = [
      { type: 'hit', enemyId: 1, x: 1, z: 2, amount: 12, crit: false, skill: null },
      { type: 'hit', enemyId: 1, x: 1, z: 2, amount: 80, crit: true, skill: null },
      {
        type: 'chain',
        chainId: 'nail-wheel',
        name: 'Nail and Wheel',
        from: 'coffin-nails',
        to: 'hearse-wheel',
        x: 0,
        z: 0,
        first: true,
      },
    ];
    view.onEvents(events, events.length, CAM);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn.mock.calls[0]![0]).toBe('12');
    expect(spawn.mock.calls[1]![2]).toMatchObject({ crit: true });
    expect(spawn.mock.calls[1]![2].size).toBeGreaterThan(spawn.mock.calls[0]![2].size);
    // Damage numbers stay out of the state hues and out of gold ("yours").
    const taken = [...Object.values(STATE_COLOR), UI_GOLD].map((c) => c.toLowerCase());
    for (const call of spawn.mock.calls) expect(taken).not.toContain(call[2].color.toLowerCase());
    // One shared options object per kind: nothing allocated per hit.
    view.onEvents(events, 2, CAM);
    expect(spawn.mock.calls[2]![2]).toBe(spawn.mock.calls[0]![2]);
    expect(spawn.mock.calls[3]![2]).toBe(spawn.mock.calls[1]![2]);
    spawn.mockClear();
    view.onEvents(events, events.length, CAM);
    const line = layer.querySelector<HTMLElement>('.gw-line')!;
    expect(line.textContent).toBe('New chainNail and Wheel');
    expect(line.hasAttribute('data-show')).toBe(true);

    configureUi(ctx, { damageNumbers: false });
    view.onEvents(events, 1, CAM);
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it('rewrites the rites only when the ids change, not the array', async () => {
    const { layer, view } = setup();
    view.update(model({ rites: ['salt'] }), CAM);
    const seen: MutationRecord[] = [];
    const obs = new MutationObserver((r) => seen.push(...r));
    const rite = layer.querySelector('.gw-rite')!;
    obs.observe(rite, { subtree: true, childList: true, attributes: true, characterData: true });
    view.update(model({ rites: ['salt'] }), CAM);
    await Promise.resolve();
    expect(seen).toHaveLength(0);
    view.update(model({ rites: ['salt', 'mourning'] }), CAM);
    await Promise.resolve();
    obs.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(rite.children).toHaveLength(2);
  });

  it('shows a pause button only when wired', () => {
    const { layer, view, ctx } = setup();
    const btn = layer.querySelector<HTMLButtonElement>('.gw-pause')!;
    expect(btn.hidden).toBe(true);
    const onPause = vi.fn();
    configureUi(ctx, { onPause });
    view.refresh();
    expect(btn.hidden).toBe(false);
    btn.click();
    expect(onPause).toHaveBeenCalled();
  });
});

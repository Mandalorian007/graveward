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

const KNIGHT = {
  name: 'Grave Knight',
  hp01: 0.5,
  enemyId: 3,
  kind: 'grave-knight',
  boss: false,
} as const;
const BELL = {
  name: 'The Bell-Eater',
  hp01: 0.8,
  enemyId: 1,
  kind: 'bell-eater',
  boss: true,
} as const;

/** Lets `seconds` of HUD time pass (the HUD reads the clock and caps a frame at 0.1 s). */
let clockMs = 1e7;
function pass(view: ReturnType<typeof buildHud>, seconds: number, over: Partial<RunHud> = {}) {
  const now = vi.spyOn(performance, 'now');
  const m = model(over);
  now.mockReturnValue(clockMs);
  view.update(m, CAM);
  for (let left = seconds; left > 0; left -= 0.1) {
    clockMs += 100;
    now.mockReturnValue(clockMs);
    view.update(m, CAM);
  }
  now.mockRestore();
}

function model(over: Partial<RunHud> = {}): RunHud {
  return {
    time: 210,
    dawnAt: 600,
    level: 6,
    xp01: 0.4,
    kills: 321,
    hp: 80,
    hpMax: 100,
    hp01: 0.8,
    guard01: 0.5,
    slots: [
      { id: 'coffin-nails', rank: 3, oath: null, endless: 0, cooldown01: 0.5 },
      { id: 'pallbearers', rank: 6, oath: 'oath', endless: 0, cooldown01: 0 },
    ],
    keepsakes: [{ id: 'tallow', rank: 2 }],
    gear: { weapon: 'long-spade' },
    rites: ['salt'],
    rerolls: 1,
    banishes: 1,
    canReroll: true,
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
    const slots = layer.querySelectorAll('.gw-slots .gw-slot');
    expect(slots).toHaveLength(6);
    expect(layer.querySelector<HTMLElement>('.gw-vow')!.hidden).toBe(true);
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
    view.update(model({ boss: KNIGHT }), CAM);
    const plate = layer.querySelector<HTMLElement>('.gw-plate')!;
    expect(plate.hidden).toBe(false);
    expect(plate.textContent).toBe('EliteGrave Knight');
    expect(plate.hasAttribute('data-boss')).toBe(false);
    view.update(model(), CAM);
    expect(plate.hidden).toBe(true);
  });

  it('gives the Bell-Eater its own plate, and says once that it is enraged', () => {
    const { layer, view } = setup();
    const plate = layer.querySelector<HTMLElement>('.gw-plate')!;
    const line = layer.querySelector<HTMLElement>('.gw-line')!;
    view.update(model({ boss: BELL }), CAM);
    expect(plate.hasAttribute('data-boss')).toBe(true);
    expect(plate.textContent).toBe('BossThe Bell-Eater');
    const rage: RunEvent[] = [{ type: 'boss', phase: 'rage' }];
    view.onEvents(rage, 1, CAM);
    expect(line.textContent).toBe(
      'The Bell-Eater is enragedIt strikes faster and slams three times',
    );
    expect(line.dataset.tone).toBe('dread');
    expect(plate.hasAttribute('data-rage')).toBe(true);
    expect(plate.textContent).toBe('EnragedThe Bell-Eater');
    // A second rage event says nothing new.
    const vow: RunEvent[] = [{ type: 'boss', phase: 'dead' }];
    pass(view, 10, { boss: BELL });
    view.onEvents(rage, 1, CAM);
    expect(line.hasAttribute('data-show')).toBe(false);
    view.onEvents(vow, 1, CAM);
    expect(plate.hasAttribute('data-rage')).toBe(false);
    // The plate of an elite is never the boss's, whatever it is called.
    view.update(model({ boss: { ...KNIGHT, name: 'Bell Knight' } }), CAM);
    expect(plate.hasAttribute('data-boss')).toBe(false);
  });

  it('draws the vow in its own slot beside the six', () => {
    const { layer, view } = setup();
    const six = Array.from({ length: 6 }, (_, i) => ({
      id: (
        [
          'coffin-nails',
          'pallbearers',
          'passing-bell',
          'hearse-wheel',
          'last-words',
          'vigil-candles',
        ] as const
      )[i]!,
      rank: 2,
      oath: null,
      endless: 0,
      cooldown01: 0,
    }));
    const vow = { id: 'ossuary-choir' as const, rank: 1, oath: null, endless: 0, cooldown01: 0.25 };
    view.update(model({ slots: [...six, vow] }), CAM);
    const wrap = layer.querySelector<HTMLElement>('.gw-vow')!;
    expect(wrap.hidden).toBe(false);
    expect(wrap.textContent).toBe('Vow');
    expect(wrap.querySelector<HTMLElement>('.gw-vowslot')!.title).toBe('Ossuary Choir');
    expect(layer.querySelectorAll('.gw-slots .gw-slot[data-filled]')).toHaveLength(6);
    // With room left in the six, the vow still does not take one of them.
    view.update(model({ slots: [six[0]!, vow] }), CAM);
    expect(layer.querySelectorAll('.gw-slots .gw-slot[data-filled]')).toHaveLength(1);
    expect(wrap.hidden).toBe(false);
    view.update(model({ slots: [six[0]!] }), CAM);
    expect(wrap.hidden).toBe(true);
  });

  it('shows life as a number on the orb', () => {
    const { layer, view } = setup();
    view.update(model({ hp: 85.2, hpMax: 120 }), CAM);
    expect(layer.querySelector('.gw-orb-figure')!.textContent).toBe('86of 120');
    view.update(model({ hp: 0.3, hpMax: 120 }), CAM);
    expect(layer.querySelector('.gw-orb-num')!.textContent).toBe('1');
    expect(layer.querySelectorAll('.gw-orb-figure:not([hidden])')).toHaveLength(1);
  });

  it('names the blow that hurt you when it was one drawn on the ground', () => {
    const { layer, view } = setup();
    view.update(model(), CAM);
    const events: RunEvent[] = [
      { type: 'hurt', amount: 23, by: 'grave-knight', attack: 'cleave', x: 0, z: 0 },
      { type: 'hurt', amount: 9, by: 'shambler', attack: 'touch', x: 0, z: 0 },
    ];
    view.onEvents(events, 2, CAM);
    const nums = layer.querySelectorAll('.gw-hurtnum');
    expect(nums[0]!.textContent).toBe('-23Cleave');
    expect(nums[1]!.textContent).toBe('-9');
  });

  it('names a chain big the first time, then small, and not in a storm', () => {
    const { layer, view } = setup();
    view.update(model(), CAM);
    const chain = (chainId: string, first: boolean): RunEvent => ({
      type: 'chain',
      chainId,
      name: 'from the event',
      from: 'coffin-nails',
      to: 'hearse-wheel',
      x: 0,
      z: 0,
      sx: 0,
      sz: 0,
      first,
    });
    const line = layer.querySelector<HTMLElement>('.gw-line')!;
    const tag = layer.querySelector<HTMLElement>('.gw-chaintag')!;
    const send = (...e: RunEvent[]) => view.onEvents(e, e.length, CAM);
    send(chain('nailed-and-broken', true));
    // The name and the state mark come from the chain table, not the event.
    expect(line.textContent).toBe('New chainNailed and broken');
    expect(line.querySelector('.gw-mark svg')).not.toBeNull();
    expect(tag.hasAttribute('data-show')).toBe(false);
    // While the big line is up, repeats stay quiet.
    send(chain('nailed-and-broken', false), chain('carrion-call', false));
    expect(tag.hasAttribute('data-show')).toBe(false);
    pass(view, 5);
    expect(line.hasAttribute('data-show')).toBe(false);
    // A storm: one small name, the first of them.
    send(
      chain('carrion-call', false),
      chain('the-graves-hold', false),
      chain('carrion-call', false),
    );
    expect(tag.hasAttribute('data-show')).toBe(true);
    expect(tag.textContent).toBe('Carrion call');
    expect(tag.style.getPropertyValue('--c')).toBe(STATE_COLOR.named);
    pass(view, 1.4);
    expect(tag.hasAttribute('data-show')).toBe(false);
    send(chain('the-graves-hold', false));
    expect(tag.hasAttribute('data-show')).toBe(false);
    pass(view, 1.2);
    // The same chain again so soon says nothing; another one does.
    send(chain('carrion-call', false));
    expect(tag.hasAttribute('data-show')).toBe(false);
    send(chain('the-graves-hold', false));
    expect(tag.textContent).toBe('The graves hold');
    expect(tag.style.getPropertyValue('--c')).toBe(STATE_COLOR.grave);
    // A new chain takes the place over from the small name.
    send(chain('toll-for-the-flame', true));
    expect(tag.hasAttribute('data-show')).toBe(false);
    expect(line.textContent).toBe('New chainToll for the flame');
  });

  it('spawns damage numbers, crits bigger, and names a first chain once', () => {
    const { layer, view, spawn, ctx } = setup();
    view.update(model(), CAM);
    const events: RunEvent[] = [
      { type: 'hit', enemyId: 1, x: 1, z: 2, amount: 12, crit: false, skill: null },
      { type: 'hit', enemyId: 1, x: 1, z: 2, amount: 80, crit: true, skill: null },
      {
        type: 'chain',
        chainId: 'not-in-the-table',
        name: 'Nail and Wheel',
        from: 'coffin-nails',
        to: 'hearse-wheel',
        x: 0,
        z: 0,
        sx: 0,
        sz: 0,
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

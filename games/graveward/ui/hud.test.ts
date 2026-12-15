// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { type RunEvent, type RunHud, STATE_COLOR, UI_GOLD } from '../rules/types';
import { buildHud, DIRE_LIFE, type HudCtx, LOW_LIFE, PAY_SIZE_MAX, payTier } from './hud';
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
    chainsFired: 0,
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

  it('pulses the life orb when shards mend you, once per sweep, and says why once', () => {
    const { layer, view } = setup();
    const tag = layer.querySelector<HTMLElement>('.gw-mend-tag')!;
    const line = layer.querySelector<HTMLElement>('.gw-line')!;
    expect(layer.querySelector('.gw-orbwrap[data-kind="life"] .gw-orb-mend')).not.toBeNull();
    pass(view, 1);
    // Nearly whole: a sliver of mending is not worth a pulse.
    view.onEvents([{ type: 'shard', xp: 4, mend: 0.2 }], 1, CAM);
    pass(view, 2);
    expect(tag.textContent).toBe('');
    // A small mend lifts the orb's wash but is not worth words by it (critic w13).
    view.onEvents([{ type: 'shard', xp: 10, mend: 1.2 }], 1, CAM);
    pass(view, 2);
    expect(tag.textContent).toBe('');
    // Badly hurt: a sweep of shards is one pulse with the sum, and the first one is explained.
    const sweep: RunEvent[] = [
      { type: 'shard', xp: 10, mend: 1.4 },
      { type: 'shard', xp: 10, mend: 1.3 },
      { type: 'shard', xp: 10 },
    ];
    view.onEvents(sweep, sweep.length, CAM);
    pass(view, 0.1);
    expect(tag.textContent).toBe('+3 life from shards');
    expect(line.textContent).toBe('ShardsShards mend you when you are badly hurt');
    expect(line.dataset.tone).toBe('bone');
    // Said once a session.
    pass(view, 6);
    view.onEvents(sweep, sweep.length, CAM);
    pass(view, 0.1);
    expect(line.hasAttribute('data-show')).toBe(false);
    // Once it has been said, the tag is short.
    expect(tag.textContent).toBe('+3 life');
    // The mark is the shards' pale, never a state hue or gold.
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('');
    const rule = css.slice(
      css.indexOf('.gw-mend-tag'),
      css.indexOf('}', css.indexOf('.gw-mend-tag::before')),
    );
    expect(rule).toContain('#e4eeff');
    for (const c of [...Object.values(STATE_COLOR), UI_GOLD])
      expect(rule.toLowerCase()).not.toContain(c.toLowerCase());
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

  it("shows the Bell-Eater's hide, and says why its life bar stopped", () => {
    const { layer, view } = setup();
    const plate = layer.querySelector<HTMLElement>('.gw-plate')!;
    const fill = layer.querySelector<HTMLElement>('.gw-hidebar > i')!;
    view.update(model({ boss: BELL }), CAM, { bossHide01: 0.5, bossAbsorbT: 99 });
    expect(Number(fill.style.getPropertyValue('--v'))).toBe(0.5);
    expect(plate.hasAttribute('data-shut')).toBe(false);
    view.update(model({ boss: BELL }), CAM, { bossHide01: 0, bossAbsorbT: 0.1 });
    expect(Number(fill.style.getPropertyValue('--v'))).toBe(0);
    expect(plate.hasAttribute('data-shut')).toBe(true);
    expect(plate.textContent).toBe('Its hide is closed. Blows glance off.The Bell-Eater');
    view.update(model({ boss: BELL }), CAM, { bossHide01: 0.3, bossAbsorbT: 2 });
    expect(plate.textContent).toBe('BossThe Bell-Eater');
    // An elite has no hide.
    view.update(model({ boss: KNIGHT }), CAM, { bossHide01: 0, bossAbsorbT: 0 });
    expect(plate.hasAttribute('data-shut')).toBe(false);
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
    expect(wrap.querySelector(':scope > small')!.textContent).toBe('Vow');
    expect(wrap.querySelector<HTMLElement>('.gw-vowslot')!.getAttribute('aria-label')).toBe(
      'Ossuary Choir',
    );
    expect(wrap.querySelector<HTMLElement>('.gw-vowslot')!.title).toBe('');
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
    expect(layer.querySelectorAll('.gw-orb-figure:not([hidden])')).toHaveLength(2);
  });

  it('throbs the life orb and the screen edge under low life, faster when it is dire', () => {
    const { layer, view } = setup();
    const edge = layer.querySelector<HTMLElement>('.gw-lowedge')!;
    const at = (hp01: number) => view.update(model({ hp: hp01 * 100, hp01 }), CAM);
    at(LOW_LIFE + 0.05);
    expect(edge.hasAttribute('data-low')).toBe(false);
    at(LOW_LIFE - 0.05);
    expect(edge.hasAttribute('data-low')).toBe(true);
    expect(edge.hasAttribute('data-dire')).toBe(false);
    expect(layer.querySelector('[data-low]:not(.gw-lowedge)')).not.toBeNull();
    at(DIRE_LIFE - 0.05);
    expect(edge.hasAttribute('data-dire')).toBe(true);
    // Dead is not low: the end screen says the rest.
    at(0);
    expect(edge.hasAttribute('data-low')).toBe(false);
  });

  it('keeps Guard out of sight until it does something, then says what it takes off', () => {
    const { layer, view } = setup();
    const guard = layer.querySelector<HTMLElement>('.gw-orbwrap[data-kind="guard"]')!;
    view.update(model({ guard01: 0 }), CAM);
    expect(guard.hasAttribute('data-on')).toBe(false);
    expect(guard.querySelector<HTMLElement>('.gw-orb-figure')!.hidden).toBe(true);
    view.update(model({ guard01: 0.27 }), CAM);
    expect(guard.hasAttribute('data-on')).toBe(true);
    expect(guard.querySelector('.gw-orb-figure')!.textContent).toBe('27%less hurt');
    // The one line that explains it, the first time.
    expect(layer.querySelector('.gw-line')!.textContent).toContain('Guard');
    // It stays drawn, dimmed, when the dead step away.
    view.update(model({ guard01: 0 }), CAM);
    expect(guard.hasAttribute('data-on')).toBe(true);
    expect(guard.hasAttribute('data-idle')).toBe(true);
  });

  it('draws only what you carry, by name, and says once what a new thing does', () => {
    const { layer, view } = setup();
    view.update(model({ keepsakes: [], gear: {}, rites: [] }), CAM);
    const rows = layer.querySelectorAll<HTMLElement>('.gw-row');
    expect([...rows].every((r) => r.hidden)).toBe(true);
    const gain = layer.querySelector<HTMLElement>('.gw-gain')!;
    expect(gain.hasAttribute('data-show')).toBe(false);
    view.update(model({ keepsakes: [{ id: 'tallow', rank: 1 }], gear: {}, rites: [] }), CAM);
    expect(layer.querySelector<HTMLElement>('.gw-row[data-row="keepsakes"]')!.hidden).toBe(false);
    expect(layer.querySelector('.gw-chip[data-on] .gw-chip-name')!.textContent).toBe('Tallow');
    expect(gain.hasAttribute('data-show')).toBe(true);
    expect(gain.textContent).toContain('New keepsake');
    expect(gain.textContent).toContain('Tallow');
    pass(view, 6, { keepsakes: [{ id: 'tallow', rank: 1 }], gear: {}, rites: [] });
    expect(gain.hasAttribute('data-show')).toBe(false);
  });

  it('flashes a slot when its skill casts and joins the two slots of a chain', () => {
    const { layer, view } = setup();
    const calls: string[] = [];
    const real = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function (this: HTMLElement) {
      calls.push(this.className);
      return {} as Animation;
    };
    try {
      view.update(model(), CAM);
      view.onEvents([{ type: 'cast', skill: 'pallbearers', x: 0, z: 0, yaw: 0 }], 1, CAM);
      expect(calls).toContain('gw-slot-flash');
      // Its first casts say its name over the slot.
      expect(calls).toContain('gw-slot-name');
      expect(layer.querySelectorAll('.gw-slot-name')[1]!.textContent).toBe('Pallbearers');
      calls.length = 0;
      view.onEvents(
        [
          {
            type: 'chain',
            chainId: 'x',
            name: 'X',
            from: 'coffin-nails',
            to: 'pallbearers',
            x: 0,
            z: 0,
            sx: 0,
            sz: 0,
            first: false,
          },
        ],
        1,
        CAM,
      );
      expect(calls.filter((c) => c === 'gw-slot-ring')).toHaveLength(2);
      expect(calls).toContain('gw-linkbar');
      const bar = layer.querySelector<HTMLElement>('.gw-linkbar')!;
      expect(bar.style.getPropertyValue('--a')).toBe('0');
      expect(bar.style.getPropertyValue('--n')).toBe('1');
    } finally {
      HTMLElement.prototype.animate = real;
    }
  });

  it('keeps damage numbers out of the bands the HUD owns', () => {
    const { spawn, view } = setup();
    // A camera that maps world x to screen x and world z to screen y (down), w = 1.
    const vp = new Float32Array(16);
    vp[0] = 1;
    vp[9] = -1;
    vp[15] = 1;
    const cam = { viewProjection: vp, screen: CAM.screen };
    view.update(model(), cam);
    const hit = (x: number, z: number): RunEvent => ({
      type: 'hit',
      enemyId: 1,
      x,
      z,
      amount: 10,
      crit: false,
      skill: null,
    });
    // Centre of the frame: drawn. Top band and the bottom band's middle: not drawn.
    const hits = [hit(0.3, 0), hit(0, -0.9), hit(0, 0.8), hit(0.9, 0.8), hit(0, 0)];
    hits.forEach((h, i) => {
      if (h.type === 'hit') h.enemyId = i + 1;
    });
    view.onEvents(hits, hits.length, cam);
    const now = vi.spyOn(performance, 'now');
    for (let i = 0; i < 4; i++) {
      clockMs += 100;
      now.mockReturnValue(clockMs);
      view.update(model(), cam);
    }
    now.mockRestore();
    // Drawn: beside the Warden, and the bottom corner. Not drawn: the top band, the bottom
    // band's middle, and the Warden's own place in the middle of the frame.
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it('keeps damage numbers out from under the gained-item note, as wide as it really is', () => {
    // An upright phone: the note takes 72% of the width and runs down to 45% of the height,
    // far past the 27% toast band. A number at (0.7, 0.4) sits under it.
    const run = (measured: boolean) => {
      const { layer, spawn, view } = setup();
      const gain = layer.querySelector<HTMLElement>('.gw-gain')!;
      const root = layer.querySelector<HTMLElement>('.gw-hud')!;
      if (measured) {
        root.getBoundingClientRect = () => new DOMRect(0, 0, 390, 844);
        gain.getBoundingClientRect = () => new DOMRect(390 - 281, 84, 281, 0.45 * 844 - 84);
      }
      const vp = new Float32Array(16);
      vp[0] = 1;
      vp[9] = -1;
      vp[15] = 1;
      const cam = { viewProjection: vp, screen: CAM.screen };
      view.update(model({ keepsakes: [], gear: {}, rites: [] }), cam);
      view.update(model({ keepsakes: [{ id: 'tallow', rank: 1 }], gear: {}, rites: [] }), cam);
      expect(gain.hasAttribute('data-show')).toBe(true);
      const hit: RunEvent = {
        type: 'hit',
        enemyId: 1,
        x: 0.4,
        z: -0.2,
        amount: 10,
        crit: false,
        skill: null,
      };
      view.onEvents([hit], 1, cam);
      const now = vi.spyOn(performance, 'now');
      for (let i = 0; i < 4; i++) {
        clockMs += 100;
        now.mockReturnValue(clockMs);
        view.update(model({ keepsakes: [{ id: 'tallow', rank: 1 }], gear: {}, rites: [] }), cam);
      }
      now.mockRestore();
      return spawn.mock.calls.length;
    };
    // Unmeasured (no layout), the band is the narrow one and the number is drawn; measured, not.
    expect(run(false)).toBe(1);
    expect(run(true)).toBe(0);
  });

  it('says one number per target, small for a chip, and a chain payoff in its state colour', () => {
    const { spawn, view } = setup();
    view.update(model(), CAM);
    const hit = (enemyId: number, amount: number, x = 0): RunEvent => ({
      type: 'hit',
      enemyId,
      x,
      z: 0,
      amount,
      crit: false,
      skill: 'hearse-wheel',
    });
    // Three hits on one of the dead in one moment are one number.
    view.onEvents([hit(1, 20), hit(1, 20), hit(1, 20)], 3, CAM);
    pass(view, 0.2);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0]![0]).toBe('60');
    // The same target does not speak again at once; a much smaller hit is a chip.
    view.onEvents([hit(1, 20), hit(2, 9, 20)], 2, CAM);
    pass(view, 0.2);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn.mock.calls[1]![0]).toBe('9');
    expect(spawn.mock.calls[1]![2].size).toBeLessThan(1);
    pass(view, 0.5);
    expect(spawn).toHaveBeenCalledTimes(3);
    // A storm: far fewer numbers than hits.
    spawn.mockClear();
    const storm: RunEvent[] = [];
    for (let i = 0; i < 200; i++) storm.push(hit(100 + i, 30, 20));
    view.onEvents(storm, storm.length, CAM);
    pass(view, 0.3);
    expect(spawn.mock.calls.length).toBeLessThan(10);
    pass(view, 1);
    // The blow that sets a chain off wears the state's colour, and is the biggest number.
    spawn.mockClear();
    view.onEvents(
      [
        hit(900, 70, 40),
        {
          type: 'chain',
          chainId: 'nailed-and-broken',
          name: 'Nailed and broken',
          from: 'coffin-nails',
          to: 'hearse-wheel',
          x: 40,
          z: 0,
          sx: 0,
          sz: 0,
          first: false,
        },
      ],
      2,
      CAM,
    );
    // The chain's later hits on other dead near it join the same number.
    view.onEvents([hit(901, 70, 41), hit(902, 70, 39)], 2, CAM);
    pass(view, 0.6);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0]![0]).toBe('210');
    expect(spawn.mock.calls[0]![2].color).toBe(STATE_COLOR.pinned);
    // A little bigger than a hit, never much: its colour says it (critic w11, problem 5).
    expect(spawn.mock.calls[0]![2].size).toBeGreaterThan(1.1);
    expect(spawn.mock.calls[0]![2].size).toBeLessThanOrEqual(PAY_SIZE_MAX);
    expect(PAY_SIZE_MAX).toBeLessThanOrEqual(1.3);
    expect(spawn.mock.calls[0]![2].crit).toBe(false);
  });

  it("keeps every number off the hero's pocket, moving a chain's payoff out of it", () => {
    const { spawn, view } = setup();
    // A camera that maps world x to screen x and world z to screen y (down), w = 1, scaled so
    // a metre is a twentieth of the frame; the hero stands at (4, 0).
    const vp = new Float32Array(16);
    vp[0] = 0.1;
    vp[9] = -0.1;
    vp[15] = 1;
    const cam = { viewProjection: vp, screen: CAM.screen };
    const hero = { hero: { x: 4, z: 0 } };
    const tick = () => {
      const now = vi.spyOn(performance, 'now');
      for (let i = 0; i < 8; i++) {
        clockMs += 100;
        now.mockReturnValue(clockMs);
        view.update(model(), cam, hero);
      }
      now.mockRestore();
    };
    tick();
    const hit = (enemyId: number, x: number, skill: 'hearse-wheel' | null = null): RunEvent => ({
      type: 'hit',
      enemyId,
      x,
      z: 0,
      amount: 30,
      crit: true,
      skill,
    });
    // A crit on the hero: dropped. One well to the side: said.
    view.onEvents([hit(1, 4.2), hit(2, -2)], 2, cam);
    tick();
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0]![1][0]).toBeCloseTo(-2);
    // A chain's payoff on the hero is moved out of the pocket, not lost.
    spawn.mockClear();
    view.onEvents(
      [
        hit(3, 4.3, 'hearse-wheel'),
        {
          type: 'chain',
          chainId: 'nailed-and-broken',
          name: 'Nailed and broken',
          from: 'coffin-nails',
          to: 'hearse-wheel',
          x: 4.3,
          z: 0,
          sx: 0,
          sz: 0,
          first: false,
        },
      ],
      2,
      cam,
    );
    tick();
    expect(spawn).toHaveBeenCalledTimes(1);
    const at = spawn.mock.calls[0]![1] as Float32Array;
    expect(Math.hypot(at[0]! - 4, at[2]!)).toBeGreaterThan(2);
    expect(spawn.mock.calls[0]![2].color).toBe(STATE_COLOR.pinned);
  });

  it('steps the numbers down under the Bell-Eater, below its warnings', () => {
    const say = (boss: boolean) => {
      const { spawn, view } = setup();
      const over = boss ? { boss: BELL } : {};
      view.update(model(over), CAM);
      const hit = (enemyId: number, amount: number, crit: boolean, x: number): RunEvent => ({
        type: 'hit',
        enemyId,
        x,
        z: 0,
        amount,
        crit,
        skill: 'hearse-wheel',
      });
      view.onEvents([hit(1, 40, false, 0), hit(2, 90, true, 20)], 2, CAM);
      pass(view, 0.3, over);
      pass(view, 1, over);
      view.onEvents(
        [
          hit(900, 70, false, 40),
          {
            type: 'chain',
            chainId: 'nailed-and-broken',
            name: 'Nailed and broken',
            from: 'coffin-nails',
            to: 'hearse-wheel',
            x: 40,
            z: 0,
            sx: 0,
            sz: 0,
            first: false,
          },
          hit(901, 900, false, 41),
        ],
        3,
        CAM,
      );
      pass(view, 0.6, over);
      const calls = spawn.mock.calls.map(
        (c) => c[2] as { size: number; crit: boolean; color: string },
      );
      return { hit: calls[0]!, crit: calls[1]!, pay: calls[2]! };
    };
    const away = say(false);
    const boss = say(true);
    expect(boss.hit.size).toBeLessThan(away.hit.size);
    expect(boss.crit.size).toBeLessThan(away.crit.size);
    // No pop and no glow at the boss.
    expect(boss.crit.crit).toBe(false);
    expect(boss.pay.crit).toBe(false);
    // The payoff keeps its state colour and stays the biggest number, but no bigger than a hit
    // is away from the boss.
    expect(boss.pay.color).toBe(STATE_COLOR.pinned);
    expect(boss.pay.size).toBeGreaterThan(boss.hit.size);
    expect(boss.pay.size).toBeLessThanOrEqual(away.hit.size);
    expect(boss.pay.size).toBeLessThan(away.pay.size);
  });

  it('sizes a chain payoff by what it dealt against an ordinary hit', () => {
    expect(payTier(20, 30)).toBe(0);
    expect(payTier(60, 30)).toBe(1);
    expect(payTier(120, 30)).toBe(2);
    expect(payTier(400, 30)).toBe(3);
    expect(payTier(50, 0)).toBe(1);
  });

  it('teaches the first night in three short prompts, each one going away by itself', () => {
    const { ctx, layer } = setup();
    layer.replaceChildren();
    configureUi(ctx, { teach: true });
    const view = buildHud(ctx);
    const teach = layer.querySelector<HTMLElement>('.gw-teach')!;
    const now = vi.spyOn(performance, 'now');
    let time = 0;
    let kills = 0;
    const vp = new Float32Array(16);
    const step = (seconds: number, moving = false) => {
      for (let left = seconds; left > 0; left -= 0.1) {
        time += 0.1;
        clockMs += 100;
        now.mockReturnValue(clockMs);
        if (moving) vp[12] = (vp[12] ?? 0) + 0.01;
        view.update(model({ time, kills, guard01: 0 }), { viewProjection: vp, screen: CAM.screen });
      }
    };
    step(1.2);
    expect(teach.dataset.step).toBe('move');
    expect(teach.hasAttribute('data-show')).toBe(true);
    expect(teach.textContent).toContain('Move');
    // Moving for a moment is the answer: the prompt goes.
    step(2, true);
    expect(teach.hasAttribute('data-show')).toBe(false);
    step(1.5);
    view.onEvents([{ type: 'cast', skill: 'coffin-nails', x: 0, z: 0, yaw: 0 }], 1, CAM);
    step(0.2);
    expect(teach.dataset.step).toBe('cast');
    expect(teach.hasAttribute('data-show')).toBe(true);
    step(5);
    expect(teach.hasAttribute('data-show')).toBe(false);
    kills = 1;
    step(1.5);
    expect(teach.dataset.step).toBe('chain');
    expect(teach.querySelector('.gw-teach-step[data-step="chain"]')!.textContent).toContain(
      'Coffin Nails leaves Pinned',
    );
    step(7);
    expect(teach.hasAttribute('data-show')).toBe(false);
    now.mockRestore();
    // Once a session: the next night's HUD starts with nothing to say.
    layer.replaceChildren();
    const again = buildHud(ctx);
    again.update(model({ time: 0 }), CAM);
    again.update(model({ time: 2 }), CAM);
    expect(layer.querySelector('.gw-teach')!.hasAttribute('data-show')).toBe(false);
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
    expect(line.textContent).toBe(
      'New chainNailed and brokenCoffin Nails sets it up. Hearse Wheel sets it off.',
    );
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
    expect(line.textContent).toContain('New chainToll for the flame');
  });

  it('spawns damage numbers, crits a little bigger, and names a first chain once', () => {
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
    events[1] = { ...events[1]!, enemyId: 2 } as RunEvent;
    view.onEvents(events, events.length, CAM);
    // Numbers are born a moment after the hit, so hits on one target can be one number.
    expect(spawn).toHaveBeenCalledTimes(0);
    pass(view, 0.2);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn.mock.calls[0]![0]).toBe('12');
    expect(spawn.mock.calls[1]![2].size).toBeGreaterThan(spawn.mock.calls[0]![2].size);
    expect(spawn.mock.calls[1]![2].size).toBeLessThan(PAY_SIZE_MAX);
    // Damage numbers stay out of the state hues and out of gold ("yours").
    const taken = [...Object.values(STATE_COLOR), UI_GOLD].map((c) => c.toLowerCase());
    for (const call of spawn.mock.calls) expect(taken).not.toContain(call[2].color.toLowerCase());
    // One shared options object per kind: nothing allocated per hit.
    view.onEvents(events, 2, CAM);
    pass(view, 0.6);
    expect(spawn.mock.calls[2]![2]).toBe(spawn.mock.calls[0]![2]);
    expect(spawn.mock.calls[3]![2]).toBe(spawn.mock.calls[1]![2]);
    spawn.mockClear();
    view.onEvents(events, events.length, CAM);
    const line = layer.querySelector<HTMLElement>('.gw-line')!;
    expect(line.textContent).toBe(
      'New chainNail and WheelCoffin Nails sets it up. Hearse Wheel sets it off.',
    );
    expect(line.hasAttribute('data-show')).toBe(true);

    pass(view, 0.6);
    expect(spawn).toHaveBeenCalledTimes(2);
    // Off in settings: nothing new, and nothing that was waiting.
    view.onEvents(events, 1, CAM);
    configureUi(ctx, { damageNumbers: false });
    view.onEvents(events, 1, CAM);
    pass(view, 0.6);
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

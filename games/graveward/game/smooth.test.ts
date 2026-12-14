import { describe, expect, it } from 'vitest';
import type { RunView } from '../rules/types';
import { createSmooth } from './smooth';

function fakeView(): RunView {
  const cap = 16;
  return {
    hero: { x: 0, z: 0, yaw: 0.5, moving: true, hp: 10, hpMax: 10 },
    enemies: {
      count: 0,
      id: new Uint32Array(cap),
      kind: new Uint8Array(cap),
      x: new Float32Array(cap),
      z: new Float32Array(cap),
      yaw: new Float32Array(cap),
    },
    bossPhase: 0,
  } as unknown as RunView;
}

describe('createSmooth', () => {
  it('places the hero and the dead between two steps, matched by id', () => {
    const view = fakeView();
    const e = view.enemies;
    const smooth = createSmooth();
    e.count = 2;
    e.id[0] = 7;
    e.x[0] = 1;
    e.id[1] = 9;
    e.x[1] = 5;
    smooth.capture(view);
    // The step: the hero walks, 7 is removed (9 takes its slot and walks), 11 rises.
    (view.hero as { x: number }).x = 1;
    e.id[0] = 9;
    e.x[0] = 6;
    e.id[1] = 11;
    e.x[1] = -3;
    const shown = smooth.present(view, 0.25);
    expect(shown.hero.x).toBeCloseTo(0.25);
    expect(shown.hero.yaw).toBe(0.5);
    expect(shown.enemies.count).toBe(2);
    expect(shown.enemies.x[0]).toBeCloseTo(5.25);
    expect(shown.enemies.x[1]).toBe(-3);
    expect(shown.enemies.id).toBe(e.id);
    // The rules' own view is not touched.
    expect(view.hero.x).toBe(1);
    expect(e.x[0]).toBe(6);
  });

  it('reads fields it does not blend straight from the rules', () => {
    const view = fakeView();
    const smooth = createSmooth();
    smooth.capture(view);
    const shown = smooth.present(view, 0.5);
    (view as { bossPhase: number }).bossPhase = 2;
    (view.hero as { hp: number }).hp = 3;
    view.enemies.count = 4;
    expect(shown.bossPhase).toBe(2);
    expect(shown.hero.hp).toBe(3);
    expect(shown.enemies.count).toBe(4);
  });

  it('does not slide through a teleport, and shows the plain view while held', () => {
    const view = fakeView();
    const smooth = createSmooth();
    smooth.capture(view);
    (view.hero as { x: number }).x = 30;
    expect(smooth.present(view, 0.5).hero.x).toBe(30);
    smooth.hold();
    expect(smooth.present(view, 0.5)).toBe(view);
  });
});

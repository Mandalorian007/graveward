import { describe, expect, it } from 'vitest';
import { createWeight, HOLD_MAX, KICK_M, WEIGHT } from './weight';

const drain = (w: ReturnType<typeof createWeight>): number => {
  let held = 0;
  while (w.hold(1 / 60)) held++;
  return held;
};

describe('weight', () => {
  it('sizes the blow to the event: nothing for chip damage, the most for the Bell-Eater', () => {
    expect(WEIGHT.none.kick + WEIGHT.none.hold).toBe(0);
    expect(WEIGHT.killBurst.hold).toBe(0);
    expect(WEIGHT.killBurst.kick).toBeLessThan(WEIGHT.chainFirst.kick);
    expect(WEIGHT.chainFirst.hold).toBeLessThan(WEIGHT.chainNight.hold);
    expect(WEIGHT.chainNight.hold).toBeLessThanOrEqual(WEIGHT.hurtHeavy.hold);
    expect(WEIGHT.hurtTouch.kick).toBeLessThan(WEIGHT.hurtHeavy.kick);
    expect(WEIGHT.hurtHeavy.kick).toBeLessThan(WEIGHT.hurtBoss.kick);
    expect(WEIGHT.hurtHeavy.hold).toBeLessThan(WEIGHT.hurtBoss.hold);
    for (const b of Object.values(WEIGHT)) {
      expect(b.hold).toBeLessThanOrEqual(HOLD_MAX);
      expect(b.kick).toBeLessThanOrEqual(1);
    }
  });

  it('holds the night for the frames a blow asks for, then lets go', () => {
    const w = createWeight();
    w.land(WEIGHT.chainNight, 1, 0);
    expect(w.holding).toBe(false);
    expect(drain(w)).toBe(Math.ceil(WEIGHT.chainNight.hold * 60));
    expect(w.holding).toBe(false);
    expect(w.hold(1 / 60)).toBe(false);
  });

  it('kicks the camera along the blow, at most KICK_M, and is back within a third of a second', () => {
    const w = createWeight();
    w.land(WEIGHT.hurtBoss, 0, 3);
    expect(w.x).toBeCloseTo(0);
    expect(w.z).toBeCloseTo(KICK_M);
    let far = 0;
    for (let i = 0; i < 20; i++) {
      w.update(1 / 60);
      far = Math.max(far, Math.hypot(w.x, w.z));
    }
    expect(far).toBeLessThanOrEqual(KICK_M);
    expect(Math.hypot(w.x, w.z)).toBeLessThan(KICK_M * 0.05);
  });

  it('never stutters: a crowd biting every tick is held at most once in a while', () => {
    const w = createWeight();
    let held = 0;
    for (let i = 0; i < 120; i++) {
      w.land(WEIGHT.hurtTouch, 1, 0);
      if (w.hold(1 / 60)) held++;
      else w.update(1 / 60);
    }
    // Two seconds of bites: at most a tenth of it held.
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThanOrEqual(12);
  });

  it('a soft blow does not cut a hard kick short', () => {
    const w = createWeight();
    w.land(WEIGHT.hurtBoss, 1, 0);
    w.land(WEIGHT.killBurst, 0, 1);
    expect(w.x).toBeCloseTo(KICK_M);
    expect(w.z).toBeCloseTo(0);
  });

  it('respects the shake setting: off means no kick and no hold; calm halves both', () => {
    const off = createWeight();
    off.setStrength(0, false);
    off.land(WEIGHT.hurtBoss, 1, 0);
    off.land(WEIGHT.bossRise, 0, 0);
    off.update(1 / 60);
    expect(off.x).toBe(0);
    expect(off.z).toBe(0);
    expect(off.hold(1 / 60)).toBe(false);
    const calm = createWeight();
    calm.setStrength(1, true);
    calm.land(WEIGHT.hurtBoss, 1, 0);
    expect(calm.x).toBeCloseTo(KICK_M * 0.5);
    expect(calm.owed).toBeCloseTo(WEIGHT.hurtBoss.hold * 0.5);
  });
});

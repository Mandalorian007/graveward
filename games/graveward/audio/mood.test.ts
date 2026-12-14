import { describe, expect, it } from 'vitest';
import type { RunEvent } from '../rules/types';
import { ELITE_HOLD, GameClock, HOLD_AFTER, holdWanted, NightMood } from './mood';

const rise = (enemyId: number): RunEvent => ({
  type: 'elite-rise',
  enemyId,
  kind: 'grave-knight',
  x: 0,
  z: 0,
});
const kill = (enemyId: number): RunEvent => ({
  type: 'kill',
  enemyId,
  kind: 'grave-knight',
  x: 0,
  z: 0,
});

describe('GameClock', () => {
  it('counts the time between calls', () => {
    const c = new GameClock();
    c.tick(100);
    for (let i = 1; i <= 60; i++) c.tick(100 + i / 60);
    expect(c.now).toBeCloseTo(1, 5);
  });

  it('a pause adds one step at most, however long it was', () => {
    const c = new GameClock(0.1);
    c.tick(0);
    c.tick(0.016);
    c.tick(300.016); // five minutes on the pause menu
    expect(c.now).toBeCloseTo(0.116, 5);
  });

  it('never runs backwards', () => {
    const c = new GameClock();
    c.tick(10);
    c.tick(10.05);
    c.tick(2);
    expect(c.now).toBeCloseTo(0.05, 5);
    c.tick(2.05);
    expect(c.now).toBeCloseTo(0.1, 5);
  });
});

describe('NightMood', () => {
  const night = () => {
    const m = new NightMood();
    m.setScene('night');
    return m;
  };

  it('is the scene mood until the run says otherwise', () => {
    const m = new NightMood();
    expect(m.mood(0)).toBe('silent');
    m.setScene('title');
    expect(m.mood(0)).toBe('title');
    m.setScene('night');
    expect(m.mood(0)).toBe('night');
  });

  it('an elite holds its mood until its own kill', () => {
    const m = night();
    expect(m.onEvent(rise(7), 10)).toBe(true);
    expect(m.mood(10)).toBe('elite');
    expect(m.onEvent(kill(3), 11)).toBe(false);
    expect(m.mood(11)).toBe('elite');
    expect(m.onEvent(kill(7), 12)).toBe(true);
    expect(m.mood(12)).toBe('night');
  });

  it('two elites hold the mood until both are dead', () => {
    const m = night();
    m.onEvent(rise(1), 0);
    m.onEvent(rise(2), 1);
    m.onEvent(kill(1), 2);
    expect(m.mood(2)).toBe('elite');
    m.onEvent(kill(2), 3);
    expect(m.mood(3)).toBe('night');
  });

  it('an elite never seen to die lets go after the hold, in game time', () => {
    const m = night();
    m.onEvent(rise(7), 10);
    expect(m.expire(10 + ELITE_HOLD - 0.01)).toBe(false);
    expect(m.mood(10 + ELITE_HOLD - 0.01)).toBe('elite');
    expect(m.expire(10 + ELITE_HOLD)).toBe(true);
    expect(m.mood(10 + ELITE_HOLD)).toBe('night');
    expect(m.expire(999)).toBe(false);
  });

  it('a long pause does not end the elite mood', () => {
    const m = night();
    const clock = new GameClock();
    let real = 0;
    clock.tick(real);
    m.onEvent(rise(7), clock.now);
    // Ten seconds of play, then ten minutes paused (no calls), then play again.
    for (let i = 0; i < 600; i++) {
      real += 1 / 60;
      clock.tick(real);
    }
    real += 600;
    for (let i = 0; i < 60; i++) {
      real += 1 / 60;
      clock.tick(real);
    }
    expect(clock.now).toBeLessThan(ELITE_HOLD);
    expect(m.expire(clock.now)).toBe(false);
    expect(m.mood(clock.now)).toBe('elite');
  });

  it('more elites than it follows still hold the mood by the timer', () => {
    const m = night();
    for (let i = 0; i < 20; i++) m.onEvent(rise(i), i);
    expect(m.mood(20)).toBe('elite');
    expect(m.expire(19 + ELITE_HOLD)).toBe(true);
    expect(m.mood(19 + ELITE_HOLD)).toBe('night');
  });

  it('the boss outranks an elite, and its death hands back', () => {
    const m = night();
    m.onEvent(rise(1), 0);
    m.onEvent({ type: 'boss', phase: 'rise' }, 1);
    expect(m.mood(1)).toBe('boss');
    m.onEvent({ type: 'boss', phase: 'dead' }, 2);
    expect(m.mood(2)).toBe('elite');
  });

  it('dawn and death end the night music, and a new night clears them', () => {
    const m = night();
    m.onEvent({ type: 'death' }, 5);
    expect(m.mood(5)).toBe('silent');
    m.setScene('night');
    expect(m.mood(0)).toBe('night');
    m.onEvent(rise(1), 0);
    m.onEvent({ type: 'dawn' }, 1);
    expect(m.mood(1)).toBe('dawn');
    m.setScene('night');
    expect(m.mood(0)).toBe('night');
  });

  it('events that are not turns of the night leave the mood alone', () => {
    const m = night();
    expect(m.onEvent({ type: 'shard', xp: 1 }, 0)).toBe(false);
    expect(
      m.onEvent({ type: 'hurt', amount: 3, by: 'shambler', attack: 'touch', x: 0, z: 0 }, 0),
    ).toBe(false);
    expect(m.mood(0)).toBe('night');
  });

  it('a warden who stays past dawn gets the night back', () => {
    const m = night();
    m.onEvent({ type: 'boss', phase: 'rise' }, 1);
    m.onEvent({ type: 'boss', phase: 'dead' }, 2);
    m.onEvent({ type: 'dawn' }, 3);
    expect(m.dawned).toBe(true);
    expect(m.mood(3)).toBe('dawn');
    m.resume();
    expect(m.dawned).toBe(false);
    expect(m.mood(8)).toBe('night');
  });
});

describe('holdWanted', () => {
  it('holds the mix while the engine is paused, whatever the scene', () => {
    expect(holdWanted(true, true, 0)).toBe(true);
    expect(holdWanted(true, false, 0)).toBe(true);
  });

  it('holds a night that has stopped stepping (a panel), and only a night', () => {
    expect(holdWanted(false, true, HOLD_AFTER + 0.01)).toBe(true);
    expect(holdWanted(false, true, 0.02)).toBe(false);
    expect(holdWanted(false, false, 100)).toBe(false);
  });
});

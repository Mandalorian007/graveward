import type { AudioEngine } from '@thunderclap-engine/engine/audio';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LUNGE } from '../rules/lunge';
import { ENEMY_KINDS, type RunEvent, type RunView, type Telegraph } from '../rules/types';
import { BUDGET_BURST, createSoundFor, type Sound } from './index';
import { HOLD_AFTER } from './mood';
import { HOLD_BED } from './music';

interface Play {
  name: string;
  bus: string;
  at: number;
  loop: boolean;
  gain: number;
  pan: number;
  stopped: boolean;
}

/** An engine that records what it is asked to play. Its clock is the (faked) wall clock. */
function fakeEngine() {
  const plays: Play[] = [];
  const scales = new Map<string, number>();
  const state = { paused: false };
  const now = () => performance.now() / 1000;
  const start = (name: string, o: { bus?: string; gain?: number; pan?: number }, loop: boolean) => {
    const p: Play = {
      name,
      bus: o.bus ?? 'sfx',
      at: now(),
      loop,
      gain: o.gain ?? 1,
      pan: o.pan ?? 0,
      stopped: false,
    };
    plays.push(p);
    return {
      stop: () => {
        p.stopped = true;
      },
      setGain: (g: number) => {
        p.gain = g;
      },
      setRate: () => {},
    };
  };
  const audio = {
    get context() {
      return { currentTime: now() };
    },
    state: 'running',
    get paused() {
      return state.paused;
    },
    has: () => false,
    define: () => {},
    prepare: () => Promise.resolve(),
    play: (name: string, o = {}) => start(name, o, false),
    loop: (name: string, o = {}) => start(name, o, true),
    setBusScale: (bus: string, scale: number, _tc: number, key: string) => {
      scales.set(`${bus}:${key}`, scale);
    },
  };
  return { audio: audio as unknown as AudioEngine, plays, scales, state };
}

const hit = (i: number): RunEvent => ({
  type: 'hit',
  enemyId: i,
  x: 0,
  z: 0,
  amount: 5,
  crit: false,
  skill: 'coffin-nails',
});
const kill = (i: number): RunEvent => ({ type: 'kill', enemyId: i, kind: 'shambler', x: 0, z: 0 });
const hurt = (x: number): RunEvent => ({
  type: 'hurt',
  amount: 5,
  by: 'shambler',
  attack: 'touch',
  x,
  z: 0,
});

const tel = (id: number, kind: Telegraph['kind'], x = 0, lunge = false): Telegraph => ({
  id,
  enemyId: id,
  kind,
  x,
  z: 0,
  yaw: 0,
  r: lunge ? LUNGE.halfWidth : 3,
  arc: 1,
  len: lunge ? LUNGE.len : 0,
  t: 0,
  grow: 0,
});
const viewOf = (telegraphs: Telegraph[], bossPhase = 0, bossAbsorbT = 1e9): RunView =>
  ({ telegraphs, bossPhase, bossAbsorbT }) as unknown as RunView;

/** Identity view: world x is screen x. */
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const FRAME = 1000 / 60;

describe('createSound', () => {
  let e: ReturnType<typeof fakeEngine>;
  let sound: Sound;
  let night01 = 0.3;
  let life01 = 1;

  /** Run the night for `seconds`, feeding `each` frame's events. */
  const run = (seconds: number, each?: (frame: number) => RunEvent[]) => {
    const frames = Math.round(seconds * 60);
    for (let f = 0; f < frames; f++) {
      vi.advanceTimersByTime(FRAME);
      const ev = each ? each(f) : [];
      if (ev.length) sound.onEvents(ev, ev.length);
      sound.setIntensity(night01, life01);
    }
  };
  /** One-shots on the sfx bus (the yard's own far-off noises, which the music places, aside). */
  const sfx = (from = 0) =>
    e.plays.filter((p) => p.bus === 'sfx' && !p.loop && p.at >= from && !p.name.startsWith('amb.'));
  const named = (name: string, from = 0) => e.plays.filter((p) => p.name === name && p.at >= from);
  const clock = () => performance.now() / 1000;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'],
    });
    vi.advanceTimersByTime(5000);
    e = fakeEngine();
    sound = createSoundFor(e.audio, () => IDENT);
    night01 = 0.3;
    life01 = 1;
    sound.setMood('night');
  });
  afterEach(() => {
    sound.dispose();
    vi.useRealTimers();
  });

  it('opens the night with the dusk bell, once', () => {
    run(2);
    expect(named('dusk').length).toBe(1);
  });

  it('a crowd is a few starts a second and a bed, however many blows land', () => {
    run(1);
    const from = clock();
    // 300 blows and 30 deaths a second for five seconds.
    run(5, (f) => [
      hit(f),
      hit(f + 1),
      hit(f + 2),
      hit(f + 3),
      hit(f + 4),
      ...(f % 2 ? [kill(f)] : []),
    ]);
    const crowd = sfx(from).filter((p) => p.name.startsWith('hit.') || p.name.startsWith('kill.'));
    expect(crowd.length / 5).toBeLessThanOrEqual(6);
    expect(crowd.length).toBeGreaterThan(5);
    const fray = named('crowd.fray')[0] as Play;
    const bones = named('crowd.bones')[0] as Play;
    expect(fray.loop && bones.loop).toBe(true);
    expect(fray.gain).toBeGreaterThan(0.2);
    expect(bones.gain).toBeGreaterThan(0.15);
    // The yard empties: the beds fall away.
    run(4);
    expect(fray.gain).toBeLessThan(0.05);
    expect(bones.gain).toBeLessThan(0.05);
  });

  it('what the player must hear cuts through a spent budget', () => {
    run(1);
    const from = clock();
    run(3, (f) => {
      const ev: RunEvent[] = [];
      for (let i = 0; i < 12; i++) ev.push(hit(i), kill(i));
      if (f === 100) ev.push(hurt(-8), { type: 'level', level: 2 });
      return ev;
    });
    expect(named('hurt', from).length).toBe(1);
    expect(named('level', from).length).toBe(1);
    // A blow from the left is heard on the left, at full level.
    const h = named('hurt', from)[0] as Play;
    expect(h.pan).toBeLessThan(-0.2);
  });

  it('a hit from far away is as loud as one from close', () => {
    run(1);
    sound.onEvents([hurt(2)], 1);
    run(1);
    sound.onEvents([hurt(60)], 1);
    const [near, far] = named('hurt') as [Play, Play];
    // Only the random level (±10%) and the side differ.
    expect(far.gain / near.gain).toBeGreaterThan(0.8);
    expect(far.pan).toBeGreaterThan(near.pan);
  });

  it('a panel holds the mix: no combat sounds, the music to a bed, and a clean return', () => {
    run(1, (f) => [hit(f)]);
    const fray = named('crowd.fray')[0] as Play;
    // The run freezes (a level-up panel): the scene stops calling.
    vi.advanceTimersByTime((HOLD_AFTER + 0.2) * 1000);
    expect(e.scales.get('music:gw-hold')).toBe(HOLD_BED);
    expect(fray.gain).toBeLessThan(0.001);
    const from = clock();
    vi.advanceTimersByTime(20000);
    expect(sfx(from).length).toBe(0);
    expect(e.plays.filter((p) => p.bus === 'music' && !p.loop && p.at > from + 0.5).length).toBe(0);
    // The panel still clicks.
    sound.ui('pick');
    expect(named('ui.pick', from).length).toBe(1);
    // Back: the first step lets go at once, and nothing bursts out.
    const back = clock();
    run(0.5);
    expect(e.scales.get('music:gw-hold')).toBe(1);
    expect(sfx(back).map((p) => p.name)).toEqual([]);
  });

  it('the pause menu holds the mix, and nothing is started on a paused bus', () => {
    run(1);
    e.state.paused = true;
    vi.advanceTimersByTime(200);
    expect(e.scales.get('music:gw-hold')).toBe(HOLD_BED);
    const from = clock();
    // Anything that reaches the sound while paused is dropped, not queued.
    sound.onEvents([hit(1), kill(1), hurt(0), { type: 'level', level: 3 }], 4);
    sound.watch(viewOf([tel(50, 'charge', 0, true)]));
    vi.advanceTimersByTime(30000);
    expect(sfx(from).length).toBe(0);
    e.state.paused = false;
    const back = clock();
    run(1);
    expect(sfx(back).length).toBe(0);
    expect(e.scales.get('music:gw-hold')).toBe(1);
  });

  it('a long pause does not bank a burst for the crowd', () => {
    run(1);
    e.state.paused = true;
    vi.advanceTimersByTime(60000);
    e.state.paused = false;
    const from = clock();
    run(1, () => [hit(1), hit(2), hit(3), kill(1), kill(2)]);
    const crowd = sfx(from).filter((p) => p.name.startsWith('hit.') || p.name.startsWith('kill.'));
    expect(crowd.length).toBeLessThanOrEqual(BUDGET_BURST[2]! + BUDGET_BURST[3]! + 6);
  });

  it('the title and the end are not held', () => {
    sound.setMood('title');
    vi.advanceTimersByTime(3000);
    expect(e.scales.get('music:gw-hold') ?? 1).toBe(1);
  });

  it('a windup warns once, from its side; a wraith lunge has its own cry', () => {
    run(1);
    const from = clock();
    const tels = [tel(1, 'charge', -10, true), tel(2, 'slam', 10)];
    sound.watch(viewOf(tels));
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(FRAME);
      sound.watch(viewOf(tels));
      sound.setIntensity(night01, life01);
    }
    expect(named('warn.lunge', from).length).toBe(1);
    expect(named('warn.heavy', from).length).toBe(1);
    expect((named('warn.lunge', from)[0] as Play).pan).toBeLessThan(-0.3);
    expect((named('warn.heavy', from)[0] as Play).pan).toBeGreaterThan(0.3);
    run(1.5);
    sound.watch(viewOf([tel(3, 'toll')]));
    expect(named('warn.toll', from).length).toBe(1);
  });

  it('a thrown stone and the grasping earth warn apart, and each lands once', () => {
    run(1);
    const from = clock();
    const stone = tel(10, 'stone', -8);
    const earth = tel(11, 'earth', 8);
    for (let i = 0; i < 90; i++) {
      // Both wind up over a second, land, then lie there for a while.
      const t = Math.min(1, i / 60);
      stone.t = t;
      earth.t = t;
      stone.grow = earth.grow = i > 60 ? (i - 60) / 60 : 0;
      vi.advanceTimersByTime(FRAME);
      sound.watch(viewOf([stone, earth]));
      sound.setIntensity(night01, life01);
    }
    expect(named('warn.stone', from).length).toBe(1);
    expect(named('warn.earth', from).length).toBe(1);
    expect(named('warn.ground', from).length).toBe(0);
    expect(named('hazard.stone', from).length).toBe(1);
    expect(named('hazard.earth', from).length).toBe(1);
    expect((named('hazard.stone', from)[0] as Play).pan).toBeLessThan(-0.3);
    expect((named('hazard.earth', from)[0] as Play).pan).toBeGreaterThan(0.3);
    // The landing comes a second after the warning: on the strike.
    const w = named('warn.stone', from)[0] as Play;
    const l = named('hazard.stone', from)[0] as Play;
    expect(l.at - w.at).toBeGreaterThan(0.9);
    expect(l.at - w.at).toBeLessThan(1.1);
  });

  it("the Grave Knight's lunge has its own warning, known by who winds it up", () => {
    run(1);
    const from = clock();
    const enemies = {
      count: 2,
      id: Uint32Array.from([40, 41]),
      kind: Uint8Array.from([
        ENEMY_KINDS.indexOf('grave-knight'),
        ENEMY_KINDS.indexOf('bell-eater'),
      ]),
    };
    const knight = { ...tel(40, 'charge', -6), r: 1.2, len: 9 };
    sound.watch({ ...viewOf([knight]), enemies } as unknown as RunView);
    run(1);
    const boss = { ...tel(41, 'charge', 6), r: 1.6, len: 14 };
    sound.watch({ ...viewOf([boss]), enemies } as unknown as RunView);
    expect(named('warn.charge', from).length).toBe(1);
    expect(named('warn.heavy', from).length).toBe(1);
    expect(named('warn.lunge', from).length).toBe(0);
  });

  it('a blow turned by gear is heard, from the striker, through a spent budget', () => {
    run(1);
    const from = clock();
    const wards: RunEvent[] = [
      { type: 'ward', by: 'warding-nail', x: -9, z: 0 },
      { type: 'ward', by: 'veiled-helm', x: 0, z: 0 },
      { type: 'ward', by: 'honor-guard', x: 9, z: 0 },
    ];
    run(3, (f) => {
      const ev: RunEvent[] = [];
      for (let i = 0; i < 12; i++) ev.push(hit(i), kill(i));
      if (f === 30 || f === 90 || f === 150) ev.push(wards[(f - 30) / 60] as RunEvent);
      return ev;
    });
    expect(named('ward.nail', from).length).toBe(1);
    expect(named('ward.helm', from).length).toBe(1);
    expect(named('ward.honor', from).length).toBe(1);
    expect((named('ward.nail', from)[0] as Play).pan).toBeLessThan(-0.3);
    expect((named('ward.honor', from)[0] as Play).pan).toBeGreaterThan(0.3);
  });

  it('the Grave Shroud sinks and rises once each, and the lantern mends with one sigh', () => {
    run(1);
    const from = clock();
    const hero = { untouchableT: 0, hp: 20, hpMax: 100, lanternMend: false };
    const look = () => sound.watch({ ...viewOf([]), hero } as unknown as RunView);
    const steps = (n: number) => {
      for (let i = 0; i < n; i++) {
        vi.advanceTimersByTime(FRAME);
        look();
        sound.setIntensity(night01, life01);
      }
    };
    steps(10);
    hero.untouchableT = 2;
    steps(60);
    hero.untouchableT = 0;
    steps(30);
    expect(named('shroud.sink', from).length).toBe(1);
    expect(named('shroud.rise', from).length).toBe(1);
    // Mending starts: one sound, however long it goes on.
    hero.lanternMend = true;
    steps(120);
    expect(named('mend.lantern', from).length).toBe(1);
    // In and out of the light at once is not a nag.
    for (let k = 0; k < 6; k++) {
      hero.lanternMend = k % 2 === 0 ? false : true;
      steps(10);
    }
    expect(named('mend.lantern', from).length).toBe(1);
    // A hero who dies under the earth does not rise.
    hero.untouchableT = 2;
    steps(10);
    hero.hp = 0;
    hero.untouchableT = 0;
    steps(10);
    expect(named('shroud.rise', from).length).toBe(1);
  });

  it('the hide turning a blow clangs', () => {
    run(1);
    sound.watch(viewOf([], 1, 99));
    expect(named('boss.glance').length).toBe(0);
    run(0.5);
    sound.watch(viewOf([], 1, 0));
    expect(named('boss.glance').length).toBe(1);
    // Its clock running on is not another blow.
    sound.watch(viewOf([], 1, 0.016));
    expect(named('boss.glance').length).toBe(1);
  });

  it('low life knells once on the way down, and again only after recovering', () => {
    run(1);
    life01 = 0.25;
    run(6);
    expect(named('low.life').length).toBe(1);
    life01 = 0.35;
    run(1);
    life01 = 0.2;
    run(6);
    expect(named('low.life').length).toBe(1);
    life01 = 0.8;
    run(1);
    life01 = 0.2;
    run(1);
    expect(named('low.life').length).toBe(2);
  });

  it('the boss rising silences the music under it', () => {
    run(1);
    sound.onEvents([{ type: 'boss', phase: 'rise' }], 1);
    expect(named('boss.rise').length).toBe(1);
    expect(e.scales.get('music:gw-sting')).toBeLessThan(0.3);
    run(5);
    expect(e.scales.get('music:gw-sting')).toBe(1);
  });

  it('is silent after dispose', () => {
    run(1);
    sound.dispose();
    const n = e.plays.length;
    sound.onEvents([hurt(0)], 1);
    sound.ui('pick');
    vi.advanceTimersByTime(5000);
    expect(e.plays.length).toBe(n);
    expect(named('crowd.fray')[0]?.stopped).toBe(true);
  });
});

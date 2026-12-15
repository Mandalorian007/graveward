/**
 * The late night, heard by numbers: a real bot night (rules, seeded) is played through
 * `createSoundFor` with an engine that records what it is asked to start. From 8:00, with
 * hundreds of the dead up, the mix must stay a set of separate sounds: few starts a second, a
 * voice pool that never overflows, every ground hazard warned, and what the crowd does carried
 * by the beds and not by one-shots. (Peak and loudness need a real audio context: see the
 * audio log for the offline render.)
 */
import type { AudioEngine } from '@thunderclap-engine/engine/audio';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createRun } from '../rules/run';
import type { RunEvent, RunInput, Telegraph } from '../rules/types';
import { BANK, type SoundName } from './bank';
import { createSoundFor, POOL_SIZE } from './index';

interface Start {
  name: string;
  at: number;
  end: number;
  stopped: boolean;
}

function recorder() {
  const starts: Start[] = [];
  const now = () => performance.now() / 1000;
  const voice = (name: string, rate: number, loop: boolean) => {
    const s: Start = {
      name,
      at: now(),
      end: loop ? 1e9 : now() + BANK[name as SoundName].spec.duration / rate,
      stopped: false,
    };
    if (!loop) starts.push(s);
    return {
      stop: () => {
        s.stopped = true;
        s.end = Math.min(s.end, now());
      },
      setGain: () => {},
      setRate: () => {},
    };
  };
  const audio = {
    get context() {
      return { currentTime: now() };
    },
    state: 'running',
    paused: false,
    has: () => false,
    define: () => {},
    prepare: () => Promise.resolve(),
    play: (name: string, o: { bus?: string; rate?: number } = {}) =>
      o.bus === 'sfx' || o.bus === undefined
        ? voice(name, o.rate ?? 1, false)
        : { stop() {}, setGain() {}, setRate() {} },
    loop: (name: string) => voice(name, 1, true),
    setBusScale: () => {},
  };
  return { audio: audio as unknown as AudioEngine, starts };
}

const DT = 1 / 60;
const FROM = 480;
const UNTIL = 570;

describe('the late night', () => {
  beforeAll(() => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'],
    });
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it('stays a set of separate sounds with hundreds of the dead up', () => {
    const run = createRun({ seed: 7, classId: 'warden' });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const events: RunEvent[] = [];
    const rec = recorder();
    const sound = createSoundFor(rec.audio, () => null);
    sound.setMood('night');
    let time = 0;
    let most = 0;
    let liveMost = 0;
    const warned = new Set<number>();
    const ground = new Set<number>();
    let wardensHurt = 0;
    while (time < UNTIL) {
      const p = run.pending;
      if (p?.kind === 'ended') break;
      if (p) {
        const c = botChoice(run);
        if (!c) break;
        run.choose(c);
        continue;
      }
      run.step(botInput(run, input), DT);
      time += DT;
      const n = run.drainEvents(events);
      if (time < FROM) continue;
      vi.advanceTimersByTime(DT * 1000);
      sound.onEvents(events, n);
      sound.watch(run.view);
      const h = run.view.hero;
      sound.setIntensity(time / 600, h.hp / Math.max(1, h.hpMax));
      most = Math.max(most, run.view.enemies.count);
      for (let i = 0; i < n; i++) if ((events[i] as RunEvent).type === 'hurt') wardensHurt++;
      for (const t of run.view.telegraphs as readonly Telegraph[]) {
        if (t.kind === 'stone' || t.kind === 'earth') ground.add(t.id);
      }
      const now = performance.now() / 1000;
      let live = 0;
      for (let i = rec.starts.length - 1; i >= 0 && i >= rec.starts.length - 80; i--) {
        const s = rec.starts[i] as Start;
        if (s.end > now && !s.stopped) live++;
      }
      liveMost = Math.max(liveMost, live);
    }
    sound.dispose();
    expect(time, 'the bot reached the late night').toBeGreaterThan(FROM + 60);
    // Hundreds of the dead.
    expect(most).toBeGreaterThan(150);

    const seconds = Math.floor(time - FROM);
    const perSecond = new Array<number>(seconds + 1).fill(0);
    const t0 = rec.starts[0]?.at ?? 0;
    let crowd = 0;
    for (const s of rec.starts) {
      if (s.name.startsWith('amb.')) continue;
      const k = Math.min(seconds, Math.floor(s.at - t0));
      perSecond[k] = (perSecond[k] as number) + 1;
      if (/^(hit|kill)\./.test(s.name) && s.name !== 'kill.knight') crowd++;
      if (s.name.startsWith('warn.')) warned.add(Math.floor(s.at * 10));
    }
    const mean = perSecond.reduce((a, b) => a + b, 0) / perSecond.length;
    const worst = Math.max(...perSecond);
    // About a dozen separate sounds a second, never a wash.
    expect(mean).toBeLessThan(16);
    expect(worst).toBeLessThanOrEqual(26);
    // The crowd's blows and deaths stay a few a second; the beds carry the rest.
    expect(crowd / seconds).toBeLessThanOrEqual(5);
    // The pool never overflows.
    expect(liveMost).toBeLessThanOrEqual(POOL_SIZE);
    // The ground hazards came, and were warned. (Rows of three share one warning.)
    expect(ground.size).toBeGreaterThan(5);
    const stoneOrEarth = rec.starts.filter(
      (s) => s.name === 'warn.stone' || s.name === 'warn.earth',
    ).length;
    expect(stoneOrEarth).toBeGreaterThanOrEqual(Math.ceil(ground.size / 3));
    const landed = rec.starts.filter((s) => s.name.startsWith('hazard.')).length;
    expect(landed).toBeGreaterThanOrEqual(Math.ceil(ground.size / 3));
    // Every blow the warden took was heard (hurt has its own gate: at most one per 0.1 s).
    const hurts = rec.starts.filter((s) => s.name === 'hurt').length;
    if (wardensHurt > 0) expect(hurts).toBeGreaterThan(0);
    console.info(
      `late night ${FROM}-${Math.round(time)} s: up to ${most} dead, ${mean.toFixed(1)} starts/s ` +
        `(worst ${worst}), crowd ${(crowd / seconds).toFixed(1)}/s, voices ${liveMost}/${POOL_SIZE}, ` +
        `ground hazards ${ground.size} (warned ${stoneOrEarth}, landed ${landed}), ` +
        `hurt ${hurts}/${wardensHurt}`,
    );
  }, 120_000);
});

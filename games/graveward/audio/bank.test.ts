import { validateSpec } from '@thunderclap-engine/engine/audio';
import { describe, expect, it } from 'vitest';
import {
  BANK,
  LOOP_NAMES,
  SOUND_INDEX,
  SOUND_NAMES,
  SOUND_SECONDS,
  SOUND_TIER,
  type SoundName,
  STATE_VOICE,
  TIER,
  TIER_COUNT,
} from './bank';
import { crowdBoost } from './limit';

/** Every FM ratio and every oscillator's wave and start pitch in a sound. */
function voices(name: (typeof SOUND_NAMES)[number]) {
  const fm: number[] = [];
  const tones: { wave: string; freq: number }[] = [];
  for (const layer of BANK[name].spec.layers) {
    const src = layer.source;
    if (src.type !== 'osc') continue;
    tones.push({ wave: src.wave, freq: src.freq });
    if (src.fm) fm.push(src.fm.ratio);
  }
  return { fm, tones };
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
/** Pitch class 0..11 of a frequency, D = 0. */
const pitchClass = (f: number) => ((Math.round(12 * Math.log2(f / 146.83)) % 12) + 12) % 12;

describe('sound bank', () => {
  it('every spec is valid', () => {
    for (const name of SOUND_NAMES) {
      expect(validateSpec(BANK[name].spec), name).toEqual([]);
    }
  });

  it('indexes are dense and in order', () => {
    SOUND_NAMES.forEach((n, i) => {
      expect(SOUND_INDEX[n]).toBe(i);
      expect(SOUND_SECONDS[i]).toBe(BANK[n].spec.duration);
    });
  });

  it('levels and limits are sane', () => {
    for (const name of SOUND_NAMES) {
      const e = BANK[name];
      expect(e.gain, name).toBeGreaterThan(0);
      expect(e.gain, name).toBeLessThanOrEqual(1);
      expect(e.maxVoices, name).toBeGreaterThanOrEqual(1);
      expect(e.priority, name).toBeGreaterThanOrEqual(0);
      expect(e.priority, name).toBeLessThanOrEqual(3);
      expect(e.gate.minGap, name).toBeGreaterThanOrEqual(0);
      // Nothing but the bells and the big moments rings longer than five seconds.
      expect(e.spec.duration, name).toBeLessThanOrEqual(8);
    }
  });

  it('the horde sounds are rate-limited and cheap', () => {
    for (const name of SOUND_NAMES) {
      if (!/^(hit|kill\.(bones|wraith|brute)|state|shard)/.test(name)) continue;
      const e = BANK[name];
      expect(e.gate.minGap, name).toBeGreaterThanOrEqual(0.03);
      expect(e.spec.duration, name).toBeLessThan(0.7);
      expect(e.priority, name).toBeLessThanOrEqual(1);
    }
  });

  it('loops are the ambience and the music beds', () => {
    expect([...LOOP_NAMES].sort()).toEqual([
      'amb.wind',
      'crowd.bones',
      'crowd.fray',
      'mx.dawn',
      'mx.dread',
      'mx.drone',
    ]);
  });

  it('what the player must hear is in the top tier, and the crowd is below the casts', () => {
    const tier = (n: SoundName) => SOUND_TIER[SOUND_INDEX[n]];
    for (const n of [
      'hurt',
      'warn.lunge',
      'warn.heavy',
      'warn.toll',
      'low.life',
      'level',
      'boss.rise',
      'boss.rage',
      'boss.glance',
      'boss.dead',
      'chain.grave.first',
      'dusk',
      'dawn',
      'death',
      'warn.stone',
      'warn.earth',
      'warn.charge',
      'hazard.stone',
      'hazard.earth',
      'ward.nail',
      'ward.helm',
      'ward.honor',
      'gear.plate',
      'shroud.sink',
      'shroud.rise',
      'mend.lantern',
    ] as SoundName[]) {
      expect(tier(n), n).toBe(TIER.must);
    }
    // The axe is the build paying out in the crowd, beside the chains.
    expect(tier('gear.axe')).toBe(TIER.payoff);
    expect(SOUND_TIER.length).toBe(SOUND_NAMES.length);
    expect(tier('chain.pinned')).toBe(TIER.payoff);
    expect(tier('chain.pinned.small')).toBe(TIER.payoff);
    expect(tier('cast.arc')).toBe(TIER.cast);
    expect(tier('kill.bones')).toBe(TIER.kill);
    expect(tier('hit.arc')).toBe(TIER.hit);
    expect(tier('state.pinned')).toBe(TIER.state);
    expect(tier('shard')).toBe(TIER.shard);
    for (const t of SOUND_TIER) expect(t).toBeLessThan(TIER_COUNT);
  });

  it('a chain has three sizes, each shorter than the last', () => {
    for (const s of ['grave', 'pinned', 'candle', 'named']) {
      const small = BANK[`chain.${s}.small` as SoundName].spec.duration;
      const mid = BANK[`chain.${s}` as SoundName].spec.duration;
      const first = BANK[`chain.${s}.first` as SoundName].spec.duration;
      expect(small, s).toBeLessThan(mid * 0.6);
      expect(mid, s).toBeLessThan(first * 0.6);
    }
  });

  it('each state has one voice, in its tick and both its stingers', () => {
    const { grave, pinned, candlelight, named } = STATE_VOICE;
    for (const name of pinned.sounds) {
      const v = voices(name);
      expect(v.fm.length, name).toBeGreaterThan(0);
      for (const r of v.fm) expect(r, name).toBeCloseTo(pinned.fm);
      // Iron rings on A and E (the first stinger passes through D).
      for (const t of v.tones) expect([7, 2, 0], `${name} ${t.freq}`).toContain(pitchClass(t.freq));
    }
    for (const name of named.sounds) {
      const v = voices(name);
      expect(v.fm.length, name).toBeGreaterThan(0);
      for (const r of v.fm) expect(r, name).toBeCloseTo(named.fm);
    }
    for (const name of grave.sounds) {
      const v = voices(name);
      expect(v.fm, name).toEqual([]);
      // Low, and rooted on D: a D below 150 Hz, and something under 80 Hz. (The first stinger's
      // buried bell brings its own partials, so not every tone is a D or an A.)
      expect(Math.min(...v.tones.map((t) => t.freq)), name).toBeLessThan(80);
      expect(
        v.tones.some((t) => t.freq < 150 && pitchClass(t.freq) === 0),
        name,
      ).toBe(true);
    }
    for (const name of candlelight.sounds) {
      const v = voices(name);
      expect(v.fm, name).toEqual([]);
      expect(
        v.tones.some((t) => t.wave === 'triangle' && pitchClass(t.freq) === 0),
        name,
      ).toBe(true);
      // D major: D, F sharp, A.
      for (const t of v.tones) expect([0, 4, 7], `${name} ${t.freq}`).toContain(pitchClass(t.freq));
    }
  });

  it('nothing else speaks in a state voice', () => {
    const own = new Set<string>(Object.values(STATE_VOICE).flatMap((v) => v.sounds));
    for (const name of SOUND_NAMES) {
      if (own.has(name)) continue;
      for (const r of voices(name).fm) {
        expect(near(r, STATE_VOICE.pinned.fm), `${name} uses the iron of Pinned`).toBe(false);
        expect(near(r, STATE_VOICE.named.fm), `${name} uses the glint of Named`).toBe(false);
      }
    }
  });

  it('what hurts or helps the warden never borrows a state voice', () => {
    // The warnings, the hazards landing, the gear that turns a blow, the shroud and the lantern:
    // none is FM (Pinned and Named are), none is a warm triangle in D major (Candlelight), and
    // none is a low D (a fresh grave).
    const names = SOUND_NAMES.filter((n) => /^(warn|hazard|ward|shroud|mend)\./.test(n));
    expect(names.length).toBeGreaterThanOrEqual(13);
    for (const name of names) {
      const v = voices(name);
      expect(v.fm, name).toEqual([]);
      for (const t of v.tones) {
        if (t.wave === 'triangle') {
          expect([0, 4, 7], `${name} ${t.freq}`).not.toContain(pitchClass(t.freq));
        }
        if (t.freq < 160) expect(pitchClass(t.freq), `${name} ${t.freq}`).not.toBe(0);
      }
    }
  });

  it('each new hazard and gear sound is its own recipe', () => {
    // Two sounds that are meant to be told apart must not be the same layers.
    const recipe = (n: SoundName) => JSON.stringify(BANK[n].spec.layers);
    const set = [
      'warn.stone',
      'warn.earth',
      'warn.charge',
      'warn.lunge',
      'warn.heavy',
      'hazard.stone',
      'hazard.earth',
      'ward.nail',
      'ward.helm',
      'ward.honor',
      'gear.axe',
      'gear.plate',
      'shroud.sink',
      'shroud.rise',
      'mend.lantern',
    ] as SoundName[];
    expect(new Set(set.map(recipe)).size).toBe(set.length);
    // A warning lasts as long as the windup it counts down (1 s), give or take the strike.
    for (const n of ['warn.stone', 'warn.earth', 'warn.charge'] as SoundName[]) {
      expect(BANK[n].spec.duration, n).toBeGreaterThanOrEqual(1);
      expect(BANK[n].spec.duration, n).toBeLessThanOrEqual(1.2);
    }
  });

  it('a horde at full crowd boost is no louder than a chain stinger', () => {
    const top = crowdBoost(1000);
    const stinger = Math.max(...Object.values(STATE_VOICE).map((v) => BANK[v.sounds[1]].gain));
    for (const name of SOUND_NAMES) {
      if (!/^(hit|kill\.(bones|wraith|brute)|state|shard)/.test(name)) continue;
      expect(BANK[name].gain * top, name).toBeLessThanOrEqual(stinger + 1e-9);
      // And each may speak at most 20 times a second.
      const g = BANK[name].gate as { burst?: number; window?: number };
      expect(g.burst, name).toBeDefined();
      expect((g.burst as number) / (g.window ?? 0.5), name).toBeLessThanOrEqual(20);
    }
  });
});

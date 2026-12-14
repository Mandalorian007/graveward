import { validateSpec } from '@thunderclap-engine/engine/audio';
import { describe, expect, it } from 'vitest';
import { BANK, LOOP_NAMES, SOUND_INDEX, SOUND_NAMES, SOUND_SECONDS } from './bank';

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
    expect([...LOOP_NAMES].sort()).toEqual(['amb.wind', 'mx.dawn', 'mx.dread', 'mx.drone']);
  });
});

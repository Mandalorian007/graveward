/**
 * The music director: turns `score.ts` plans into voices. A 100 ms timer schedules every note
 * of the coming bar ahead on the audio clock (`play(..., { delay })`), so timing holds steady
 * whatever the frame rate. Four looping beds (drone, dread, dawn, wind) run the whole time and
 * only their gains move, on slow ramps, so moods cross-fade rather than cut.
 */
import type { AudioEngine, Voice } from '@thunderclap-engine/engine/audio';
import { BANK, NOTE_BASE, type SoundName } from './bank';
import type { MusicMood } from './index';
import {
  BEATS,
  barSeconds,
  dangerOf,
  type Inst,
  LAYERS,
  layerGains,
  planBar,
  tensionOf,
} from './score';

const TICK_MS = 100;
const LOOKAHEAD = 0.5;
const HUSH_SLOTS = 24;

const LAYER_SOUND: Readonly<Record<(typeof LAYERS)[number], SoundName>> = {
  drone: 'mx.drone',
  dread: 'mx.dread',
  dawn: 'mx.dawn',
  wind: 'amb.wind',
};

const INST_SOUND: Readonly<Record<Inst, SoundName>> = {
  bell: 'mn.bell',
  toll: 'mn.toll',
  glass: 'mn.glass',
  string: 'mn.string',
  drum: 'mn.drum',
  heart: 'mn.heart',
  creak: 'amb.creak',
  rise: 'amb.rise',
  crow: 'amb.crow',
};

export interface MusicDirector {
  setMood(mood: MusicMood): void;
  setIntensity(night01: number, life01: number): void;
  readonly mood: MusicMood;
  readonly tension: number;
  readonly danger: number;
  dispose(): void;
}

export function createMusic(audio: AudioEngine, seed = 1): MusicDirector {
  let mood: MusicMood = 'silent';
  let night = 0;
  let life = 1;
  let tension = tensionOf(0, 1);
  let danger = 0;
  let bar = 0;
  let nextBarAt = -1;
  let disposed = false;
  const beds: (Voice | null)[] = LAYERS.map(() => null);
  const target = new Float32Array(LAYERS.length);
  const recent: (Voice | null)[] = new Array(HUSH_SLOTS).fill(null);
  let recentAt = 0;

  const startBeds = () => {
    LAYERS.forEach((l, i) => {
      if (beds[i]) return;
      const name = LAYER_SOUND[l];
      const entry = BANK[name];
      beds[i] = audio.loop(name, { bus: entry.bus, gain: 0.0001, fadeIn: 0.05 });
    });
  };

  const applyBeds = (ramp: number) => {
    layerGains(mood, tension, target);
    for (let i = 0; i < LAYERS.length; i++) {
      const v = beds[i];
      if (!v) continue;
      const entry = BANK[LAYER_SOUND[LAYERS[i] as (typeof LAYERS)[number]]];
      v.setGain(Math.max(0.0001, (target[i] as number) * entry.gain), ramp);
    }
  };

  const hush = (fade: number) => {
    for (let i = 0; i < HUSH_SLOTS; i++) {
      recent[i]?.stop(fade);
      recent[i] = null;
    }
  };

  const scheduleBar = (at: number, now: number) => {
    const notes = planBar(mood, bar, tension, danger, seed);
    const spb = barSeconds(mood, tension) / BEATS;
    for (const n of notes) {
      const name = INST_SOUND[n.inst];
      const entry = BANK[name];
      const base = (NOTE_BASE as Partial<Record<SoundName, number>>)[name];
      const rate = base !== undefined && base > 0 ? 2 ** ((n.midi - base) / 12) : 1;
      const v = audio.play(name, {
        bus: entry.bus,
        gain: entry.gain * n.gain,
        rate,
        pan: n.pan,
        delay: Math.max(0, at + n.beat * spb - now),
        priority: entry.priority,
      });
      if (entry.bus === 'music') {
        recent[recentAt] = v;
        recentAt = (recentAt + 1) % HUSH_SLOTS;
      }
    }
    bar++;
  };

  const tick = () => {
    if (disposed) return;
    const want = tensionOf(night, life);
    // Ease: the music never lurches with one hit.
    tension += (want - tension) * 0.05;
    danger += (dangerOf(life) - danger) * 0.15;
    applyBeds(1.2);
    const ctx = audio.context;
    if (!ctx || audio.state !== 'running' || mood === 'silent') {
      nextBarAt = -1;
      return;
    }
    const now = ctx.currentTime;
    if (nextBarAt < now - 0.25) nextBarAt = now + 0.1;
    while (nextBarAt < now + LOOKAHEAD) {
      const at = nextBarAt;
      nextBarAt += barSeconds(mood, tension);
      scheduleBar(at, now);
    }
  };

  const timer = setInterval(tick, TICK_MS);

  return {
    get mood() {
      return mood;
    },
    get tension() {
      return tension;
    },
    get danger() {
      return danger;
    },
    setMood(m) {
      if (m === mood || disposed) return;
      const was = mood;
      mood = m;
      if (m !== 'silent') startBeds();
      // A new mood starts its own phrase; what was ringing fades under it.
      hush(was === 'silent' ? 0.1 : 1.5);
      bar = 0;
      nextBarAt = -1;
      applyBeds(m === 'silent' ? 1.5 : 2.5);
    },
    setIntensity(n, l) {
      night = n;
      life = l;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(timer);
      hush(0.6);
      for (let i = 0; i < beds.length; i++) {
        beds[i]?.stop(0.8);
        beds[i] = null;
      }
    },
  };
}

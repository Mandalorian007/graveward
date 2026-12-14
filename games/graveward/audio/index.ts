/**
 * C12: `createSound`, everything the night sounds like. Owned by the audio lane.
 *
 * All of it is procedural: `bank.ts` describes every sound as layers of oscillators and seeded
 * noise, which the engine renders once into buffers. `onEvents` maps run events to sounds
 * (`route.ts`), folds a frame's worth of the same sound into one louder play, rate-limits each
 * sound (`limit.ts`) and shares one pool of voices among all one-shots, so three hundred dead
 * dying at once is a rich clatter and never a clipped machine gun. The music (`music.ts`,
 * `score.ts`) is generative and follows the night: `setIntensity` every frame, `setMood` from
 * the scene, and the run's own events (an elite, the boss, dawn, death) move it too.
 *
 * Everything plays through the engine's buses (music, sfx, ui), so the settings volumes apply.
 */
import type { AudioEngine, Voice } from '@thunderclap-engine/engine/audio';
import type { GwCtx } from '../game/ctx';
import type { RunEvent } from '../rules/types';
import { BANK, SOUND_INDEX, SOUND_NAMES, SOUND_SECONDS, type SoundName } from './bank';
import { FrameBatch, RateGate, VoicePool } from './limit';
import { createMusic, type MusicDirector } from './music';
import { newCues, routeEvent } from './route';

export type MusicMood = 'title' | 'night' | 'elite' | 'boss' | 'dawn' | 'silent';
export type UiSound = 'hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close';

export interface Sound {
  onEvents(events: readonly RunEvent[], count: number): void;
  setIntensity(night01: number, life01: number): void;
  setMood(mood: MusicMood): void;
  ui(kind: UiSound): void;
  dispose(): void;
}

/** One-shot voices playing at once, across every sound (music and UI are not counted). */
export const POOL_SIZE = 28;
/** Seconds the elite mood holds if the elite is never seen to die. */
const ELITE_HOLD = 45;
/** Half the width of the view at the hero's depth, in world units: the edge of the stereo field. */
const HALF_VIEW = 14;

const UI_SOUND: Readonly<Record<UiSound, SoundName>> = {
  hover: 'ui.hover',
  pick: 'ui.pick',
  reroll: 'ui.reroll',
  banish: 'ui.banish',
  open: 'ui.open',
  close: 'ui.close',
};

/** Stingers that duck the music for a moment so they read. */
const DUCKS: ReadonlySet<SoundName> = new Set<SoundName>([
  'chain.grave.first',
  'chain.pinned.first',
  'chain.candle.first',
  'chain.named.first',
  'level',
  'union',
  'vow',
  'boss.rise',
  'boss.dead',
  'elite.rise',
  'death',
]);

/** Register every sound with the engine (once per engine) and start rendering them. */
export function defineSounds(audio: AudioEngine): void {
  for (const name of SOUND_NAMES) {
    if (audio.has(name)) continue;
    const e = BANK[name];
    audio.define(name, e.spec, { maxVoices: e.maxVoices, priority: e.priority });
  }
  void audio.prepare(SOUND_NAMES).catch(() => {});
}

export function createSound(ctx: GwCtx): Sound {
  return createSoundFor(ctx.audio, () => ctx.camera.view);
}

/**
 * The same, for any engine and any view: `view` returns a column-major view matrix (for the
 * stereo position of world sounds) or null to play everything centred.
 */
export function createSoundFor(audio: AudioEngine, view: () => ArrayLike<number> | null): Sound {
  defineSounds(audio);
  const keys = SOUND_NAMES.length;
  const gate = new RateGate(SOUND_NAMES.map((n) => BANK[n].gate));
  const batch = new FrameBatch(keys);
  const pool = new VoicePool(POOL_SIZE);
  const slots: (Voice | null)[] = new Array(POOL_SIZE).fill(null);
  const cues = newCues(3);
  const music: MusicDirector = createMusic(audio, 1 + Math.floor(Math.random() * 1e6));

  let sceneMood: MusicMood = 'silent';
  let boss = false;
  let ended = false;
  const elites: number[] = [];
  let eliteUntil = 0;
  let shardStreak = 0;
  let lastShardAt = -1;
  let duckTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const clock = () => performance.now() / 1000;

  const mood = (): MusicMood => {
    if (sceneMood !== 'night') return sceneMood;
    if (ended) return 'silent';
    if (boss) return 'boss';
    if (elites.length > 0 && clock() < eliteUntil) return 'elite';
    return 'night';
  };
  const syncMood = () => music.setMood(mood());

  const duck = () => {
    audio.setBusScale('music', 0.45, 0.08, 'gw-sting');
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(() => {
      duckTimer = null;
      audio.setBusScale('music', 1, 0.6, 'gw-sting');
    }, 1400);
  };

  /** One sound, through the gate and the pool, at `gain`, `pan` and `rate`. */
  const fire = (key: number, gain: number, pan: number, rate: number, now: number) => {
    const name = SOUND_NAMES[key] as SoundName;
    const e = BANK[name];
    if (!gate.allow(key, now)) return;
    const jitter = e.vary > 0 ? 2 ** (((Math.random() * 2 - 1) * e.vary) / 12) : 1;
    const r = rate * jitter;
    const slot = pool.acquire(now, e.priority, (SOUND_SECONDS[key] as number) / r);
    if (slot < 0) return;
    if (pool.stole) slots[slot]?.stop(0.03);
    slots[slot] = audio.play(name, {
      bus: e.bus,
      gain: e.gain * gain * (0.9 + Math.random() * 0.2),
      rate: r,
      pan,
      priority: e.priority,
    });
    if (DUCKS.has(name)) duck();
  };

  let frameNow = 0;
  const flush = (key: number, _count: number, gain: number, pan: number, rate: number) => {
    fire(key, gain, pan, rate, frameNow);
  };

  /** Stereo position and level of a world point, from the camera. */
  let outPan = 0;
  let outGain = 1;
  const place = (x: number, z: number) => {
    const m = view();
    if (!m) {
      outPan = 0;
      outGain = 1;
      return;
    }
    const vx = (m[0] as number) * x + (m[8] as number) * z + (m[12] as number);
    const a = Math.abs(vx);
    outPan = Math.max(-1, Math.min(1, vx / HALF_VIEW)) * 0.75;
    outGain = a <= HALF_VIEW ? 1 : Math.max(0.35, 1 - (a - HALF_VIEW) / 20);
  };

  return {
    onEvents(events, count) {
      if (disposed) return;
      const now = clock();
      let moodDirty = false;
      for (let i = 0; i < count; i++) {
        const e = events[i] as RunEvent;
        // The music follows the night's big turns.
        if (e.type === 'elite-rise') {
          if (elites.length < 8) elites.push(e.enemyId);
          eliteUntil = now + ELITE_HOLD;
          moodDirty = true;
        } else if (e.type === 'kill' && elites.length > 0) {
          const j = elites.indexOf(e.enemyId);
          if (j >= 0) {
            elites.splice(j, 1);
            moodDirty = true;
          }
        } else if (e.type === 'boss') {
          boss = e.phase === 'rise';
          moodDirty = true;
        } else if (e.type === 'dawn') {
          sceneMood = 'dawn';
          moodDirty = true;
        } else if (e.type === 'death') {
          ended = true;
          moodDirty = true;
        } else if (e.type === 'shard') {
          shardStreak = now - lastShardAt < 0.6 ? shardStreak + 1 : 0;
          lastShardAt = now;
        }
        const n = routeEvent(e, cues, shardStreak);
        for (let c = 0; c < n; c++) {
          const cue = cues[c]!;
          if (cue.spatial) place(cue.x, cue.z);
          else {
            outPan = 0;
            outGain = 1;
          }
          batch.add(SOUND_INDEX[cue.name], cue.gain * outGain, outPan, cue.rate);
        }
      }
      if (batch.size > 0) {
        frameNow = now;
        batch.each(flush);
        batch.clear();
      }
      if (moodDirty) syncMood();
    },
    setIntensity(night01, life01) {
      music.setIntensity(night01, life01);
      if (elites.length > 0 && music.mood === 'elite' && clock() >= eliteUntil) {
        elites.length = 0;
        syncMood();
      }
    },
    setMood(m) {
      if (disposed) return;
      sceneMood = m;
      if (m === 'night' || m === 'title') {
        boss = false;
        ended = false;
        elites.length = 0;
      }
      syncMood();
    },
    ui(kind) {
      if (disposed) return;
      const name = UI_SOUND[kind];
      const key = SOUND_INDEX[name];
      if (!gate.allow(key, clock())) return;
      const e = BANK[name];
      audio.play(name, { bus: e.bus, gain: e.gain, priority: e.priority });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      music.dispose();
      if (duckTimer) clearTimeout(duckTimer);
      audio.setBusScale('music', 1, 0.3, 'gw-sting');
      gate.reset();
      pool.reset();
      slots.fill(null);
    },
  };
}

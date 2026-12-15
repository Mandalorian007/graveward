/**
 * C12: `createSound`, everything the night sounds like. Owned by the audio lane.
 *
 * All of it is procedural: `bank.ts` describes every sound as layers of oscillators and seeded
 * noise, which the engine renders once into buffers. `onEvents` maps run events to sounds
 * (`route.ts`) and `watch` reads what has no event (a windup beginning, the Bell-Eater's hide
 * turning a blow). The music (`music.ts`, `score.ts`) is generative and follows the night:
 * `setIntensity` every frame, `setMood` from the scene, and the run's own events (an elite, the
 * boss, dawn, death) move it too.
 *
 * Three hundred dead dying at once must be a rich clatter and never a wash, so the mix is
 * budgeted by what matters to the player (`limit.ts`, `TIER` in `bank.ts`):
 * - a frame's worth of one sound folds into one louder play, and each sound has a rate gate;
 * - each tier has a budget of starts a second: what the player must hear (hurt, a warning, low
 *   life, level up, a first chain, the boss) is never refused; the crowd's blows, deaths and
 *   states get two or so starts a second each;
 * - the rest of the crowd is two looping beds (`crowd.fray`, `crowd.bones`) whose level follows
 *   how many blows land and how many of the dead fall each second, and which step back for a
 *   moment whenever a must-hear sound speaks;
 * - one pool of voices is shared by every one-shot, and a lower tier never takes a higher's.
 *
 * Under a panel, the pause menu or a hidden tab the mix is held (`holdWanted`): the music falls
 * to a low bed, the crowd goes silent and nothing is started on a paused bus, so nothing can
 * queue up and burst out on resume.
 *
 * Everything plays through the engine's buses (music, sfx, ui), so the settings volumes apply.
 */
import type { AudioEngine, Voice } from '@thunderclap-engine/engine/audio';
import { NIGHT_EVENTS } from '../content/night';
import type { GwCtx } from '../game/ctx';
import {
  ENEMY_KINDS,
  type EnemyKind,
  type RunEvent,
  type RunView,
  type Telegraph,
} from '../rules/types';
import {
  BANK,
  SOUND_INDEX,
  SOUND_NAMES,
  SOUND_SECONDS,
  SOUND_TIER,
  type SoundName,
  TIER,
  TIER_COUNT,
} from './bank';
import {
  Budget,
  CrowdMeter,
  crowdLevel,
  Deferred,
  FrameBatch,
  RateGate,
  StartCap,
  VoicePool,
} from './limit';
import { GameClock, holdWanted, NightMood } from './mood';
import { createMusic, type MusicDirector } from './music';
import { ChainSizer, type Cue, LANDING_SOUND, newCues, routeEvent, telegraphSound } from './route';
import { NIGHT_SECONDS } from './score';

export type MusicMood = 'title' | 'night' | 'elite' | 'boss' | 'dawn' | 'silent';
export type UiSound = 'hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close';

export interface Sound {
  onEvents(events: readonly RunEvent[], count: number): void;
  /**
   * What the run shows that has no event: call once per simulated step with the run's view. A
   * windup that has just begun gives its warning; a thrown headstone or the grasping earth
   * sounds as it lands; the Bell-Eater's hide turning a blow clangs; the Grave Shroud's sinking
   * and rising, and the lantern starting to mend, each have their sound.
   */
  watch(view: RunView): void;
  setIntensity(night01: number, life01: number): void;
  setMood(mood: MusicMood): void;
  ui(kind: UiSound): void;
  dispose(): void;
}

/** One-shot voices playing at once, across every sound (music and UI are not counted). */
export const POOL_SIZE = 28;
/**
 * Starts a second each tier may make, and how many it may make at once (`TIER` order: shard,
 * state, hit, kill, cast, payoff, must). Late in the night this is the whole mix: about a
 * dozen separate sounds a second, with the crowd beds carrying the rest.
 */
export const BUDGET_PER_SECOND: readonly number[] = [
  2,
  1.2,
  2.5,
  2,
  3,
  2.5,
  Number.POSITIVE_INFINITY,
];
export const BUDGET_BURST: readonly number[] = [2, 2, 3, 2, 3, 3, Number.POSITIVE_INFINITY];
/**
 * The most one-shots the mix starts in any one second, every tier together: past this a fight
 * is a wash, not a set of sounds. Enforced by `StartCap`, so no night can go over it.
 */
export const STARTS_PER_SECOND = 26;
/**
 * The room each sound leaves for what matters more as a second fills (`StartCap`): the yard's
 * own noises go first, then the crowd, the casts, the ground hazards landing, the payoffs, the
 * rest of what must be heard; a warning leaves none, and is deferred, never dropped, when the
 * second is full (`isWarning`).
 */
export const CAP_RESERVE = {
  shard: 10,
  state: 9,
  hit: 8,
  kill: 7,
  cast: 6,
  landing: 5,
  payoff: 4,
  must: 2,
  warning: 0,
} as const;
/** Warnings: an attack winding up. They are never dropped by the mix's budget. */
export const isWarning = (name: string): boolean => name.startsWith('warn.');
/** How many refused warnings may wait for room at once (more than the gates let start in 1 s). */
export const WARN_QUEUE = 32;
/** The room `name`, of tier `tier`, leaves in the second (`CAP_RESERVE`). */
export function capReserve(name: string, tier: number): number {
  if (isWarning(name)) return CAP_RESERVE.warning;
  if (name.startsWith('hazard.')) return CAP_RESERVE.landing;
  switch (tier) {
    case TIER.shard:
      return CAP_RESERVE.shard;
    case TIER.state:
      return CAP_RESERVE.state;
    case TIER.hit:
      return CAP_RESERVE.hit;
    case TIER.kill:
      return CAP_RESERVE.kill;
    case TIER.cast:
      return CAP_RESERVE.cast;
    case TIER.payoff:
      return CAP_RESERVE.payoff;
    default:
      return CAP_RESERVE.must;
  }
}
const KEY_RESERVE: readonly number[] = SOUND_NAMES.map((n, i) =>
  capReserve(n, SOUND_TIER[i] as number),
);
/** Blows a second, and deaths a second, at which each crowd bed is at its full level. */
export const FRAY_FULL = 260;
export const BONES_FULL = 30;
/** The crowd beds' level while a must-hear sound speaks, and for how long (seconds). */
const CROWD_DUCK = 0.4;
const CROWD_DUCK_FOR = 0.7;
/** Seconds between two updates of the crowd beds. */
const CROWD_EVERY = 0.1;
/** Life below which the low-life knell sounds, and above which it is armed again. */
export const LOW_LIFE = 0.3;
export const LOW_LIFE_REARM = 0.42;
/** Game seconds after dawn before a night that is still running takes its music back. */
const STAY_AFTER = 4;
/** Game seconds between two shards that still count as one streak. */
const SHARD_STREAK_GAP = 0.6;
/** Shards' mending is voiced once it adds up to `MEND_CUE` life within `MEND_WINDOW` seconds. */
const MEND_CUE = 2;
const MEND_WINDOW = 1.5;
/** Half the width of the view at the hero's depth, in world units: the edge of the stereo field. */
const HALF_VIEW = 14;
const HOLD_TICK_MS = 100;
/** Ground hazards remembered as landed (more than can be on the ground at once). */
const LANDED_RING = 32;

const UI_SOUND: Readonly<Record<UiSound, SoundName>> = {
  hover: 'ui.hover',
  pick: 'ui.pick',
  reroll: 'ui.reroll',
  banish: 'ui.banish',
  open: 'ui.open',
  close: 'ui.close',
};

/** Stingers that duck the music so they read: how far down, and for how long (ms). */
const DUCKS: Readonly<Partial<Record<SoundName, readonly [number, number]>>> = {
  'chain.grave.first': [0.45, 1400],
  'chain.pinned.first': [0.45, 1400],
  'chain.candle.first': [0.45, 1400],
  'chain.named.first': [0.45, 1400],
  level: [0.45, 1400],
  union: [0.45, 1400],
  vow: [0.45, 1400],
  'low.life': [0.5, 1000],
  // The peak of the night: the music all but stops for the rising, then comes in under it.
  'boss.rise': [0.25, 4200],
  'boss.rage': [0.4, 2000],
  'boss.dead': [0.35, 2600],
  'elite.rise': [0.45, 1800],
  death: [0.45, 1400],
};

/** The kind of the enemy with id `id`, or null when it is not in the view. */
function kindOf(v: RunView, id: number): EnemyKind | null {
  const en = v.enemies;
  if (!en || id <= 0) return null;
  for (let i = 0; i < en.count; i++) {
    if (en.id[i] === id) return ENEMY_KINDS[en.kind[i] as number] ?? null;
  }
  return null;
}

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
  const budget = new Budget(BUDGET_PER_SECOND, BUDGET_BURST);
  const pool = new VoicePool(POOL_SIZE);
  const cap = new StartCap(STARTS_PER_SECOND);
  const waiting = new Deferred(WARN_QUEUE);
  const slots: (Voice | null)[] = new Array(POOL_SIZE).fill(null);
  const cues = newCues(3);
  const chains = new ChainSizer();
  const music: MusicDirector = createMusic(audio, 1 + Math.floor(Math.random() * 1e6));

  const night = new NightMood();
  /**
   * Game time, for what follows the run and not the wall (the elite mood's hold, a shard
   * streak, a chain's size): it only advances while the scene calls `setIntensity`, which a
   * frozen run does not.
   */
  const game = new GameClock();
  let shardStreak = 0;
  /** Life shards have mended since `mendSince` (game seconds), toward the next soft cue. */
  let mendHeld = 0;
  let mendSince = -9;
  let lastShardAt = -1;
  let duckTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  // The hold: the scene's mood is a night, and whether the run is stepping.
  let inNight = false;
  let held = false;
  let lastStepAt = -1e9;
  // What the night itself cues.
  let duskDue = false;
  let nextSetPiece = 0;
  let minute = 0;
  let lowArmed = true;
  let dawnAt = -1;
  // What `watch` remembers.
  let telTop = -1;
  let absorbT = 1e9;
  const landed = new Int32Array(LANDED_RING).fill(-1);
  let landedHead = 0;
  let shroudT = 0;
  let mending = false;

  // The crowd beds.
  const hits = new CrowdMeter();
  const kills = new CrowdMeter();
  let fray: Voice | null = null;
  let bones: Voice | null = null;
  let crowdAt = 0;
  let crowdDuckUntil = -1;

  /**
   * The limiter's clock is the audio clock: voices live on it, so when the engine suspends the
   * context (tab hidden) the gate and the pool stop with the voices they count. Before there is
   * a context nothing can sound, and the wall clock stands in. The switch between the two, or a
   * restarted context, can move time backwards; `RateGate`, `Budget` and `VoicePool` forgive it.
   */
  const voiceNow = () => {
    const c = audio.context;
    return c ? c.currentTime : performance.now() / 1000;
  };
  const wallNow = () => performance.now() / 1000;

  const syncMood = () => music.setMood(night.mood(game.now));

  const unduck = () => {
    duckTimer = null;
    audio.setBusScale('music', 1, 0.6, 'gw-sting');
  };
  const duck = (depth: number, ms: number) => {
    audio.setBusScale('music', depth, 0.08, 'gw-sting');
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(unduck, ms);
  };

  /** Set the crowd beds to what the meters say (or to nothing when the mix is held). */
  const applyCrowd = (now: number, ramp: number) => {
    if (!fray || !bones) return;
    const on = inNight && !held && !audio.paused;
    const k = now < crowdDuckUntil ? CROWD_DUCK : 1;
    const f = on ? crowdLevel(hits.rate, FRAY_FULL) * k : 0;
    const b = on ? crowdLevel(kills.rate, BONES_FULL) * k : 0;
    fray.setGain(Math.max(0.0001, f * BANK['crowd.fray'].gain), ramp);
    bones.setGain(Math.max(0.0001, b * BANK['crowd.bones'].gain), ramp);
  };

  const startCrowd = () => {
    if (fray || audio.paused) return;
    fray = audio.loop('crowd.fray', { bus: 'sfx', gain: 0.0001, fadeIn: 0.05 });
    bones = audio.loop('crowd.bones', { bus: 'sfx', gain: 0.0001, fadeIn: 0.05 });
  };

  /** One sound, through the budget, the gate and the pool, at `gain`, `pan` and `rate`. */
  const fire = (key: number, gain: number, pan: number, rate: number, now: number) => {
    // A voice started on a paused bus starts frozen and would burst out on resume.
    if (audio.paused) return;
    const tier = SOUND_TIER[key] as number;
    const reserve = KEY_RESERVE[key] as number;
    // While a warning waits for room, nothing else may take it.
    if (reserve > 0 && (waiting.length > 0 || !cap.allow(now, reserve))) return;
    if (!budget.has(tier, now) || !gate.allow(key, now)) return;
    if (reserve === 0 && (waiting.length > 0 || !cap.allow(now))) {
      // A warning in a full second: it starts the moment there is room (`drainWaiting`).
      if (waiting.push(key, gain, pan, rate)) return;
    }
    start(key, gain, pan, rate, now);
  };

  /** Warnings that found the second full, oldest first, as far as there is room. */
  const drainWaiting = (now: number) => {
    if (audio.paused) return;
    for (let i = waiting.peek(); i >= 0 && cap.allow(now); i = waiting.peek()) {
      const key = waiting.key[i] as number;
      const gain = waiting.gain[i] as number;
      const pan = waiting.pan[i] as number;
      const rate = waiting.rate[i] as number;
      waiting.shift();
      start(key, gain, pan, rate, now);
    }
  };

  /** Start one sound that has passed the budgets: a slot in the pool, then the engine. */
  const start = (key: number, gain: number, pan: number, rate: number, now: number) => {
    const name = SOUND_NAMES[key] as SoundName;
    const e = BANK[name];
    const tier = SOUND_TIER[key] as number;
    const jitter = e.vary > 0 ? 2 ** (((Math.random() * 2 - 1) * e.vary) / 12) : 1;
    const r = rate * jitter;
    const slot = pool.acquire(now, tier, (SOUND_SECONDS[key] as number) / r);
    if (slot < 0) return;
    budget.take(tier, now);
    cap.take(now);
    if (pool.stole) slots[slot]?.stop(0.03);
    slots[slot] = audio.play(name, {
      bus: e.bus,
      gain: e.gain * gain * (0.9 + Math.random() * 0.2),
      rate: r,
      pan,
      priority: e.priority,
    });
    if (tier === TIER.must) {
      // What must be heard: the crowd steps back under it.
      crowdDuckUntil = now + CROWD_DUCK_FOR;
      applyCrowd(now, 0.05);
      const d = DUCKS[name];
      if (d) duck(d[0], d[1]);
    }
  };

  /** One sound of the night's own (a warning, the knell), now. */
  const cue = (name: SoundName, gain = 1, pan = 0) => {
    fire(SOUND_INDEX[name], gain, pan, 1, voiceNow());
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

  const setHeld = (h: boolean) => {
    held = h;
    music.setHeld(h);
    if (h) {
      hits.reset();
      kills.reset();
    }
    applyCrowd(voiceNow(), h ? 0.25 : 0.15);
  };

  // A panel freezes the run without telling anyone: the scene just stops calling. So the hold
  // is watched from a timer, like the music, and let go the moment the run steps again.
  const holdTimer = setInterval(() => {
    if (disposed) return;
    const want = holdWanted(audio.paused, inNight, wallNow() - lastStepAt);
    if (want !== held) setHeld(want);
  }, HOLD_TICK_MS);

  /** What the night's clock cues: the set pieces, the turn of each minute, midnight. */
  const followNight = (night01: number) => {
    const sec = night01 * NIGHT_SECONDS;
    while (nextSetPiece < NIGHT_EVENTS.length) {
      const at = (NIGHT_EVENTS[nextSetPiece] as (typeof NIGHT_EVENTS)[number]).at;
      if (sec < at) break;
      nextSetPiece++;
      // The first ring is the opening itself (the dusk bell speaks for it); a set piece long
      // past (the clock jumped) is not announced.
      if (at >= 5 && sec - at < 2) cue('horde');
    }
    const m = Math.floor(sec / 60);
    if (m !== minute) {
      // One far stroke as each minute turns; four at midnight, the middle of the night.
      if (m > minute && m >= 1 && sec < NIGHT_SECONDS) music.strike(m === 5 ? 4 : 1);
      minute = m;
    }
  };

  const hasLanded = (id: number) => {
    for (let i = 0; i < LANDED_RING; i++) if (landed[i] === id) return true;
    return false;
  };

  return {
    onEvents(events, count) {
      if (disposed) return;
      const now = game.now;
      let moodDirty = false;
      for (let i = 0; i < count; i++) {
        const e = events[i] as RunEvent;
        // The music follows the night's big turns.
        if (night.onEvent(e, now)) moodDirty = true;
        let size: ReturnType<ChainSizer['size']> | -1 = -1;
        switch (e.type) {
          case 'shard':
            shardStreak = now - lastShardAt < SHARD_STREAK_GAP ? shardStreak + 1 : 0;
            lastShardAt = now;
            // Shards mending a badly hurt hero: a soft lift once it adds up (its gate spaces it).
            if (e.mend !== undefined && e.mend > 0) {
              if (now - mendSince > MEND_WINDOW) {
                mendHeld = 0;
                mendSince = now;
              }
              mendHeld += e.mend;
              if (mendHeld >= MEND_CUE) {
                mendHeld = 0;
                mendSince = now;
                cue('mend.shard');
              }
            }
            break;
          case 'hit':
            hits.add();
            break;
          case 'kill':
            kills.add();
            break;
          case 'chain':
            size = chains.size(e.chainId, e.first, now);
            break;
          case 'dawn':
            dawnAt = now;
            break;
          default:
            break;
        }
        const n = routeEvent(e, cues, shardStreak, size);
        for (let c = 0; c < n; c++) {
          const q = cues[c] as Cue;
          if (q.spatial) {
            place(q.x, q.z);
            if (q.full) outGain = 1;
          } else {
            outPan = 0;
            outGain = 1;
          }
          batch.add(SOUND_INDEX[q.name], q.gain * outGain, outPan, q.rate);
        }
      }
      if (batch.size > 0) {
        frameNow = voiceNow();
        // Most important first, so the budget and the pool are spent on what matters.
        batch.eachByRank(SOUND_TIER, TIER_COUNT - 1, flush);
        batch.clear();
      }
      if (moodDirty) syncMood();
    },
    watch(v) {
      if (disposed) return;
      if (waiting.length > 0) drainWaiting(voiceNow());
      const tels = v.telegraphs;
      let top = telTop;
      for (let i = 0; i < tels.length; i++) {
        const t = tels[i] as Telegraph;
        if (t.id > telTop) {
          if (t.id > top) top = t.id;
          const name = telegraphSound(t, t.kind === 'charge' ? kindOf(v, t.enemyId) : null);
          if (name) {
            // A warning is heard from its side, and never quieter for being far.
            place(t.x, t.z);
            cue(name, 1, outPan);
          }
        }
        // A ground hazard landing: the stone strikes, the hands come up. Once each.
        const land = LANDING_SOUND[t.kind];
        if (land && t.t >= 1 && !hasLanded(t.id)) {
          landed[landedHead] = t.id;
          landedHead = (landedHead + 1) % LANDED_RING;
          place(t.x, t.z);
          cue(land, outGain, outPan);
        }
      }
      telTop = top;
      // The hide turned a blow: its clock went back to zero.
      const a = v.bossAbsorbT ?? 1e9;
      if (v.bossPhase > 0 && a < absorbT && a < 0.25) cue('boss.glance');
      absorbT = a;
      const h = v.hero;
      if (h) {
        // The Grave Shroud: sinking into the earth, and coming back up out of it.
        const u = h.untouchableT;
        if (u > 0 && shroudT <= 0) cue('shroud.sink');
        else if (u <= 0 && shroudT > 0 && h.hp > 0) cue('shroud.rise');
        shroudT = u;
        // The lantern starts to mend her.
        const m = h.lanternMend === true;
        if (m && !mending) cue('mend.lantern');
        mending = m;
      }
    },
    setIntensity(night01, life01) {
      if (disposed) return;
      lastStepAt = wallNow();
      if (held && !audio.paused) setHeld(false);
      music.setIntensity(night01, life01);
      const before = game.now;
      const now = game.tick(lastStepAt);
      let moodDirty = night.expire(now);
      if (inNight) {
        startCrowd();
        if (duskDue) {
          duskDue = false;
          cue('dusk');
        }
        followNight(night01);
        // Low life: one knell on the way down, armed again once the warden has recovered.
        if (life01 > LOW_LIFE_REARM) lowArmed = true;
        else if (lowArmed && life01 < LOW_LIFE && life01 > 0) {
          lowArmed = false;
          cue('low.life');
        }
        // Dawn came and the run is still stepping: the warden stayed, and the night goes on.
        if (night.dawned && dawnAt >= 0 && now - dawnAt > STAY_AFTER) {
          night.resume();
          moodDirty = true;
        }
        crowdAt += now - before;
        if (crowdAt >= CROWD_EVERY) {
          hits.step(crowdAt);
          kills.step(crowdAt);
          crowdAt = 0;
          applyCrowd(voiceNow(), 0.15);
        }
      }
      if (moodDirty) syncMood();
    },
    setMood(m) {
      if (disposed) return;
      night.setScene(m);
      inNight = m === 'night';
      if (inNight) {
        // A new night: nothing carries over, and it is held until its first step.
        lastStepAt = -1e9;
        duskDue = true;
        nextSetPiece = 0;
        minute = 0;
        lowArmed = true;
        dawnAt = -1;
        telTop = -1;
        absorbT = 1e9;
        landed.fill(-1);
        landedHead = 0;
        shroudT = 0;
        mending = false;
        chains.clear();
      }
      hits.reset();
      kills.reset();
      applyCrowd(voiceNow(), 0.3);
      syncMood();
    },
    ui(kind) {
      if (disposed) return;
      const name = UI_SOUND[kind];
      const key = SOUND_INDEX[name];
      if (!gate.allow(key, voiceNow())) return;
      const e = BANK[name];
      audio.play(name, { bus: e.bus, gain: e.gain, priority: e.priority });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(holdTimer);
      music.dispose();
      if (duckTimer) clearTimeout(duckTimer);
      audio.setBusScale('music', 1, 0.3, 'gw-sting');
      fray?.stop(0.3);
      bones?.stop(0.3);
      fray = null;
      bones = null;
      gate.reset();
      budget.reset();
      pool.reset();
      cap.reset();
      waiting.clear();
      slots.fill(null);
    },
  };
}

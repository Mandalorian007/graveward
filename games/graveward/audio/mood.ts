/**
 * Which music the night wants, from the run's own events, and the game clock that times it.
 * Pure TypeScript (no WebAudio, no allocation after construction), tested in Node
 * (`mood.test.ts`).
 */
import type { RunEvent } from '../rules/types';
import type { MusicMood } from './index';

/** Game seconds the elite mood holds if the elite is never seen to die. */
export const ELITE_HOLD = 45;
/** Elites followed at once. More than this still hold the mood, by the timer alone. */
const MAX_ELITES = 8;

/**
 * Game seconds, counted from the scene's own per-frame call. The scene only calls while the run
 * is stepping (not during a card choice or a pause), so a frozen run adds nothing: `tick` takes
 * the real time of each call and adds the gap since the last one, at most `maxStep`.
 */
export class GameClock {
  /** Game seconds so far. */
  now = 0;
  private last = -1;

  constructor(private readonly maxStep = 0.1) {}

  /** Call once per simulated frame with any monotonic real time in seconds. Returns `now`. */
  tick(real: number): number {
    if (this.last >= 0) {
      const d = real - this.last;
      if (d > 0) this.now += Math.min(d, this.maxStep);
    }
    this.last = real;
    return this.now;
  }
}

/** Real seconds without a step of the run before the mix is held (a panel is up). */
export const HOLD_AFTER = 0.25;

/**
 * Should the mix be held: the music down to a low bed, the crowd silent, no combat sounds?
 * Yes while the engine is paused (the pause menu, a hidden tab), and during a night whenever the
 * run has stopped stepping (`sinceStep` real seconds ago): a level-up, the dusk rite, the dawn
 * choice. Outside a night (title, the end screens) nothing is held.
 */
export function holdWanted(paused: boolean, inNight: boolean, sinceStep: number): boolean {
  return paused || (inNight && sinceStep > HOLD_AFTER);
}

/**
 * The music's mood. The scene sets the base (`setScene`); while that is `night`, the run's
 * events move it: an elite rising (until its kill, or `ELITE_HOLD` game seconds), the boss
 * (rise to dead), dawn (until the night `resume`s for a warden who stays) and death. Every
 * `now` is game time, so a pause never ends a mood.
 */
export class NightMood {
  private scene: MusicMood = 'silent';
  private boss = false;
  private ended = false;
  /** Dawn has come: the dawn music, until the scene moves on or the night `resume`s. */
  dawned = false;
  private readonly elites = new Int32Array(MAX_ELITES);
  private n = 0;
  private eliteUntil = 0;

  setScene(mood: MusicMood): void {
    this.scene = mood;
    if (mood === 'night' || mood === 'title') {
      this.boss = false;
      this.ended = false;
      this.dawned = false;
      this.n = 0;
    }
  }

  /** The warden stayed past dawn and the dead keep coming: back to the night's music. */
  resume(): void {
    this.dawned = false;
  }

  /** Feed every run event. True when the mood may have changed. */
  onEvent(e: RunEvent, now: number): boolean {
    switch (e.type) {
      case 'elite-rise':
        if (this.n < MAX_ELITES) this.elites[this.n++] = e.enemyId;
        this.eliteUntil = now + ELITE_HOLD;
        return true;
      case 'kill':
        for (let i = 0; i < this.n; i++) {
          if (this.elites[i] !== e.enemyId) continue;
          this.elites[i] = this.elites[--this.n] as number;
          return true;
        }
        return false;
      case 'boss':
        // The rage is a turn inside the fight: the boss music carries on.
        if (e.phase !== 'rage') this.boss = e.phase === 'rise';
        return true;
      case 'dawn':
        this.dawned = true;
        this.boss = false;
        return true;
      case 'death':
        this.ended = true;
        return true;
      default:
        return false;
    }
  }

  /** Let go of elites whose hold ran out. True when the mood may have changed. */
  expire(now: number): boolean {
    if (this.n === 0 || now < this.eliteUntil) return false;
    this.n = 0;
    return true;
  }

  mood(now: number): MusicMood {
    if (this.scene !== 'night') return this.scene;
    if (this.ended) return 'silent';
    if (this.dawned) return 'dawn';
    if (this.boss) return 'boss';
    if (this.n > 0 && now < this.eliteUntil) return 'elite';
    return 'night';
  }
}

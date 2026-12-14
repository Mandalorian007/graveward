/**
 * Weight: how hard each event lands on the camera and the clock. Two things, both sized to the
 * event and both brief: a hit-stop (the scene holds the night still for a few frames) and a kick
 * (the camera's focus is knocked along the blow and springs back). Chip damage has neither, so the
 * ones that do fire mean something.
 *
 * Pure: no engine imports, no clock of its own. The scene asks `hold(dt)` before each tick and
 * reads `x`/`z` when it places the camera; fx feeds it blows from the run's events.
 *
 * The Warden must stay easy to track: the kick is at most `KICK_M` metres of focus (about 3% of
 * the screen's height from the game camera), goes one way and is back within a third of a second.
 * The player's shake setting scales it; at zero there is no kick and no hold.
 */

/** Metres the camera's focus moves at a kick of 1. */
export const KICK_M = 0.5;
/** Metres of rumble at full strength. */
export const RUMBLE_M = 0.45;
/** The longest the night is ever held still. */
export const HOLD_MAX = 0.18;

export interface Blow {
  /** 0..1 of `KICK_M`, along the blow. */
  readonly kick: number;
  /** Seconds the night holds still. */
  readonly hold: number;
  /** 0..1 of a longer, directionless rumble (the Bell-Eater rising). */
  readonly rumble: number;
}

const blow = (kick: number, hold: number, rumble = 0): Blow => ({ kick, hold, rumble });

/** The table. Ordered from nothing to the most. */
export const WEIGHT = {
  /** A hit on the dead, a routine chain, a shard: nothing. */
  none: blow(0, 0),
  /** Many dead falling at once. */
  killBurst: blow(0.14, 0),
  /** A chain not seen for a while. */
  chainFresh: blow(0.16, 0),
  /** An elite goes down. */
  eliteKill: blow(0.3, 0.04),
  /** An elite climbs out. */
  eliteRise: blow(0, 0, 0.35),
  /** Something in contact bit the Warden. */
  hurtTouch: blow(0.3, 0.034),
  /** The first time this chain fires tonight. */
  chainFirst: blow(0.34, 0.06),
  /** The first chain of the night: the moment the game explains itself. */
  chainNight: blow(0.5, 0.1),
  /** The Bell-Eater's blow lands on the ground, dodged. */
  bossLand: blow(0.5, 0),
  /** A lunge, a charge or an elite's cleave lands on the Warden. */
  hurtHeavy: blow(0.7, 0.1),
  /** The Bell-Eater enrages. */
  bossRage: blow(0, 0.08, 0.8),
  /** The Bell-Eater rises. */
  bossRise: blow(0, 0, 1),
  /** The Bell-Eater falls. */
  bossDead: blow(0.8, 0.18),
  /** The Bell-Eater's blow lands on the Warden. */
  hurtBoss: blow(1, 0.13),
} as const;

/** Seconds between two small holds: a crowd chewing on the Warden must not stutter the night. */
const HOLD_GAP = 0.6;
/** A hold this long always lands, but still not twice within `BIG_GAP`. */
const BIG_HOLD = 0.08;
const BIG_GAP = 0.25;
const KICK_DECAY = 10;
const KICK_FREQ = 24;
const RUMBLE_DECAY = 1.8;

export interface Feel {
  /** The camera focus offset this frame, metres on world x and z. */
  readonly x: number;
  readonly z: number;
  /** True while the night is being held still. */
  readonly holding: boolean;
  /**
   * The scene calls this once before each tick it would step. True: skip the tick (the hold took
   * `dt` of it). Draw the held frame at alpha 1.
   */
  hold(dt: number): boolean;
}

export interface Weight extends Feel {
  /** The player's shake setting (0..1) and whether they asked for calmer effects. */
  setStrength(shake: number, calm: boolean): void;
  /** A blow lands, travelling along (dx, dz) (any length; zero means no direction). */
  land(b: Blow, dx: number, dz: number): void;
  /** Advance by a stepped tick. */
  update(dt: number): void;
  /** Hold seconds still owed (tests read it). */
  readonly owed: number;
  reset(): void;
}

export function createWeight(): Weight {
  let shake = 1;
  let holdScale = 1;
  let owed = 0;
  let clock = 0;
  let lastHold = -9;
  let amp = 0;
  let dirX = 0;
  let dirZ = 0;
  let kickT = 0;
  let rumble = 0;
  const w = {
    x: 0,
    z: 0,
    holding: false,
    get owed() {
      return owed;
    },
    setStrength(s: number, calm: boolean) {
      shake = Math.max(0, Math.min(1, s)) * (calm ? 0.5 : 1);
      holdScale = s <= 0 ? 0 : calm ? 0.5 : 1;
    },
    land(b: Blow, dx: number, dz: number) {
      if (b.hold > 0 && holdScale > 0) {
        const gap = b.hold >= BIG_HOLD ? BIG_GAP : HOLD_GAP;
        if (clock - lastHold >= gap) {
          lastHold = clock;
          owed = Math.min(HOLD_MAX, Math.max(owed, b.hold * holdScale));
        }
      }
      if (b.rumble > rumble) rumble = b.rumble;
      if (b.kick > 0) {
        // The harder blow wins; a softer one never cuts a hard kick short.
        const now = amp * Math.exp(-KICK_DECAY * kickT);
        if (b.kick >= now) {
          const l = Math.hypot(dx, dz);
          amp = b.kick;
          kickT = 0;
          // No direction given: straight down the screen (world +x, +z from the game camera).
          dirX = l > 1e-4 ? dx / l : Math.SQRT1_2;
          dirZ = l > 1e-4 ? dz / l : Math.SQRT1_2;
          place();
        }
      }
    },
    hold(dt: number): boolean {
      // (A thousandth of a second owed is rounding, not a frame.)
      if (owed <= 1e-3) {
        owed = 0;
        w.holding = false;
        return false;
      }
      owed -= dt;
      w.holding = true;
      return true;
    },
    update(dt: number) {
      clock += dt;
      kickT += dt;
      rumble = Math.max(0, rumble - RUMBLE_DECAY * dt);
      place();
    },
    reset() {
      owed = 0;
      amp = 0;
      rumble = 0;
      lastHold = -9;
      w.holding = false;
      w.x = 0;
      w.z = 0;
    },
  };
  const place = () => {
    const k = amp * Math.exp(-KICK_DECAY * kickT) * Math.cos(KICK_FREQ * kickT) * KICK_M * shake;
    const r = rumble * rumble * RUMBLE_M * shake;
    w.x = dirX * k + Math.sin(clock * 37.3) * r;
    w.z = dirZ * k + Math.sin(clock * 43.1 + 1.7) * r;
  };
  return w;
}

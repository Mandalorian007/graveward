/**
 * The game's input: one action map for keyboard and pad (touch feeds the same actions through
 * `game/touch.ts`), plus the two helpers every scene change and every step uses.
 *
 * Move is WASD or the arrows or the left stick. Pause is Esc, P or Start. Confirm is Enter,
 * Space or A. Back is Backspace or B. Reroll is R or X. Banish is the B key or Y.
 */
import type { Binding, Bindings } from '@thunderclap-engine/engine/input';
import type { Action } from './ctx';

export const ACTIONS: readonly Action[] = [
  'up',
  'down',
  'left',
  'right',
  'pause',
  'confirm',
  'back',
  'reroll',
  'banish',
];

export const BINDINGS: Bindings<Action> = {
  left: [{ key: 'KeyA' }, { key: 'ArrowLeft' }, { padAxis: 0, dir: -1, threshold: 0.2 }],
  right: [{ key: 'KeyD' }, { key: 'ArrowRight' }, { padAxis: 0, dir: 1, threshold: 0.2 }],
  up: [{ key: 'KeyW' }, { key: 'ArrowUp' }, { padAxis: 1, dir: -1, threshold: 0.2 }],
  down: [{ key: 'KeyS' }, { key: 'ArrowDown' }, { padAxis: 1, dir: 1, threshold: 0.2 }],
  pause: [{ key: 'Escape' }, { key: 'KeyP' }, { padButton: 9 }],
  confirm: [{ key: 'Enter' }, { key: 'Space' }, { padButton: 0 }],
  back: [{ key: 'Backspace' }, { padButton: 1 }],
  reroll: [{ key: 'KeyR' }, { padButton: 2 }],
  banish: [{ key: 'KeyB' }, { padButton: 3 }],
};

/**
 * Keys that still reach the game while a plain button has focus (a clicked title button must not
 * swallow Esc or the move keys). Enter and Space are left to the focused button itself.
 */
export const BUTTON_KEYS: readonly string[] = [
  'Escape',
  'KeyP',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
];

/** The slice of the engine's `Input` that `latchHeld` uses. */
export interface LatchInput {
  bindings(context?: string | null): Partial<Bindings<Action>>;
  rebind(action: Action, list: readonly Binding[], context?: string | null): void;
}

/**
 * Make every input that is down now read inactive until it is let go: a key held through a scene
 * change (Enter on "Begin the night", Esc on "Resume", a move key on the end panel) must not act
 * in the next scene. The engine's `rebind` does exactly this for one action ("a new binding
 * whose input is already down reads inactive until it lifts"); rebinding each action to its own
 * list does it for all of them and changes nothing else.
 */
export function latchHeld(input: LatchInput): void {
  const map = input.bindings(null);
  for (const action of ACTIONS) {
    const list = map[action];
    if (list) input.rebind(action, list, null);
  }
}

/** Camera yaw of the night's isometric view: 45 degrees round. */
export const CAM_YAW = Math.PI / 4;

/**
 * Screen-relative stick (`sx` right, `sy` down, each -1..1) to world XZ for a camera at `yaw`,
 * written into `out` (no allocation). Screen up moves the hero away from the camera.
 */
export function screenToWorld(
  sx: number,
  sy: number,
  yaw: number,
  out: { moveX: number; moveZ: number },
): void {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out.moveX = sx * c - sy * s;
  out.moveZ = sx * s + sy * c;
  const len = Math.hypot(out.moveX, out.moveZ);
  if (len > 1) {
    out.moveX /= len;
    out.moveZ /= len;
  }
}

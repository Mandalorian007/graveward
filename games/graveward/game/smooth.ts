/**
 * The view between two rules steps.
 *
 * The rules step 60 times a second. A display that refreshes faster (120 Hz) or out of phase
 * shows some steps twice and, without this, the hero and the dead stand still on those frames
 * while the camera (which the scene already blends) keeps gliding: everything shivers against
 * the ground. `present(view, alpha)` gives the drawing code the same view with the hero and the
 * dead placed between where the last step left them and where the step before did.
 *
 * Only positions on the ground move; everything else (facing, life, states, timers, the other
 * lists) is read straight from the rules' view through the prototype chain, so a field added
 * to the contract later is passed on without a change here. The dead are matched by id, since
 * their slots in the arrays move when one is removed. Nothing is allocated after the first use.
 */
import type { EnemyView, HeroView, RunView } from '../rules/types';

/** Slots in the id table: a power of two, well over twice the most dead the rules hold. */
const SLOTS = 4096;
const MASK = SLOTS - 1;
/** A jump longer than this in one step (m) is a teleport: do not slide through it. */
const MAX_SLIDE = 2.5;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export interface Smooth {
  /** Call just before each rules step: remember where everything stands. */
  capture(view: RunView): void;
  /** A frame of update ran no step (a choice is open): show the rules' view as it is. */
  hold(): void;
  /** The view to draw, `alpha` (0..1) of the way from the remembered step to the latest. */
  present(view: RunView, alpha: number): RunView;
}

function hash(id: number): number {
  return (Math.imul(id, 0x9e3779b1) >>> 20) & MASK;
}

export function createSmooth(): Smooth {
  const keys = new Uint32Array(SLOTS); // id + 1; 0 is empty
  const px = new Float32Array(SLOTS);
  const pz = new Float32Array(SLOTS);
  // In an array, not two `let`s: a number kept in a closure variable is boxed anew on each write.
  const heroPrev = new Float64Array(2);
  let fresh = false;

  let base: RunView | null = null;
  let out: Mutable<RunView> | null = null;
  let hero: Mutable<HeroView> | null = null;
  let enemies: Mutable<EnemyView> | null = null;
  let ox = new Float32Array(0);
  let oz = new Float32Array(0);

  const bind = (view: RunView): void => {
    base = view;
    hero = Object.create(view.hero) as Mutable<HeroView>;
    enemies = Object.create(view.enemies) as Mutable<EnemyView>;
    ox = new Float32Array(view.enemies.x.length);
    oz = new Float32Array(view.enemies.z.length);
    enemies.x = ox;
    enemies.z = oz;
    out = Object.create(view) as Mutable<RunView>;
    out.hero = hero;
    out.enemies = enemies;
  };

  return {
    capture(view) {
      keys.fill(0);
      const e = view.enemies;
      const n = e.count;
      const ids = e.id;
      const x = e.x;
      const z = e.z;
      for (let i = 0; i < n; i++) {
        let s = hash(ids[i]);
        while (keys[s] !== 0) s = (s + 1) & MASK;
        keys[s] = ids[i] + 1;
        px[s] = x[i];
        pz[s] = z[i];
      }
      heroPrev[0] = view.hero.x;
      heroPrev[1] = view.hero.z;
      fresh = true;
    },

    hold() {
      fresh = false;
    },

    present(view, alpha) {
      if (!fresh || alpha >= 0.999) return view;
      if (
        view !== base ||
        view.enemies.x.length !== ox.length ||
        Object.getPrototypeOf(enemies) !== view.enemies ||
        Object.getPrototypeOf(hero) !== view.hero
      ) {
        bind(view);
      }
      const a = Math.max(alpha, 0);
      const h = view.hero;
      const hv = hero as Mutable<HeroView>;
      const heroX = heroPrev[0];
      const heroZ = heroPrev[1];
      let dx = h.x - heroX;
      let dz = h.z - heroZ;
      if (dx * dx + dz * dz < MAX_SLIDE * MAX_SLIDE) {
        hv.x = heroX + dx * a;
        hv.z = heroZ + dz * a;
      } else {
        hv.x = h.x;
        hv.z = h.z;
      }
      const e = view.enemies;
      const n = e.count;
      const ids = e.id;
      const x = e.x;
      const z = e.z;
      for (let i = 0; i < n; i++) {
        const key = ids[i] + 1;
        let s = hash(ids[i]);
        let k = keys[s];
        while (k !== 0 && k !== key) {
          s = (s + 1) & MASK;
          k = keys[s];
        }
        const cx = x[i];
        const cz = z[i];
        if (k === key) {
          dx = cx - px[s];
          dz = cz - pz[s];
          if (dx * dx + dz * dz < MAX_SLIDE * MAX_SLIDE) {
            ox[i] = px[s] + dx * a;
            oz[i] = pz[s] + dz * a;
            continue;
          }
        }
        ox[i] = cx;
        oz[i] = cz;
      }
      return out as RunView;
    },
  };
}

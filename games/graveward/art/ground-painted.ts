/**
 * The ground's sheets painted ahead of the yard (art/ground-bake.ts paints them in workers at
 * boot), waiting for `createGround` to take them. Each part is taken once: a second ground (a dev
 * scene, a test) paints its own.
 */
import type { GroundParts } from './yard-ground';

let painted: Partial<GroundParts> = {};

/** Keep a painted part for the next ground. */
export function putPaintedGround<K extends keyof GroundParts>(part: K, data: GroundParts[K]): void {
  painted[part] = data;
}

/** Every part painted so far, handed over once. */
export function takePaintedGround(): Partial<GroundParts> {
  const out = painted;
  painted = {};
  return out;
}

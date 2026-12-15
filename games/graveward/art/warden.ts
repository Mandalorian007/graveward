/**
 * The Warden on screen: his lit body, the mark on the ground under him, and his shape shown
 * through whatever stands in front of him.
 *
 * Three lists, three draws, in a fixed order:
 *
 * 1. The hero mark (`hero-mark.ts`, order 1, blended, no depth test): bracket arcs and a pointer
 *    round his feet, drawn over the crowd, so a press of the dead never hides where he stands.
 * 2. His outline, pale with a breath of his red, with no depth test (order 1, blended): drawn
 *    after the whole world.
 * 3. His lit body (order 2, opaque, depth tested): it paints over (2) wherever he is in plain
 *    view, so the outline is left only where a headstone, a tree or the dead hide him.
 *
 * The order is the point. With (2) drawn last it lay over the lit body as a see-through
 * wash at every facing, and walking up the screen, when all the camera sees is the back of his
 * cloak, he read as a ghost and not as a figure. `hero.test.ts` and `tests/e2e/hero.spec.ts`
 * hold the fix.
 *
 * Because the body draws after the blended effects of order 0, an effect in front of him does not
 * cover him: he is never lost under his own skills.
 */
import type { Frame, Renderer } from '@thunderclap-engine/engine/render';
import type { HeroView } from '../rules/types';
import { type Body, wardenBody } from './bodies';
import { kitKey, type WardenKit } from './gear';
import { trs } from './geo';
import { createHeroMark } from './hero-mark';
import { HERO_LAYER } from './lights';
import { createGhostMaterial, createRigMaterial, ghostPresser } from './rig';

/** Seconds the Warden's hurt flash and flinch last. */
const HURT_FLASH = 0.25;
/** Strength of the outline of his hidden shape (a solid part shows as two layers). */
const GHOST_ALPHA = 0.6;
/** Draw order of the hidden shape and of the lit body: after the world, shape first. */
/** How fast he turns to a new facing (1/s): a half turn takes about a fifth of a second. */
const TURN_RATE = 16;
const TAU = Math.PI * 2;
export const WARDEN_GHOST_ORDER = 1;
export const WARDEN_BODY_ORDER = 2;
export interface Warden {
  readonly body: Body;
  /** World position of the sword's glow, refreshed by `draw` (x, y, z). */
  readonly sword: Float32Array;
  /** Dev and tests: draw his shape through what hides him (on by default). */
  showThrough: boolean;
  /** Dev and tests: hold his idle sway and his cloth still, so two frames can be compared. */
  still: boolean;
  draw(frame: Frame, hero: HeroView, dt: number): void;
  dispose(): void;
}

export function createWarden(renderer: Renderer): Warden {
  const body = wardenBody();
  let mesh = renderer.createMesh({ ...body.geometry, label: 'gw-warden' });
  const mat = createRigMaterial(renderer, 'gw-warden', body.look, body.joints);
  const bodyList = (of: typeof mesh) => {
    const l = renderer.createInstanceList(of, mat, 1);
    l.castShadow = true;
    // He alone (with the ground) is in the layer his own light reaches.
    l.layerBits = 1 | HERO_LAYER;
    l.order = WARDEN_BODY_ORDER;
    return l;
  };
  let list = bodyList(mesh);
  const ghostMat = createGhostMaterial(
    renderer,
    'gw-warden-ghost',
    { ...body.look, ghost: GHOST_ALPHA },
    body.joints,
  );
  const ghostPress = ghostPresser({ ...body.look, ghost: GHOST_ALPHA }, ghostMat);
  // The outline is drawn where the surface turns from the eye, which wants round normals: the
  // same body, built without its flat facets.
  let ghostMesh = renderer.createMesh({
    ...wardenBody(true).geometry,
    label: 'gw-warden-ghost',
  });
  const ghostList = (of: typeof ghostMesh) => {
    const l = renderer.createInstanceList(of, ghostMat, 1);
    l.castShadow = false;
    l.order = WARDEN_GHOST_ORDER;
    return l;
  };
  let ghost = ghostList(ghostMesh);
  // What he wears is part of his one mesh (`gear.ts`). The five slots are compared each frame
  // (five string compares, nothing allocated); the mesh is rebuilt only when one changes, which
  // is when a reliquary closes.
  let wWeapon: string | undefined;
  let wHelm: string | undefined;
  let wArmor: string | undefined;
  let wBoots: string | undefined;
  let wRelic: string | undefined;
  const wear = (kit: WardenKit | undefined): void => {
    if (
      kit?.weapon === wWeapon &&
      kit?.helm === wHelm &&
      kit?.armor === wArmor &&
      kit?.boots === wBoots &&
      kit?.relic === wRelic
    ) {
      return;
    }
    wWeapon = kit?.weapon;
    wHelm = kit?.helm;
    wArmor = kit?.armor;
    wBoots = kit?.boots;
    wRelic = kit?.relic;
    list.destroy();
    ghost.destroy();
    mesh.destroy();
    ghostMesh.destroy();
    const label = `gw-warden:${kitKey(kit)}`;
    mesh = renderer.createMesh({ ...wardenBody(false, kit).geometry, label });
    ghostMesh = renderer.createMesh({ ...wardenBody(true, kit).geometry, label: `${label}:ghost` });
    list = bodyList(mesh);
    ghost = ghostList(ghostMesh);
  };
  const mark = createHeroMark(renderer, 'gw-warden', WARDEN_GHOST_ORDER);
  const m = new Float32Array(12);
  const pose = new Float32Array(4);
  const uv = new Float32Array([0.37, 0, 1, 1]);
  const inst = { uv: uv as ArrayLike<number>, params: pose as ArrayLike<number>, emissive: 0 };
  const sword = new Float32Array(3);
  let lastX = Number.NaN;
  let lastZ = 0;
  let phase = 0;
  let gait = 0;
  let ward = 0;
  let yaw = Number.NaN;
  const k = (2 * Math.PI) / body.stride;
  const warden: Warden = {
    body,
    sword,
    showThrough: true,
    still: false,
    draw(frame, hero, dt) {
      wear(hero.gear);
      if (Number.isNaN(lastX)) {
        lastX = hero.x;
        lastZ = hero.z;
      }
      const moved = Math.hypot(hero.x - lastX, hero.z - lastZ);
      lastX = hero.x;
      lastZ = hero.z;
      // The stride is tied to the ground he covers, so his feet do not slide.
      if (moved < 2) phase = (phase + moved * k) % 6283.185;
      // He walks only while he truly covers ground: pressed against a wall he stands.
      const speed = dt > 1e-4 ? moved / dt : 0;
      const target = hero.moving && speed > 0.6 ? 1 : 0;
      gait += (target - gait) * Math.min(1, dt * 10);
      // He turns through the angle, quickly, and never snaps to a new facing.
      // Held still (dev and tests), he takes a new facing at once: a fixed pose.
      if (Number.isNaN(yaw) || warden.still) yaw = hero.yaw;
      let turn = (hero.yaw - yaw) % TAU;
      if (turn > Math.PI) turn -= TAU;
      else if (turn < -Math.PI) turn += TAU;
      yaw += turn * Math.min(1, dt * TURN_RATE);
      const hurt = hero.hurtT < HURT_FLASH ? 1 - hero.hurtT / HURT_FLASH : 0;
      // Hurt, he rocks back on his heels for a moment.
      trs(hero.x, 0, hero.z, -0.16 * hurt * hurt, yaw, 0, 1, 1, 1, m);
      pose[0] = phase;
      pose[1] = gait;
      pose[2] = 0;
      // `reach` is his run: the lean, the shield drawn in, the sword carried back.
      pose[3] = gait;
      inst.emissive = hurt;
      // The ward: full while he is untouchable, easing out over its last third of a second.
      const w = hero.untouchableT > 0 ? Math.min(1, hero.untouchableT / 0.3) : 0;
      ward += (w - ward) * Math.min(1, dt * 14);
      uv[1] = ward;
      uv[3] = warden.still ? 0 : 1;
      mark.draw(frame, hero.x, hero.z, yaw, 1);
      if (warden.showThrough) {
        ghost.set(0, m, inst);
        ghostPress.update();
        frame.list(ghost);
      }
      list.set(0, m, inst);
      frame.list(list);
      // The blade rides the right (-x) hand, forward of the body.
      const sy = Math.sin(yaw);
      const cy = Math.cos(yaw);
      const lx = -0.55;
      const lz = 0.6;
      sword[0] = hero.x + lx * cy + lz * sy;
      sword[1] = 1.3;
      sword[2] = hero.z - lx * sy + lz * cy;
    },
    dispose() {
      list.destroy();
      ghost.destroy();
      mark.dispose();
      mesh.destroy();
      ghostMesh.destroy();
      mat.destroy();
      ghostMat.destroy();
    },
  };
  return warden;
}

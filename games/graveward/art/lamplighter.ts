/**
 * The Lamplighter on screen: her lit body, the marks on the ground under her, her shape shown
 * through whatever stands in front of her, and the lantern's light.
 *
 * The lists and their order are the Warden's (see `warden.ts` for why the order matters): ground
 * marks at order 0, the see-through outline at `WARDEN_GHOST_ORDER`, the lit body at
 * `WARDEN_BODY_ORDER`. What is hers:
 *
 * - The lantern is a real point light, pale tallow like the braziers, hung where the lantern
 *   hangs. It lights the ground and the dead near her as well as her: the dead her light falls
 *   on are the dead her lantern slows.
 * - A second, wide ring on the ground at the lantern's reach (`CLASSES.lamplighter.lantern`), so
 *   the edge of the slow is drawn where the rules put it.
 * - A cast gesture (`cast()`): the pole swings out and she looks up. A death: she falls back,
 *   the flame gutters, and she goes to ash.
 */
import { plane } from '@thunderclap-engine/engine/geom';
import type { Frame, PointLight, Renderer } from '@thunderclap-engine/engine/render';
import { CLASSES } from '../content/classes';
import type { HeroView } from '../rules/types';
import { trs } from './geo';
import { type LamplighterBody, lamplighterBody } from './lamplighter-body';
import { HERO_LAYER } from './lights';
import { FIRE, GLOW, LAMP } from './palette';
import { createGhostMaterial, createRigMaterial } from './rig';
import { WARDEN_BODY_ORDER, WARDEN_GHOST_ORDER } from './warden';

const HURT_FLASH = 0.25;
const GHOST_ALPHA = 0.42;
const FOOT_RING = 1.9;
const HALO_Y = 0.05;
const TURN_RATE = 16;
const TAU = Math.PI * 2;
/** The lantern's light: strength, and how far it falls before it is gone. */
export const LANTERN_POWER = 1.7;
export const LANTERN_RADIUS = 6;
/** Seconds a cast gesture takes to peak and to settle, and the least time between two. */
const CAST_RISE = 0.07;
const CAST_FALL = 0.2;
const CAST_GAP = 0.7;
/** Death: seconds to fall, then seconds to go to ash. */
export const DEATH_FALL = 0.55;
export const DEATH_ASH = 1.3;

/** A thin ring on the ground. `params.x` is its half width (in the quad's unit), `.y` its strength. */
const RING_WGSL = /* wgsl */ `
@fragment fn fs_main(in: VSOut) -> FragOut {
  let r = length(in.local * 2.0 - 1.0);
  let ring = (1.0 - smoothstep(0.0, in.params.x, abs(r - 0.86))) * in.params.y;
  let a = ring * (1.0 - smoothstep(0.92, 1.0, r));
  var o: FragOut;
  o.color = vec4f(in.color.rgb, a);
  o.emissive = vec4f(0.0);
  return o;
}
`;

export interface Lamplighter {
  readonly body: LamplighterBody;
  /** World position of the lantern's flame, refreshed by `draw` (x, y, z). */
  readonly lantern: Float32Array;
  /** The lantern's light, placed and coloured by `draw`. The world art adds it to the frame. */
  readonly lamp: PointLight;
  showThrough: boolean;
  still: boolean;
  /** A skill has cast: swing the lantern out. */
  cast(): void;
  draw(frame: Frame, hero: HeroView, dt: number): void;
  dispose(): void;
}

export function createLamplighter(renderer: Renderer): Lamplighter {
  const body = lamplighterBody();
  const mesh = renderer.createMesh({ ...body.geometry, label: 'gw-lamplighter' });
  const mat = createRigMaterial(renderer, 'gw-lamplighter', body.look, body.joints);
  const list = renderer.createInstanceList(mesh, mat, 1);
  list.castShadow = true;
  list.layerBits = 1 | HERO_LAYER;
  list.order = WARDEN_BODY_ORDER;
  const ghostMat = createGhostMaterial(
    renderer,
    'gw-lamplighter-ghost',
    { ...body.look, ghost: GHOST_ALPHA },
    body.joints,
    LAMP.coat,
  );
  const ghostMesh = renderer.createMesh({
    ...lamplighterBody(true).geometry,
    label: 'gw-lamplighter-ghost',
  });
  const ghost = renderer.createInstanceList(ghostMesh, ghostMat, 1);
  ghost.castShadow = false;
  ghost.order = WARDEN_GHOST_ORDER;
  const ringMesh = renderer.createMesh({ ...plane({ size: 1 }), label: 'gw-lamplighter-ring' });
  const ringMat = renderer.createMaterial({
    label: 'gw-lamplighter-ring',
    wgsl: RING_WGSL,
    blend: 'additive',
  });
  const rings = renderer.createInstanceList(ringMesh, ringMat, 2);
  rings.castShadow = false;
  const ringM = new Float32Array(12);
  const footInst = {
    tint: new Float32Array([...GLOW.ash, 1]) as ArrayLike<number>,
    params: new Float32Array([0.035, 0.1, 0, 0]) as ArrayLike<number>,
  };
  const reachParams = new Float32Array([0.012, 0.22, 0, 0]);
  const reachInst = {
    tint: new Float32Array([...FIRE.brazierLight, 1]) as ArrayLike<number>,
    params: reachParams as ArrayLike<number>,
  };
  // The ring's line sits at 0.86 of the quad's half width.
  const reach = CLASSES.lamplighter.lantern?.reach ?? 0;
  const reachSize = (reach * 2) / 0.86;
  const m = new Float32Array(12);
  const pose = new Float32Array(4);
  const uv = new Float32Array([0.61, 0, 1, 1]);
  const inst = { uv: uv as ArrayLike<number>, params: pose as ArrayLike<number>, emissive: 0 };
  const lantern = new Float32Array(3);
  const lampColor = new Float32Array(3);
  const lamp: PointLight = {
    position: new Float32Array(3),
    color: lampColor,
    radius: LANTERN_RADIUS,
  };
  const [lx, ly, lz] = body.lantern;
  let lastX = Number.NaN;
  let lastZ = 0;
  let phase = 0;
  let gait = 0;
  let ward = 0;
  let yaw = Number.NaN;
  let castT = 99;
  let deathT = 0;
  let time = 0;
  const k = (2 * Math.PI) / body.stride;
  const model: Lamplighter = {
    body,
    lantern,
    lamp,
    showThrough: true,
    still: false,
    cast() {
      if (castT > CAST_GAP) castT = 0;
    },
    draw(frame, hero, dt) {
      if (Number.isNaN(lastX)) {
        lastX = hero.x;
        lastZ = hero.z;
      }
      time += dt;
      const moved = Math.hypot(hero.x - lastX, hero.z - lastZ);
      lastX = hero.x;
      lastZ = hero.z;
      if (moved < 2) phase = (phase + moved * k) % 6283.185;
      const speed = dt > 1e-4 ? moved / dt : 0;
      const dead = hero.hp <= 0;
      deathT = dead ? deathT + dt : 0;
      const target = !dead && hero.moving && speed > 0.6 ? 1 : 0;
      gait += (target - gait) * Math.min(1, dt * 10);
      if (Number.isNaN(yaw) || model.still) yaw = hero.yaw;
      let turn = (hero.yaw - yaw) % TAU;
      if (turn > Math.PI) turn -= TAU;
      else if (turn < -Math.PI) turn += TAU;
      if (!dead) yaw += turn * Math.min(1, dt * TURN_RATE);
      const hurt = hero.hurtT < HURT_FLASH ? 1 - hero.hurtT / HURT_FLASH : 0;
      // Dead, she falls back off her feet, faster as she goes, and then goes to ash.
      const f = Math.min(1, deathT / DEATH_FALL);
      const fall = f * f;
      const ash = Math.min(1, Math.max(0, (deathT - DEATH_FALL) / DEATH_ASH));
      trs(hero.x, 0, hero.z, -0.16 * hurt * hurt - 1.42 * fall, yaw, 0, 1, 1, 1, m);
      // A cast: the lantern swings out fast and settles back.
      castT += dt;
      const swing = dead
        ? 0
        : castT < CAST_RISE
          ? castT / CAST_RISE
          : Math.exp(-(castT - CAST_RISE) / CAST_FALL);
      pose[0] = phase;
      pose[1] = gait;
      pose[2] = ash;
      pose[3] = swing;
      inst.emissive = hurt;
      const w = hero.untouchableT > 0 ? Math.min(1, hero.untouchableT / 0.3) : 0;
      ward += (w - ward) * Math.min(1, dt * 14);
      uv[1] = ward;
      uv[3] = model.still ? 0 : 1;
      // The flame gutters out as she falls.
      const lit = 1 - fall;
      trs(hero.x, HALO_Y, hero.z, 0, 0, 0, FOOT_RING, 1, FOOT_RING, ringM);
      rings.set(0, ringM, footInst);
      trs(hero.x, HALO_Y, hero.z, 0, 0, 0, reachSize, 1, reachSize, ringM);
      reachParams[1] = 0.22 * lit;
      rings.set(1, ringM, reachInst);
      frame.list(rings);
      if (model.showThrough && ash <= 0) {
        ghost.set(0, m, inst);
        frame.list(ghost);
      }
      list.set(0, m, inst);
      frame.list(list);
      // The lantern hangs from the crook, out in front of her right hand; a cast carries it on.
      const sy = Math.sin(yaw);
      const cy = Math.cos(yaw);
      const out = lz + swing * 0.3 * ly;
      const up = ly * (1 - fall * 0.85);
      const fwd = out - fall * ly * 0.8;
      lantern[0] = hero.x + lx * cy + fwd * sy;
      lantern[1] = up;
      lantern[2] = hero.z - lx * sy + fwd * cy;
      const p = lamp.position as Float32Array;
      p[0] = lantern[0];
      p[1] = Math.max(0.5, up - 0.25);
      p[2] = lantern[2];
      // A small, slow flicker: a flame behind glass, not a fire in the wind.
      const flick = model.still
        ? 1
        : 0.93 + 0.05 * Math.sin(time * 6.1) + 0.03 * Math.sin(time * 14.3 + 1.7);
      const pw = LANTERN_POWER * flick * lit * (1 + 0.5 * swing);
      lampColor[0] = FIRE.brazierLight[0] * pw;
      lampColor[1] = FIRE.brazierLight[1] * pw;
      lampColor[2] = FIRE.brazierLight[2] * pw;
    },
    dispose() {
      list.destroy();
      ghost.destroy();
      rings.destroy();
      mesh.destroy();
      ghostMesh.destroy();
      ringMesh.destroy();
      mat.destroy();
      ghostMat.destroy();
      ringMat.destroy();
    },
  };
  return model;
}

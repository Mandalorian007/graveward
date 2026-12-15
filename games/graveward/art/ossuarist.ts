/**
 * The Ossuarist on screen: his lit body, the marks on the ground under him, and his shape shown
 * through whatever stands in front of him.
 *
 * The lists and their order are the Warden's (see `warden.ts` for why the order matters): ground
 * marks at order 0, the see-through outline at `WARDEN_GHOST_ORDER`, the lit body at
 * `WARDEN_BODY_ORDER`. What is his:
 *
 * - A second, wide ring on the ground at the Gravekeeper's reach (`CLASSES.ossuarist.gravekeeper`),
 *   pale ash like his foot ring: the dead that fall inside it are the dead he buries. It is not a
 *   state, so it never takes a state's colour; the graves it makes are drawn by fx in theirs.
 * - A cast gesture (`cast()`): he leans in and drives the spade down. A death: the chest on his
 *   back pulls him forward onto his face, and he goes to ash.
 */
import { plane } from '@thunderclap-engine/engine/geom';
import type { Frame, Renderer } from '@thunderclap-engine/engine/render';
import { CLASSES } from '../content/classes';
import type { HeroView } from '../rules/types';
import { trs } from './geo';
import { HERO_LAYER } from './lights';
import { ossuaristBody } from './ossuarist-body';
import { GLOW, OSS } from './palette';
import { createGhostMaterial, createRigMaterial } from './rig';
import { WARDEN_BODY_ORDER, WARDEN_GHOST_ORDER } from './warden';

const HURT_FLASH = 0.25;
const GHOST_ALPHA = 0.42;
const FOOT_RING = 1.9;
const HALO_Y = 0.05;
const TURN_RATE = 12;
const TAU = Math.PI * 2;
/** The reach ring's strength: faint, a line on the ground and not a light. */
export const REACH_RING = 0.2;
/** Seconds a cast gesture takes to peak and to settle, and the least time between two. */
const CAST_RISE = 0.09;
const CAST_FALL = 0.25;
const CAST_GAP = 0.8;
/** Death: seconds to fall, then seconds to go to ash. */
export const DEATH_FALL = 0.6;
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

export interface Ossuarist {
  showThrough: boolean;
  still: boolean;
  /** A skill has cast: drive the spade down. */
  cast(): void;
  draw(frame: Frame, hero: HeroView, dt: number): void;
  dispose(): void;
}

export function createOssuarist(renderer: Renderer): Ossuarist {
  const body = ossuaristBody();
  const mesh = renderer.createMesh({ ...body.geometry, label: 'gw-ossuarist' });
  const mat = createRigMaterial(renderer, 'gw-ossuarist', body.look, body.joints);
  const list = renderer.createInstanceList(mesh, mat, 1);
  list.castShadow = true;
  list.layerBits = 1 | HERO_LAYER;
  list.order = WARDEN_BODY_ORDER;
  const ghostMat = createGhostMaterial(
    renderer,
    'gw-ossuarist-ghost',
    { ...body.look, ghost: GHOST_ALPHA },
    body.joints,
    OSS.coatLight,
  );
  const ghostMesh = renderer.createMesh({
    ...ossuaristBody(true).geometry,
    label: 'gw-ossuarist-ghost',
  });
  const ghost = renderer.createInstanceList(ghostMesh, ghostMat, 1);
  ghost.castShadow = false;
  ghost.order = WARDEN_GHOST_ORDER;
  const ringMesh = renderer.createMesh({ ...plane({ size: 1 }), label: 'gw-ossuarist-ring' });
  const ringMat = renderer.createMaterial({
    label: 'gw-ossuarist-ring',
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
  const reachParams = new Float32Array([0.012, REACH_RING, 0, 0]);
  const reachInst = {
    tint: new Float32Array([...GLOW.ash, 1]) as ArrayLike<number>,
    params: reachParams as ArrayLike<number>,
  };
  // The ring's line sits at 0.86 of the quad's half width.
  const reach = CLASSES.ossuarist.gravekeeper?.reach ?? 0;
  const reachSize = (reach * 2) / 0.86;
  const m = new Float32Array(12);
  const pose = new Float32Array(4);
  const uv = new Float32Array([0.61, 0, 1, 1]);
  const inst = { uv: uv as ArrayLike<number>, params: pose as ArrayLike<number>, emissive: 0 };
  let lastX = Number.NaN;
  let lastZ = 0;
  let phase = 0;
  let gait = 0;
  let ward = 0;
  let yaw = Number.NaN;
  let castT = 99;
  let deathT = 0;
  const k = (2 * Math.PI) / body.stride;
  const model: Ossuarist = {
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
      // Dead, the chest pulls him forward onto his face, and then he goes to ash.
      const f = Math.min(1, deathT / DEATH_FALL);
      const fall = f * f;
      const ash = Math.min(1, Math.max(0, (deathT - DEATH_FALL) / DEATH_ASH));
      trs(hero.x, 0, hero.z, -0.12 * hurt * hurt + 1.38 * fall, yaw, 0, 1, 1, 1, m);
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
      trs(hero.x, HALO_Y, hero.z, 0, 0, 0, FOOT_RING, 1, FOOT_RING, ringM);
      rings.set(0, ringM, footInst);
      trs(hero.x, HALO_Y, hero.z, 0, 0, 0, reachSize, 1, reachSize, ringM);
      reachParams[1] = REACH_RING * (1 - fall);
      rings.set(1, ringM, reachInst);
      frame.list(rings);
      if (model.showThrough && ash <= 0) {
        ghost.set(0, m, inst);
        frame.list(ghost);
      }
      list.set(0, m, inst);
      frame.list(list);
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

/**
 * The dead and the Warden: one rig material and one keyed `InstanceList` per body, posed from
 * the run's view every frame with no allocation.
 *
 * The view carries position, facing, phase and hit timers but not velocity, so a small
 * fixed-size table keyed by enemy id remembers last frame's position and the walk phase. Gait
 * comes from the distance moved, so a dead thing that stops also stops walking.
 */
import type {
  Frame,
  InstanceList,
  Material,
  Mesh,
  Renderer,
} from '@thunderclap-engine/engine/render';
import { KIND_STATS } from '../rules/enemies';
import type { EnemyView, HeroView } from '../rules/types';
import { type Body, deadBodies, wardenBody } from './bodies';
import { trs } from './geo';
import { HERO_LAYER } from './lights';
import { createRigMaterial } from './rig';

/**
 * Seconds each kind takes to climb out of the ground (phase 0) and to dissolve (phase 2), in
 * `ENEMY_KINDS` order. Read from the rules, so the pose always ends when the phase does.
 */
export const RISE_TIME: readonly number[] = KIND_STATS.map((k) => k.rise);
export const DIE_TIME: readonly number[] = KIND_STATS.map((k) => k.die);
/** Seconds the hit flash lasts (the body turns pale ash; a colour, not bloom). */
const HIT_FLASH = 0.15;
/** Seconds the Warden's hurt flash lasts. */
const HURT_FLASH = 0.25;
/** Instances per kind, in `ENEMY_KINDS` order. */
export const KIND_CAPACITY = [1500, 600, 600, 64, 4] as const;

const TABLE = 4096; // power of two, well above the live count
const MASK = TABLE - 1;
const EMPTY = 0xffffffff;

export interface Crowd {
  readonly bodies: readonly Body[];
  readonly lists: readonly InstanceList[];
  /** Instances drawn last frame, all kinds. */
  readonly drawn: number;
  draw(
    frame: Frame,
    enemies: EnemyView,
    heroX: number,
    heroZ: number,
    dt: number,
    time: number,
  ): void;
  dispose(): void;
}

export function createCrowd(renderer: Renderer): Crowd {
  const bodies = deadBodies();
  const meshes: Mesh[] = [];
  const mats: Material[] = [];
  const lists: InstanceList[] = [];
  for (let k = 0; k < bodies.length; k++) {
    const b = bodies[k];
    const mesh = renderer.createMesh({ ...b.geometry, label: `gw-${b.name}` });
    const mat = createRigMaterial(renderer, `gw-${b.name}`, b.look, b.joints);
    const list = renderer.createInstanceList(mesh, mat, KIND_CAPACITY[k]);
    list.castShadow = true;
    meshes.push(mesh);
    mats.push(mat);
    lists.push(list);
  }
  const strideK = new Float32Array(bodies.map((b) => (2 * Math.PI) / b.stride));
  const heights = new Float32Array(bodies.map((b) => b.height));

  // id -> last position, walk phase, gait, frame stamp.
  const tId = new Uint32Array(TABLE).fill(EMPTY);
  const tX = new Float32Array(TABLE);
  const tZ = new Float32Array(TABLE);
  const tPhase = new Float32Array(TABLE);
  const tGait = new Float32Array(TABLE);
  const tStamp = new Uint32Array(TABLE);
  let stamp = 1;

  /** The table slot for `id`, claiming one (stale or empty) when it is new. */
  const slotOf = (id: number, x: number, z: number): number => {
    let h = Math.imul(id ^ (id >>> 16), 0x45d9f3b) & MASK;
    let free = -1;
    for (let n = 0; n < TABLE; n++) {
      const cur = tId[h];
      if (cur === id) return h;
      if (cur === EMPTY) break;
      if (free < 0 && stamp - tStamp[h] > 2) free = h;
      h = (h + 1) & MASK;
    }
    const s = free >= 0 ? free : h;
    tId[s] = id;
    tX[s] = x;
    tZ[s] = z;
    tPhase[s] = (id * 2.399) % (2 * Math.PI);
    tGait[s] = 0;
    return s;
  };

  const m = new Float32Array(12);
  const tint = new Float32Array([1, 1, 1, 1]);
  const uv = new Float32Array([0, 0, 1, 1]);
  const pose = new Float32Array(4);
  const inst = {
    tint: tint as ArrayLike<number>,
    uv: uv as ArrayLike<number>,
    params: pose as ArrayLike<number>,
    emissive: 0,
  };
  const fill = new Int32Array(bodies.length);
  let drawn = 0;

  return {
    bodies,
    lists,
    get drawn() {
      return drawn;
    },
    draw(frame, e, hx, hz, dt, time) {
      stamp++;
      fill.fill(0);
      for (const l of lists) l.clear();
      const idt = dt > 1e-4 ? 1 / dt : 0;
      for (let i = 0; i < e.count; i++) {
        const k = e.kind[i];
        const list = lists[k];
        if (!list || fill[k] >= list.capacity) continue;
        const id = e.id[i];
        const x = e.x[i];
        const z = e.z[i];
        const s = slotOf(id, x, z);
        const moved = Math.hypot(x - tX[s], z - tZ[s]);
        // A teleport (a respawn reusing an id) is not a stride.
        const step = moved < 2 ? moved : 0;
        tX[s] = x;
        tZ[s] = z;
        tStamp[s] = stamp;
        tPhase[s] = (tPhase[s] + step * strideK[k]) % 6283.185;
        const speed = step * idt;
        const target = Math.min(1, speed / 1.2);
        tGait[s] += (target - tGait[s]) * Math.min(1, dt * 8);

        const ph = e.phase[i];
        const t = e.phaseT[i];
        const h = heights[k];
        let y = 0;
        let pitch = 0;
        let reach = 0;
        let dissolve = 0;
        if (ph === 0) {
          // Climbing out: up from below, pitched forward, arms reaching.
          const r = Math.min(1, t / RISE_TIME[k]);
          const ease = 1 - (1 - r) * (1 - r);
          y = -(1 - ease) * h * 0.95;
          pitch = (1 - ease) * 0.55;
          reach = 1 - r * r;
        } else if (ph === 2) {
          dissolve = Math.min(1, 0.06 + t / DIE_TIME[k]);
          y = -dissolve * 0.12 * h;
          pitch = dissolve * 0.25;
        } else {
          // Reaching for the Warden when close.
          const d = Math.hypot(hx - x, hz - z);
          reach = Math.max(0, Math.min(1, (1.4 + h * 0.25 - d) / 0.8));
        }
        if (k === 1) y += 0.22 + 0.1 * Math.sin(time * 2.2 + id); // wraiths float
        const sc = 1 + ((id * 0.618) % 1) * 0.08 - 0.04;
        trs(x, y, z, pitch, e.yaw[i], 0, sc, sc, sc, m);
        pose[0] = tPhase[s];
        pose[1] = ph === 1 ? tGait[s] : ph === 0 ? 0 : tGait[s] * (1 - dissolve);
        pose[2] = dissolve;
        pose[3] = reach;
        uv[0] = (id * 0.754877) % 1;
        // Subtle wear: the hurt fade toward ash-grey, never a state hue.
        const hp = e.hp01[i];
        const wear = 1 - (1 - hp) * 0.22;
        tint[0] = wear;
        tint[1] = wear;
        tint[2] = wear * (1 + (1 - hp) * 0.05);
        const hit = e.hitT[i];
        inst.emissive = hit < HIT_FLASH ? (1 - hit / HIT_FLASH) * 1.0 : 0;
        list.set(fill[k], m, inst).setKey(fill[k], id);
        fill[k]++;
      }
      drawn = 0;
      for (let k = 0; k < lists.length; k++) {
        drawn += fill[k];
        if (fill[k] > 0) frame.list(lists[k]);
      }
    },
    dispose() {
      for (const l of lists) l.destroy();
      for (const x of meshes) x.destroy();
      for (const x of mats) x.destroy();
    },
  };
}

export interface Warden {
  readonly body: Body;
  /** World position of the sword's glow, refreshed by `draw` (x, y, z). */
  readonly sword: Float32Array;
  draw(frame: Frame, hero: HeroView, dt: number): void;
  dispose(): void;
}

export function createWarden(renderer: Renderer): Warden {
  const body = wardenBody();
  const mesh = renderer.createMesh({ ...body.geometry, label: 'gw-warden' });
  const mat = createRigMaterial(renderer, 'gw-warden', body.look, body.joints);
  const list = renderer.createInstanceList(mesh, mat, 1);
  list.castShadow = true;
  // He alone (with the ground) is in the layer his own light reaches.
  list.layerBits = 1 | HERO_LAYER;
  const m = new Float32Array(12);
  const pose = new Float32Array(4);
  const uv = new Float32Array([0.37, 0, 1, 1]);
  const inst = { uv: uv as ArrayLike<number>, params: pose as ArrayLike<number>, emissive: 0 };
  const sword = new Float32Array(3);
  let lastX = Number.NaN;
  let lastZ = 0;
  let phase = 0;
  let gait = 0;
  const k = (2 * Math.PI) / body.stride;
  return {
    body,
    sword,
    draw(frame, hero, dt) {
      if (Number.isNaN(lastX)) {
        lastX = hero.x;
        lastZ = hero.z;
      }
      const moved = Math.hypot(hero.x - lastX, hero.z - lastZ);
      lastX = hero.x;
      lastZ = hero.z;
      if (moved < 2) phase = (phase + moved * k) % 6283.185;
      const target = hero.moving ? 1 : 0;
      gait += (target - gait) * Math.min(1, dt * 10);
      trs(hero.x, 0, hero.z, 0, hero.yaw, 0, 1, 1, 1, m);
      pose[0] = phase;
      pose[1] = gait;
      pose[2] = 0;
      pose[3] = 0;
      inst.emissive = hero.hurtT < HURT_FLASH ? (1 - hero.hurtT / HURT_FLASH) * 0.45 : 0;
      list.set(0, m, inst);
      frame.list(list);
      // The blade rides the right (-x) hand, forward of the body.
      const sy = Math.sin(hero.yaw);
      const cy = Math.cos(hero.yaw);
      const lx = -0.45;
      const lz = 0.55;
      sword[0] = hero.x + lx * cy + lz * sy;
      sword[1] = 1.2;
      sword[2] = hero.z - lx * sy + lz * cy;
    },
    dispose() {
      list.destroy();
      mesh.destroy();
      mat.destroy();
    },
  };
}

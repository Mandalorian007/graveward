/**
 * The dead: one material and one keyed `InstanceList` per body, posed from the run's view every
 * frame with no allocation. They are built in `dead-bodies.ts` and drawn with the crowd material
 * (`dead-rig.ts`). The Warden is drawn in `warden.ts`.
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
import type { EnemyView } from '../rules/types';
import { HERO } from '../rules/world';
import { type DeadBody, deadKinds } from './dead-bodies';
import { createDeadMaterial, POCKET_FLOATS, POCKET_OFFSET, packDead } from './dead-rig';
import { trs } from './geo';

/**
 * Seconds each kind takes to climb out of the ground (phase 0) and to dissolve (phase 2), in
 * `ENEMY_KINDS` order. Read from the rules, so the pose always ends when the phase does.
 */
export const RISE_TIME: readonly number[] = KIND_STATS.map((k) => k.rise);
export const DIE_TIME: readonly number[] = KIND_STATS.map((k) => k.die);
/** Seconds the hit flash lasts (the body turns pale ash; a colour, not bloom). */
const HIT_FLASH = 0.15;
/** Past this many dead on screen each hit flash is drawn softer (see `crowdFlash`). */
const FLASH_CROWD = 120;
/** Seconds a struck body takes to straighten again. */
const FLINCH = 0.32;
/**
 * The Brute reads as the heavy one in any crowd: drawn bigger and broader than its fellows, it
 * walks stooped and rolling, and before each blow (`EnemyView.wind01`: a swing or a thrown
 * headstone) it rears back with its fists up and its body lit pale, then slams forward.
 */
const BRUTE = 2;
const BRUTE_SIZE = 1.2;
const BRUTE_BROAD = 1.12;
/** Seconds the slam after a swing lasts. */
const SLAM = 0.3;
/** Instances per kind, in `ENEMY_KINDS` order. */
export const KIND_CAPACITY = [1500, 600, 600, 64, 4] as const;

/**
 * The pocket round the hero (`POCKET_R` in dead-rig.ts) opens as the press round him thickens:
 * not at all with `POCKET_FROM` or fewer of the risen dead within `POCKET_NEAR` m of him, fully
 * from `POCKET_FULL`, easing at `POCKET_EASE` per second so it never flickers. A Brute or a
 * Grave Knight thins by only `POCKET_BIG` of that (the ones that kill fastest must stay easy to
 * see); the Bell-Eater never does, nor does anything drawn as a silhouette (the codex).
 */
const POCKET_NEAR = 2.2;
const POCKET_FROM = 1;
const POCKET_FULL = 5;
const POCKET_EASE = 4;
const POCKET_BIG = 0.6;
/**
 * The deep press (wave 13): how many of the risen dead stand within `DEEP_NEAR` m of him, from
 * `DEEP_FROM` (0) to `DEEP_FULL` (1), eased like the pocket. It widens the pocket and lets more
 * through (`POCKET_DEEP_*` in dead-rig.ts), and it thickens his outline (`setGhostPress`).
 */
const DEEP_NEAR = 3.6;
const DEEP_FROM = 8;
const DEEP_FULL = 20;
/**
 * A striker: risen and within its touch reach of him (the rules' reach plus `STRIKE_SLACK` m), or
 * a Brute winding up within `STRIKE_WIND` m. It keeps its body in the pocket.
 */
const STRIKE_SLACK = 0.45;
const STRIKE_WIND = 5;

const TABLE = 4096; // power of two, well above the live count
const MASK = TABLE - 1;
const EMPTY = 0xffffffff;

function smooth01(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

export interface Crowd {
  readonly bodies: readonly DeadBody[];
  readonly lists: readonly InstanceList[];
  /** Instances drawn last frame, all kinds. */
  readonly drawn: number;
  /** How enraged the Bell-Eater is drawn, 0..1 (eased toward `bossPhase` 2). */
  readonly rage: number;
  /** 0..1 while a Grave Knight (0) or the Bell-Eater (1) is climbing out; 0 when none is. */
  readonly rising: Float32Array;
  /** 0..1: how open the pocket round the hero is now (also the mark's weight in a press). */
  readonly pocket: number;
  /** 0..1: how deep the press round him is (a wider pocket, a stronger outline). */
  readonly deep: number;
  /** How many of the dead are drawn as strikers this frame (dev, for the measures). */
  readonly strikers: number;
  /** Dev: false draws the press whole, as before the pocket (before-and-after measures). */
  pocketOn: boolean;
  /** Dev: true draws the dead in a flat key colour (the pocket measure counts what they cover). */
  keyed: boolean;
  /**
   * 0..1: how far every body is drawn as a plain black shape, with no glow, rim or eyes (the
   * codex's dead you have not met). 0 in the night. Rides the instance's emissive as a negative.
   */
  silhouette: number;
  draw(
    frame: Frame,
    enemies: EnemyView,
    heroX: number,
    heroZ: number,
    dt: number,
    time: number,
    bossPhase: number,
  ): void;
  dispose(): void;
}

export function createCrowd(renderer: Renderer): Crowd {
  const bodies = deadKinds();
  const meshes: Mesh[] = [];
  const mats: Material[] = [];
  const lists: InstanceList[] = [];
  for (let k = 0; k < bodies.length; k++) {
    const b = bodies[k];
    const mesh = renderer.createMesh({ ...b.geometry, label: `gw-${b.name}` });
    const mat = createDeadMaterial(renderer, `gw-${b.name}`, b.look, b.joints);
    const list = renderer.createInstanceList(mesh, mat, KIND_CAPACITY[k]);
    list.castShadow = true;
    meshes.push(mesh);
    mats.push(mat);
    lists.push(list);
  }
  // The Bell-Eater's two outlines, calm and enraged, and the blend of them now on the GPU.
  const BOSS = bodies.length - 1;
  const boss = bodies[BOSS];
  const calmRig = packDead(boss.look, boss.joints);
  const rageRig = packDead(boss.look, boss.chargedJoints ?? boss.joints);
  const mixRig = new Float32Array(calmRig.length);
  let rage = 0;
  let rageSent = 0;
  const rising = new Float32Array(2);
  const strideK = new Float32Array(bodies.map((b) => (2 * Math.PI) / b.stride));
  const heights = new Float32Array(bodies.map((b) => b.height));
  const bobs = new Float32Array(bodies.map((b) => b.bob));

  // id -> last position, walk phase, gait, frame stamp.
  const tId = new Uint32Array(TABLE).fill(EMPTY);
  const tX = new Float32Array(TABLE);
  const tZ = new Float32Array(TABLE);
  const tPhase = new Float32Array(TABLE);
  const tGait = new Float32Array(TABLE);
  const tStamp = new Uint32Array(TABLE);
  /** Last frame's wind-up (0..1) and seconds since a wound-up blow fell (the slam). */
  const tWind = new Float32Array(TABLE);
  const tSlam = new Float32Array(TABLE).fill(99);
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
    tWind[s] = 0;
    tSlam[s] = 99;
    return s;
  };

  const m = new Float32Array(12);
  /** Frames left in which every kind is drawn, seen or not, so no pipeline compiles mid-night. */
  let warmFrames = 4;
  const tint = new Float32Array([1, 1, 1, 1]);
  const uv = new Float32Array([0, 0, 0, 0]);
  const pose = new Float32Array(4);
  const inst = {
    tint: tint as ArrayLike<number>,
    uv: uv as ArrayLike<number>,
    params: pose as ArrayLike<number>,
    emissive: 0,
  };
  const fill = new Int32Array(bodies.length);
  let drawn = 0;
  let pocket = 0;
  let deep = 0;
  let strikers = 0;
  const pocketRow = new Float32Array(POCKET_FLOATS);
  const strikeR = KIND_STATS.map((k) => k.r + HERO.r + STRIKE_SLACK);
  // The strength last sent to each kind: a closed pocket is sent once, not every frame.
  const pocketSent = new Float32Array(bodies.length);
  let keySent = 0;

  return {
    bodies,
    lists,
    silhouette: 0,
    get drawn() {
      return drawn;
    },
    get rage() {
      return rage;
    },
    get pocket() {
      return Math.max(0, pocket);
    },
    get deep() {
      return deep;
    },
    get strikers() {
      return strikers;
    },
    pocketOn: true,
    keyed: false,
    rising,
    draw(frame, e, hx, hz, dt, time, bossPhase) {
      stamp++;
      const winds = e.wind01;
      const sil = Math.min(1, Math.max(0, this.silhouette));
      if (warmFrames > 0) warmFrames--;
      rage += ((bossPhase >= 2 ? 1 : 0) - rage) * Math.min(1, dt * 1.6);
      if (Math.abs(rage - rageSent) > 0.004 || (rage < 0.004 && rageSent !== 0)) {
        rageSent = rage < 0.004 ? 0 : rage;
        const k = rageSent * rageSent * (3 - 2 * rageSent);
        for (let i = 0; i < mixRig.length; i++)
          mixRig[i] = calmRig[i] + (rageRig[i] - calmRig[i]) * k;
        mats[BOSS].setUniforms(mixRig);
      }
      rising[0] = 0;
      rising[1] = 0;
      fill.fill(0);
      for (const l of lists) l.clear();
      const idt = dt > 1e-4 ? 1 / dt : 0;
      // A thick crowd is struck all the time: at full strength its flashes turn the whole press
      // pale and the hero is lost in it. The more there are, the softer each flash.
      const crowdFlash = drawn <= FLASH_CROWD ? 1 : Math.max(0.35, FLASH_CROWD / drawn);
      let pressed = 0;
      let close = 0;
      strikers = 0;
      for (let i = 0; i < e.count; i++) {
        const k = e.kind[i];
        const list = lists[k];
        if (!list || fill[k] >= list.capacity) continue;
        const id = e.id[i];
        const x = e.x[i];
        const z = e.z[i];
        const d2 = (x - hx) ** 2 + (z - hz) ** 2;
        if (e.phase[i] === 1) {
          if (d2 < POCKET_NEAR * POCKET_NEAR) pressed++;
          if (d2 < DEEP_NEAR * DEEP_NEAR) close++;
        }
        const s = slotOf(id, x, z);
        const mdx = x - tX[s];
        const mdz = z - tZ[s];
        const moved = Math.sqrt(mdx * mdx + mdz * mdz);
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
        const big = k >= 3;
        const hit = e.hitT[i];
        const states = e.states[i];
        // No two alike: each is a little taller or shorter, broader or thinner, lighter or
        // darker, leaning its own way, so a press of them is a crowd of bodies and not a texture.
        const h1 = (id * 0.618034) % 1;
        const h2 = (id * 0.414214) % 1;
        const h3 = (id * 0.732051) % 1;
        const vary = big ? 0.25 : 1;
        let y = 0;
        let pitch = 0;
        let roll = (h2 - 0.5) * 0.16 * vary;
        let yaw = e.yaw[i] + (h3 - 0.5) * 0.3 * vary;
        let reach = 0;
        let dissolve = 0;
        let gait = tGait[s];
        let grow = 1;
        let bossRise = 0;
        /** 0..1: how far a Brute is through its wind-up (it is lit pale with it). */
        let brute = 0;
        // Struck: it snaps back from the blow and straightens again.
        let flinch = 0;
        if (hit < FLINCH) {
          const f = 1 - hit / FLINCH;
          flinch = f * f * (big ? 0.5 : 1);
        }
        if (ph === 0) {
          const r = Math.min(1, t / RISE_TIME[k]);
          gait = 0;
          if (!big) {
            // Climbing out: the hands and the head break the ground first and hold a moment,
            // then it drags itself up bent double and straightens.
            const a = smooth01(r / 0.35);
            const b = smooth01((r - 0.3) / 0.7);
            y = -h * (0.92 - 0.3 * a - 0.62 * b);
            pitch = 0.75 * a * (1 - b);
            reach = a * (1 - b * b);
            yaw += Math.sin(t * 27 + id) * 0.07 * (1 - b);
          } else if (k === 3) {
            // The Grave Knight: the blade stands out of the earth first, upright and lit; then
            // he hauls himself out bent over it, and straightens with it back on his shoulder.
            const a = smooth01(r / 0.3);
            const b = smooth01((r - 0.3) / 0.45);
            const c = smooth01((r - 0.75) / 0.25);
            y = -h * (0.98 - 0.4 * a - 0.5 * b - 0.08 * c);
            pitch = 0.6 * b * (1 - c);
            reach = 0.55 * b * (1 - c);
            // The earth shakes him as he breaks it.
            yaw += Math.sin(t * 31) * 0.05 * (1 - c) * b;
            rising[0] = Math.max(rising[0], Math.sin(r * Math.PI));
          } else {
            // The Bell-Eater: horns and claws break the ground and hold; it drags the hump up
            // bent double; then it rears to its full height and past it, and settles.
            const a = smooth01(r / 0.1);
            const b = smooth01((r - 0.12) / 0.33);
            const c = smooth01((r - 0.42) / 0.58);
            const rear = Math.sin(c * Math.PI);
            y = -h * (0.96 - 0.5 * a - 0.4 * b - 0.06 * c);
            pitch = 0.5 * a * (1 - b) + 0.3 * b * (1 - c) - 0.34 * rear;
            reach = a * (1 - c * c);
            // It rears to well over its height, arms wide and the bell blazing, and it owns the
            // screen for that second; then it comes down to its knuckles.
            grow = 1 + 0.4 * rear * b;
            bossRise = Math.max(bossRise, Math.max(rear, 0.55 * a * (1 - c)));
            yaw += Math.sin(t * 23) * 0.05 * b * (1 - c);
            rising[1] = Math.max(rising[1], Math.sin(r * Math.PI));
          }
        } else if (ph === 2) {
          const d = Math.min(1, t / DIE_TIME[k]);
          if (k === 3) {
            // The Grave Knight: struck back on his heels, down on his knees, then pitched
            // forward on his face, and he is ash as he lands.
            const reel = Math.sin(Math.min(1, d / 0.18) * Math.PI);
            const knees = smooth01(d / 0.3);
            const topple = smooth01((d - 0.22) / 0.4);
            y = -h * (0.24 * knees + 0.12 * topple);
            pitch = -0.3 * reel + 0.35 * knees + 0.95 * topple;
            roll += (h1 - 0.5) * 0.5 * topple;
            flinch = Math.max(flinch, reel);
            dissolve = Math.min(1, Math.max(0, (d - 0.3) / 0.7));
          } else if (big) {
            // The great ones go to their knees before they go to ash.
            const fall = smooth01(d / 0.6);
            y = -fall * 0.3 * h;
            pitch = fall * 0.6;
            dissolve = Math.min(1, Math.max(0, (d - 0.25) / 0.75));
          } else {
            // Thrown back off its feet by the blow that killed it, and ash before it lands.
            const fall = 1 - (1 - d) * (1 - d);
            pitch = -1.25 * fall - 0.2 * Math.min(1, d * 6);
            roll += (h1 - 0.5) * 1.1 * fall;
            y = -0.3 * h * fall;
            flinch = Math.max(flinch, Math.min(1, d * 5));
            dissolve = Math.min(1, 0.04 + Math.max(0, (d - 0.38) / 0.62));
          }
          gait *= 1 - d;
        } else {
          // Reaching for the Warden when close.
          const d = Math.sqrt((hx - x) * (hx - x) + (hz - z) * (hz - z));
          reach = Math.max(0, Math.min(1, (1.4 + h * 0.25 - d) / 0.8));
          // The step: the body rises and falls twice a stride, and leans into a run.
          y = -bobs[k] * gait * (0.5 + 0.5 * Math.cos(tPhase[s] * 2));
          if (k === 1) pitch = 0.1 * gait;
          if (states & 2) {
            // Pinned: nailed where it stands, and straining against the nail.
            gait = 0;
            reach = Math.max(reach, 0.35 + 0.15 * Math.sin(time * 9 + id));
            yaw += Math.sin(time * 13 + id * 1.7) * 0.05;
          }
          pitch -= flinch * (big ? 0.16 : 0.42);
          if (k === BRUTE) {
            // Heavy: stooped over its own weight, rolling side to side as it walks.
            pitch += 0.14;
            roll += Math.sin(tPhase[s]) * 0.08 * gait;
            const wind = winds ? winds[i] : 0;
            if (tWind[s] > 0.5 && wind === 0) tSlam[s] = 0;
            tWind[s] = wind;
            tSlam[s] += dt;
            if (wind > 0) {
              // The wind-up: it rears back with both fists high and shakes with the strain.
              const a = smooth01(wind / 0.6);
              pitch -= 0.55 * a;
              reach = Math.max(reach, a);
              gait = 0;
              y += 0.08 * a;
              yaw += Math.sin(time * 40 + id) * 0.04 * a;
              grow = 1 + 0.08 * a;
              brute = a;
            } else if (tSlam[s] < SLAM) {
              // The blow: thrown forward and down, and back up.
              const f = 1 - tSlam[s] / SLAM;
              pitch += 0.6 * f * f;
              reach = Math.max(reach, f);
            }
          }
          if (k === BOSS && rage > 0) {
            // Enraged it cannot stand still: it stamps on the spot, sways and heaves.
            tPhase[s] = (tPhase[s] + dt * 5.5 * rage) % 6283.185;
            gait = Math.max(gait, 0.5 * rage);
            yaw += Math.sin(time * 2.3) * 0.16 * rage;
            grow = 1 + (0.05 + 0.03 * Math.sin(time * 5.1)) * rage;
            pitch = -0.06 * rage;
          }
        }
        if (k === 1) y += 0.2 + 0.1 * Math.sin(time * 2.2 + id); // wraiths float
        const heavy = k === BRUTE ? BRUTE_SIZE : 1;
        const sy = (1 + (h1 - 0.5) * 0.2 * vary) * grow * heavy;
        const sx = (1 + (h2 - 0.5) * 0.14 * vary) * grow * heavy * (k === BRUTE ? BRUTE_BROAD : 1);
        // A blow shoves it back half a step along the way it faces, and it recovers.
        const kb = flinch * (big ? 0.12 : 0.3);
        trs(x - Math.sin(yaw) * kb, y, z - Math.cos(yaw) * kb, pitch, yaw, roll, sx, sy, sx, m);
        pose[0] = tPhase[s];
        pose[1] = gait;
        pose[2] = dissolve;
        pose[3] = reach;
        uv[0] = (id * 0.754877) % 1;
        // A striker is flagged with a charge below zero (only the boss carries a charge).
        const striker =
          k !== BOSS &&
          ph === 1 &&
          (d2 < strikeR[k] * strikeR[k] || (brute > 0 && d2 < STRIKE_WIND * STRIKE_WIND));
        if (striker) strikers++;
        uv[1] = k === BOSS ? Math.max(rage, bossRise) : striker ? -1 : 0;
        uv[2] = ph === 1 ? states & 15 : 0;
        uv[3] = flinch;
        // Wear: each a shade of its own, and the hurt fade toward ash-grey. Never a state hue.
        const hp = e.hp01[i];
        const wear = (1 - (1 - hp) * 0.2) * (1 + (h3 - 0.5) * 0.5 * vary);
        const warm = (h1 - 0.5) * 0.1 * vary;
        tint[0] = wear * (1 + warm);
        tint[1] = wear;
        tint[2] = wear * (1 - warm + (1 - hp) * 0.05);
        // A blink, not a white-out: the great ones are hit all the time and must keep their look.
        // And softer still pressed round the hero, where a pale wall hid him.
        let flash = 0;
        if (hit < HIT_FLASH) {
          const dh = Math.sqrt((hx - x) * (hx - x) + (hz - z) * (hz - z));
          const near = dh >= 4 ? 1 : dh <= 1.2 ? 0 : (dh - 1.2) / 2.8;
          flash = (1 - hit / HIT_FLASH) * (big ? 0.3 : 0.6) * crowdFlash * (0.4 + 0.6 * near);
        }
        // A Brute winding up is lit pale from within, brightest just before the blow: the body
        // tells you the blow is coming before the blow does (ash, never a state hue).
        if (brute > 0) flash = Math.max(flash, 0.12 + 0.33 * brute);
        inst.emissive = sil > 0 ? -sil : flash;
        list.set(fill[k], m, inst).setKey(fill[k], id);
        fill[k]++;
      }
      // The pocket: how thick the press round him is, eased, sent to every kind but the boss.
      const want =
        this.pocketOn && sil <= 0
          ? smooth01((pressed - POCKET_FROM) / (POCKET_FULL - POCKET_FROM))
          : 0;
      // Dev: switched back on, it snaps to the press (a before-and-after pair of frames).
      const wantDeep =
        this.pocketOn && sil <= 0 ? smooth01((close - DEEP_FROM) / (DEEP_FULL - DEEP_FROM)) : 0;
      const snap = !this.pocketOn || pocket < 0;
      if (!this.pocketOn) pocket = -1;
      else if (pocket < 0) pocket = want;
      else pocket += (want - pocket) * Math.min(1, dt * POCKET_EASE);
      deep += (wantDeep - deep) * (snap ? 1 : Math.min(1, dt * POCKET_EASE));
      if (deep < 1e-3) deep = 0;
      pocketRow[0] = hx;
      pocketRow[1] = hz;
      pocketRow[4] = deep;
      const p = Math.max(0, pocket);
      const key = this.keyed ? 1 : 0;
      // The boss is never thinned: its row stays the zeros its rig was packed with.
      for (let k = 0; k < BOSS; k++) {
        const pk = k >= 2 ? p * POCKET_BIG : p;
        if (pk === 0 && pocketSent[k] === 0 && key === keySent) continue;
        pocketRow[2] = pk;
        pocketRow[3] = key;
        pocketSent[k] = pk;
        mats[k].setUniforms(pocketRow, POCKET_OFFSET);
      }
      keySent = key;
      drawn = 0;
      for (let k = 0; k < lists.length; k++) {
        drawn += fill[k];
        if (fill[k] > 0) frame.list(lists[k]);
        else if (warmFrames > 0) {
          // One body of no size by the Warden: the kind's pipelines compile now, not on the
          // frame its first one rises.
          trs(hx, 0, hz, 0, 0, 0, 0, 0, 0, m);
          lists[k].set(0, m, inst);
          frame.list(lists[k]);
        }
      }
    },
    dispose() {
      for (const l of lists) l.destroy();
      for (const x of meshes) x.destroy();
      for (const x of mats) x.destroy();
    },
  };
}

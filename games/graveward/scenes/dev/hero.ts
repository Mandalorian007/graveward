/**
 * Hero and boss dev scene (`?scene=hero`, dev only): one figure in the real yard, under the real
 * lights and the game camera, turned to any facing. Owned by the hero lane. It is what the
 * turnaround sheets and the "is he visible from every side" e2e check are taken from.
 *
 * URL: `&who=warden|lamplighter|ossuarist|knight|bell|none`, `&yaw=deg` (0 faces the camera, 180 shows the back),
 * `&dist=metres` (camera distance; the game uses 22, and 27 with the Bell-Eater up),
 * `&walk=1`, `&state=idle|hurt|ward|rise|die|rage|cast`, `&t=seconds` (into the rise or the death),
 * `&at=x,z`, `&pause=1`, `&through=0`, `&crowd=N` (the dead chasing the Warden from the camera's side),
 * `&gear=id,id` (what the Warden wears; each id finds its own slot).
 * `window.__gwHero.set({...})` changes any of them without a reload; `frames` counts frames drawn.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { createWorldArt } from '../../art';
import { emptyEnemies, emptyRunView } from '../../art/horde';
import { GEAR, type GearItemId } from '../../content/gear';
import type { GwCtx } from '../../game/ctx';

type Who = 'warden' | 'lamplighter' | 'ossuarist' | 'knight' | 'bell' | 'none';
type State = 'idle' | 'hurt' | 'ward' | 'rise' | 'die' | 'rage' | 'cast';

interface HeroDev {
  who: Who;
  /** Degrees; 0 faces the game camera. */
  yaw: number;
  dist: number;
  walk: boolean;
  state: State;
  /** Seconds into the rise or the death. */
  t: number;
  pause: boolean;
  /** Draw the Warden's shape through what hides him (`&through=0` turns it off). */
  through: boolean;
  /** Gear ids he wears, comma separated. */
  gear: string;
  x: number;
  z: number;
  frames: number;
  set(patch: Partial<HeroDev>): void;
}

declare global {
  interface Window {
    __gwHero?: HeroDev;
  }
}

const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;
const KIND: Record<Who, number> = {
  warden: -1,
  lamplighter: -1,
  ossuarist: -1,
  knight: 3,
  bell: 4,
  none: -2,
};
const SPEED: Record<Who, number> = {
  warden: 5,
  lamplighter: 5.4,
  ossuarist: 4.8,
  knight: 2.2,
  bell: 1.6,
  none: 5,
};

export default function heroScene(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const art = createWorldArt(ctx);
  const view = emptyRunView();
  // `&crowd=N`: N of the dead chasing the figure from the camera's side, the worst case for
  // finding the Warden as he walks up the screen.
  const crowd = Math.max(0, Math.min(300, Number(q.get('crowd') ?? 0) || 0));
  view.enemies = emptyEnemies(4 + crowd);
  const offX = new Float32Array(crowd);
  const offZ = new Float32Array(crowd);
  for (let i = 0; i < crowd; i++) {
    // A wedge between him and the camera: 0.8 to 8 m toward it, wider with distance.
    const back = 0.8 + ((i * 0.618) % 1) * 7.2;
    const side = (((i * 0.7548 + 0.31) % 1) - 0.5) * (3 + back);
    offX[i] = -Math.SQRT1_2 * back + Math.SQRT1_2 * side;
    offZ[i] = Math.SQRT1_2 * back + Math.SQRT1_2 * side;
    view.enemies.id[i] = 100 + i;
    view.enemies.kind[i] = i % 11 === 0 ? 2 : i % 5 === 0 ? 1 : 0;
    view.enemies.hp01[i] = 1;
    view.enemies.phase[i] = 1;
    view.enemies.hitT[i] = 99;
  }
  const [ax, az] = (q.get('at') ?? '9,13').split(',').map(Number);
  const dev: HeroDev = {
    who: (q.get('who') as Who) ?? 'warden',
    yaw: Number(q.get('yaw') ?? 0),
    dist: Number(q.get('dist') ?? 22) || 22,
    walk: q.get('walk') === '1',
    state: (q.get('state') as State) ?? 'idle',
    t: Number(q.get('t') ?? 0),
    pause: q.get('pause') === '1',
    through: q.get('through') !== '0',
    gear: q.get('gear') ?? '',
    x: ax || 0,
    z: az || 0,
    frames: 0,
    set(patch) {
      Object.assign(dev, patch);
    },
  };
  if (!(dev.who in KIND)) dev.who = 'warden';
  window.__gwHero = dev;
  let worn = '';
  const wear = (): void => {
    if (dev.gear === worn) return;
    worn = dev.gear;
    const kit: Record<string, string> = {};
    for (const id of worn.split(',')) {
      const item = GEAR[id as GearItemId];
      if (item) kit[item.slot] = id;
    }
    view.hero.gear = kit;
  };
  let time = 0;
  let lastCast = 0;
  const eye = new Float32Array(3);
  const at = new Float32Array(3);

  const resize = () => {
    const { width, height } = ctx.surface.backbuffer;
    ctx.camera.setPerspective((40 * Math.PI) / 180, width / Math.max(1, height), 0.5, 160);
  };

  return {
    name: 'dev-hero',
    enter() {
      ctx.surface.onResize(resize);
      resize();
    },
    exit() {
      art.dispose();
      delete window.__gwHero;
    },
    update(dt) {
      if (dev.pause) return;
      time += dt;
      if (dev.state === 'rise' || dev.state === 'die') dev.t += dt;
      if (dev.walk) {
        // 0 faces the camera, which stands to the south-west of its focus.
        const yaw = (dev.yaw * Math.PI) / 180 - CAM_YAW;
        dev.x += Math.sin(yaw) * SPEED[dev.who] * dt;
        dev.z += Math.cos(yaw) * SPEED[dev.who] * dt;
        // Stay in the yard: turn back at the fence by wrapping to the far side of the centre.
        if (Math.hypot(dev.x, dev.z) > 24) {
          dev.x = -dev.x * 0.9;
          dev.z = -dev.z * 0.9;
        }
      }
    },
    render(frame, camera, alpha) {
      frame.clear(0.012, 0.014, 0.02);
      const yaw = (dev.yaw * Math.PI) / 180 - CAM_YAW;
      const h = view.hero;
      const e = view.enemies;
      const kind = KIND[dev.who];
      if (kind === -2) {
        // Nothing: the bare ground, for a before-and-after pixel count.
        art.showHero = false;
        e.count = 0;
        view.bossPhase = 0;
      } else if (kind < 0) {
        art.showHero = true;
        art.heroClass = dev.who === 'lamplighter' || dev.who === 'ossuarist' ? dev.who : 'warden';
        // Dead (the Lamplighter falls and goes to ash), or casting once a second.
        h.hp = dev.state === 'die' ? 0 : 1;
        if (dev.state === 'cast' && !dev.pause && time - lastCast > 1) {
          lastCast = time;
          art.heroCast();
        }
        wear();
        e.count = crowd;
        for (let i = 0; i < crowd; i++) {
          e.x[i] = dev.x + offX[i];
          e.z[i] = dev.z + offZ[i];
          e.yaw[i] = Math.atan2(-offX[i], -offZ[i]);
        }
        h.x = dev.x;
        h.z = dev.z;
        h.yaw = yaw;
        h.moving = dev.walk;
        h.hurtT = dev.state === 'hurt' ? 0.05 : 99;
        h.untouchableT = dev.state === 'ward' ? 1 : 0;
        view.bossPhase = 0;
      } else {
        art.showHero = false;
        // The Warden is elsewhere, so the figure does not reach for him.
        h.x = dev.x + 40;
        h.z = dev.z + 40;
        e.count = 1;
        e.id[0] = 7;
        e.kind[0] = kind;
        e.x[0] = dev.x;
        e.z[0] = dev.z;
        e.yaw[0] = yaw;
        e.hp01[0] = dev.state === 'rage' ? 0.4 : 1;
        e.phase[0] = dev.state === 'rise' ? 0 : dev.state === 'die' ? 2 : 1;
        e.phaseT[0] = dev.t;
        e.hitT[0] = dev.state === 'hurt' ? 0.03 : 99;
        view.bossPhase = kind === 4 ? (dev.state === 'rage' ? 2 : 1) : 0;
      }
      at[0] = dev.x;
      at[1] = 0;
      at[2] = dev.z;
      const flat = dev.dist * Math.cos(CAM_PITCH);
      eye[0] = at[0] - flat * Math.sin(CAM_YAW);
      eye[1] = dev.dist * Math.sin(CAM_PITCH);
      eye[2] = at[2] + flat * Math.cos(CAM_YAW);
      camera.lookAt(eye, at);
      art.warden.showThrough = dev.through;
      art.warden.still = dev.pause;
      if (art.lamplighter) {
        art.lamplighter.showThrough = dev.through;
        art.lamplighter.still = dev.pause;
      }
      if (art.ossuarist) {
        art.ossuarist.showThrough = dev.through;
        art.ossuarist.still = dev.pause;
      }
      art.draw(frame, camera, view, alpha, time);
      dev.frames++;
    },
  };
}

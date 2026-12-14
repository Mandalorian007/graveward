/**
 * C6: `createRun`, the whole night as a pure fixed-step sim. Owned by the rules-core lane.
 *
 * M0 stub: the hero walks inside the fence and the clock runs to dawn. No dead yet. It exists so
 * the shell lane can wire the night scene against the real interface from day one.
 */
import { computeModifiers, createBuild } from './build';
import { createRandom } from './rng';
import type {
  BuildState,
  Choice,
  EnemyView,
  Pending,
  Run,
  RunEvent,
  RunHud,
  RunInput,
  RunOptions,
  RunView,
  ShardView,
} from './types';

import { ARENA_RADIUS as ARENA } from './yard';

const DAWN = 600;
const SPEED = 5;

function emptyEnemies(cap: number): EnemyView {
  return {
    count: 0,
    id: new Uint32Array(cap),
    kind: new Uint8Array(cap),
    x: new Float32Array(cap),
    z: new Float32Array(cap),
    yaw: new Float32Array(cap),
    hp01: new Float32Array(cap),
    states: new Uint8Array(cap),
    phase: new Uint8Array(cap),
    phaseT: new Float32Array(cap),
    hitT: new Float32Array(cap),
  };
}

export function createRun(opts: RunOptions): Run {
  const rng = createRandom(opts.seed);
  const build: BuildState = createBuild(opts.classId, rng.fork('build'));
  const shards: ShardView = {
    count: 0,
    x: new Float32Array(0),
    z: new Float32Array(0),
    homing: new Uint8Array(0),
  };
  const view: RunView = {
    hero: { x: 0, z: 0, yaw: 0, moving: false, hp: 100, hpMax: 100, guard01: 0, hurtT: 99 },
    enemies: emptyEnemies(0),
    ground: [],
    actors: [],
    shards,
    shrines: [],
    arenaRadius: ARENA,
  };
  let time = 0;
  let pending: Pending | null = null;
  const queue: RunEvent[] = [];
  const hud: RunHud = {
    time: 0,
    dawnAt: DAWN,
    level: 1,
    xp01: 0,
    kills: 0,
    hp01: 1,
    guard01: 0,
    slots: [],
    keepsakes: build.keepsakes,
    gear: build.gear,
    rites: build.rites,
    rerolls: build.rerolls,
    banishes: build.banishes,
    boss: null,
  };

  return {
    view,
    build,
    get pending() {
      return pending;
    },
    hud() {
      hud.time = time;
      hud.slots = build.skills.map((s) => ({
        id: s.id,
        rank: s.rank,
        oath: s.oath,
        cooldown01: 0,
      }));
      return hud;
    },
    step(input: RunInput, dt: number) {
      if (pending) return;
      const mods = computeModifiers(build);
      const h = view.hero;
      const len = Math.hypot(input.moveX, input.moveZ);
      h.moving = len > 0.05;
      if (h.moving) {
        const k = (SPEED * mods.moveSpeed * dt) / Math.max(1, len);
        h.x += input.moveX * k;
        h.z += input.moveZ * k;
        h.yaw = Math.atan2(input.moveX, input.moveZ);
        const r = Math.hypot(h.x, h.z);
        if (r > ARENA - 1) {
          h.x *= (ARENA - 1) / r;
          h.z *= (ARENA - 1) / r;
        }
      }
      time += dt;
      if (time >= DAWN) {
        queue.push({ type: 'dawn' });
        pending = {
          kind: 'ended',
          result: { won: true, time, level: 1, kills: 0, build, chainsSeen: [] },
        };
      }
    },
    drainEvents(out: RunEvent[]) {
      out.length = 0;
      for (const e of queue) out.push(e);
      queue.length = 0;
      return out.length;
    },
    choose(_choice: Choice) {
      if (pending?.kind !== 'ended') pending = null;
    },
  };
}

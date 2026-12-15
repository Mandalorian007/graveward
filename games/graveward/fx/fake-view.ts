/**
 * A fake run for the fx dev scene and tests: a `RunView` and a stream of `RunEvent`s that show
 * every skill, every ground kind, all four states on a crowd, chain flashes, every enemy warning,
 * the shrines and the boss, without the rules. Parts and fields are the ones the rules emit. Pure TypeScript (no engine), deterministic, allocation-free per step.
 */
import type {
  EnemyView,
  GroundEffect,
  GroundKind,
  RunEvent,
  RunView,
  Shrine,
  ShrineFx,
  SkillActor,
  SkillId,
  StateId,
  Telegraph,
} from '../rules/types';
import { ENEMY_KINDS, STATE_BIT } from '../rules/types';
import { ARENA_RADIUS } from '../rules/yard';

export type FakeMode =
  | 'all'
  | 'states'
  | 'ground'
  | 'events'
  | 'danger'
  | 'gravediggers-arc'
  | 'coffin-nails'
  | 'hearse-wheel'
  | 'vigil-candles'
  | 'passing-bell'
  | 'last-words'
  | 'pallbearers'
  | 'grasping-plot'
  | 'murder-of-ravens'
  | 'funeral-march'
  | 'ossuary-choir'
  | 'fence-line'
  | 'censer'
  | 'restless-hound'
  | 'carrion-verdict'
  | 'breaking-wheel'
  | 'unmarked-grave'
  | 'deathwatch'
  | 'shrines';

export const FAKE_MODES: readonly FakeMode[] = [
  'all',
  'states',
  'ground',
  'events',
  'danger',
  'gravediggers-arc',
  'coffin-nails',
  'hearse-wheel',
  'vigil-candles',
  'passing-bell',
  'last-words',
  'pallbearers',
  'grasping-plot',
  'murder-of-ravens',
  'funeral-march',
  'ossuary-choir',
  'fence-line',
  'censer',
  'restless-hound',
  'carrion-verdict',
  'breaking-wheel',
  'unmarked-grave',
  'deathwatch',
  'shrines',
];

/** The modes that show one skill alone (the contact sheet: one capture each). */
export const SKILL_MODES: readonly SkillId[] = FAKE_MODES.filter(
  (m) => !['all', 'states', 'ground', 'events', 'danger', 'shrines'].includes(m),
) as SkillId[];

const CAP = 512;
const MAX_ACTORS = 64;
const MAX_GROUND = 48;
const MAX_EVENTS = 256;
const TAU = Math.PI * 2;

export interface FakeRun {
  readonly view: RunView;
  readonly mode: FakeMode;
  /** Seconds since the mode began. */
  readonly time: number;
  /** `crowd` sizes the `all` mode; `skillCrowd` sizes the one-skill modes (default 80). */
  setMode(mode: FakeMode, crowd?: number, skillCrowd?: number): void;
  step(dt: number): void;
  drainEvents(out: RunEvent[]): number;
  /** Queue a chain flash now (dev key). */
  chainNow(first: boolean): void;
}

function makeEnemies(): EnemyView {
  return {
    count: 0,
    id: new Uint32Array(CAP),
    kind: new Uint8Array(CAP),
    x: new Float32Array(CAP),
    z: new Float32Array(CAP),
    yaw: new Float32Array(CAP),
    hp01: new Float32Array(CAP),
    states: new Uint8Array(CAP),
    phase: new Uint8Array(CAP),
    phaseT: new Float32Array(CAP),
    hitT: new Float32Array(CAP),
  };
}

const CHAINS: readonly [SkillId, SkillId, string][] = [
  ['gravediggers-arc', 'vigil-candles', 'Wake candle'],
  ['coffin-nails', 'hearse-wheel', 'Running nail'],
  ['vigil-candles', 'passing-bell', 'Burning toll'],
  ['last-words', 'murder-of-ravens', 'Carrion verdict'],
  ['coffin-nails', 'pallbearers', 'Nailed lid'],
  ['gravediggers-arc', 'grasping-plot', 'Restless earth'],
];

export function createFakeRun(mode: FakeMode = 'all', crowd = 300, skillCrowd = 80): FakeRun {
  const enemies = makeEnemies();
  const groundPool: GroundEffect[] = [];
  for (let i = 0; i < MAX_GROUND; i++) {
    groundPool.push({ id: i + 1, kind: 'grave', x: 0, z: 0, r: 1, ttl: 1, life: 1, state: null });
  }
  const actorPool: SkillActor[] = [];
  for (let i = 0; i < MAX_ACTORS; i++) {
    actorPool.push({
      id: 1000 + i,
      skill: 'coffin-nails',
      part: 'nail',
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      t: 0,
      scale: 1,
    });
  }
  const ground: GroundEffect[] = [];
  const actors: SkillActor[] = [];
  const shards = {
    count: 0,
    x: new Float32Array(128),
    z: new Float32Array(128),
    homing: new Uint8Array(128),
    xp: new Float32Array(128).fill(1),
  };
  const shrines: Shrine[] = [];
  const telegraphs: Telegraph[] = [];
  const shrineFx: ShrineFx[] = [];
  const telPool: Telegraph[] = [];
  for (let i = 0; i < 8; i++) {
    telPool.push({
      id: 500 + i,
      enemyId: 0,
      kind: 'slam',
      x: 0,
      z: 0,
      yaw: 0,
      r: 1,
      arc: 0,
      len: 0,
      t: 0,
      grow: 0,
    });
  }
  const sfxPool: ShrineFx[] = [];
  for (let i = 0; i < 6; i++) {
    sfxPool.push({ id: 600 + i, kind: 'arc', x: 0, z: 0, x2: 0, z2: 0, t: 0 });
  }
  const view: RunView = {
    hero: {
      x: 0,
      z: 0,
      yaw: 0,
      moving: false,
      hp: 100,
      hpMax: 100,
      guard01: 0,
      hurtT: 99,
      untouchableT: 0,
    },
    enemies,
    ground,
    actors,
    shards,
    shrines,
    arenaRadius: ARENA_RADIUS,
    telegraphs,
    shrineFx,
    bossPhase: 0,
    stormT: 0,
    pyreT: 0,
    tier: 0,
  };
  const events: RunEvent[] = [];
  const evPool: RunEvent[] = [];
  let seed = 12345;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const state = {
    mode,
    crowd,
    skillCrowd,
    time: 0,
    nextHit: 0,
    nextChain: 0.4,
    nextEvent: 0,
    eventStep: 0,
    chainStep: 0,
  };

  // ------------------------------------------------------------------ crowd ----
  const placeCrowd = (n: number, r0: number, r1: number) => {
    enemies.count = Math.min(CAP, n);
    for (let i = 0; i < enemies.count; i++) {
      const a = rnd() * TAU;
      const r = r0 + Math.sqrt(rnd()) * (r1 - r0);
      enemies.id[i] = i + 1;
      // Mostly shamblers and wraiths, some brutes, a knight.
      const k = rnd();
      enemies.kind[i] = i === 0 ? 3 : k < 0.6 ? 0 : k < 0.85 ? 1 : 2;
      enemies.x[i] = Math.sin(a) * r;
      enemies.z[i] = Math.cos(a) * r;
      enemies.yaw[i] = a + Math.PI;
      enemies.hp01[i] = 1;
      enemies.states[i] = 0;
      enemies.phase[i] = 1;
      enemies.phaseT[i] = 5;
      enemies.hitT[i] = 9;
    }
  };

  const addGround = (
    kind: GroundKind,
    x: number,
    z: number,
    r: number,
    s: StateId | null,
    x2?: number,
    z2?: number,
  ) => {
    if (ground.length >= MAX_GROUND) return;
    const g = groundPool[ground.length]!;
    g.kind = kind;
    g.x = x;
    g.z = z;
    g.r = r;
    g.state = s;
    g.life = 9999;
    g.ttl = 9998;
    if (kind === 'open-grave') {
      // The rules put the fraction still open in ttl for this kind.
      g.life = 1;
      g.ttl = 1;
    }
    if (x2 === undefined) {
      delete g.x2;
      delete g.z2;
    } else {
      g.x2 = x2;
      g.z2 = z2;
    }
    ground.push(g);
  };

  const setStatesBy = (fn: (i: number, x: number, z: number) => number) => {
    for (let i = 0; i < enemies.count; i++) enemies.states[i] = fn(i, enemies.x[i]!, enemies.z[i]!);
  };

  const inCandle = (x: number, z: number) => {
    for (const g of ground) {
      if (g.kind === 'candle' && (g.x - x) ** 2 + (g.z - z) ** 2 < g.r * g.r) return true;
    }
    return false;
  };

  const build = () => {
    ground.length = 0;
    actors.length = 0;
    shards.count = 0;
    shrines.length = 0;
    telegraphs.length = 0;
    shrineFx.length = 0;
    view.bossPhase = 0;
    view.bossHide01 = 1;
    view.bossAbsorbT = 99;
    view.stormT = 0;
    view.pyreT = 0;
    view.tier = 0;
    seed = 12345;
    const m = state.mode;
    if (m === 'states') {
      // Four clusters, one state each, in the four screen corners around the hero.
      enemies.count = 0;
      const cluster = (cx: number, cz: number, n: number, bits: number) => {
        for (let k = 0; k < n && enemies.count < CAP; k++) {
          const i = enemies.count++;
          const a = rnd() * TAU;
          const r = Math.sqrt(rnd()) * 3.2;
          enemies.id[i] = i + 1;
          enemies.kind[i] = rnd() < 0.75 ? 0 : 1;
          enemies.x[i] = cx + Math.sin(a) * r;
          enemies.z[i] = cz + Math.cos(a) * r;
          enemies.yaw[i] = rnd() * TAU;
          enemies.hp01[i] = 1;
          enemies.states[i] = bits;
          enemies.phase[i] = 1;
          enemies.phaseT[i] = 5;
          enemies.hitT[i] = 9;
        }
      };
      // Screen axes for the 45-degree camera: right = (c, s), up-screen = (-s, c) in xz... use
      // world offsets that land in the four quadrants of the view.
      cluster(-7, -2, 22, STATE_BIT.grave);
      cluster(2, -7, 22, STATE_BIT.pinned);
      cluster(7, 2, 22, STATE_BIT.candlelight);
      cluster(-2, 7, 22, 0);
      // One Named enemy in the plain cluster.
      enemies.states[enemies.count - 1] = STATE_BIT.named;
      enemies.kind[enemies.count - 1] = 2;
      addGround('grave', -6, -4.5, 1, 'grave');
      addGround('grave', -9, -0.5, 1, 'grave');
      addGround('candle', 7, 2, 3.6, 'candlelight');
    } else if (m === 'danger') {
      // The Bell-Eater and a Grave Knight by the hero, three shrines, an open grave.
      enemies.count = 2;
      const put = (i: number, kind: number, x: number, z: number) => {
        enemies.id[i] = i + 1;
        enemies.kind[i] = kind;
        enemies.x[i] = x;
        enemies.z[i] = z;
        enemies.yaw[i] = Math.atan2(-x, -z);
        enemies.hp01[i] = 1;
        enemies.states[i] = 0;
        enemies.phase[i] = 1;
        enemies.phaseT[i] = 5;
        enemies.hitT[i] = 9;
      };
      put(0, 4, -6, -6);
      put(1, 3, 5, 2);
      shrines.push({ id: 1, kind: 'font', x: -9, z: 5, ready01: 1 });
      shrines.push({ id: 2, kind: 'pyre', x: 9, z: -6, ready01: 1 });
      shrines.push({ id: 3, kind: 'storm', x: 2, z: 9, ready01: 0.4 });
      addGround('open-grave', 8, 7, 1.2, null);
      view.bossPhase = 1;
    } else if (m === 'shrines') {
      // The yard's gifts alone: a ready font, pyre and storm, one spent font refilling, a few of
      // the dead for the storm's arcs and the pyre's beam to find.
      placeCrowd(24, 4, 10);
      shrines.push({ id: 1, kind: 'font', x: -7, z: 5, ready01: 1 });
      shrines.push({ id: 2, kind: 'pyre', x: 7, z: -5, ready01: 1 });
      shrines.push({ id: 3, kind: 'storm', x: 3, z: 7, ready01: 1 });
      shrines.push({ id: 4, kind: 'font', x: -5, z: -7, ready01: 0.45 });
    } else if (m === 'ground') {
      enemies.count = 0;
      addGround('grave', -6, -6, 1, 'grave');
      addGround('candle', -1, -7, 3, 'candlelight');
      addGround('plot', 5, -5, 2.6, 'pinned');
      addGround('trench', -7, 2, 3, null, -3, 6);
      addGround('fire-wall', 0, 6, 0.6, null, 6, 2);
      addGround('open-grave', 7, 5, 1, null);
    } else {
      const n = m === 'all' ? state.crowd : state.skillCrowd;
      placeCrowd(n, 3.5, m === 'all' ? 15 : 11);
      if (m === 'censer') addGround('candle', -4, 4, 3, 'candlelight');
      if (m === 'all' || m === 'vigil-candles') {
        addGround('candle', 5, 1, 3.4, 'candlelight');
        addGround('candle', -3, 6, 3.0, 'candlelight');
        if (m === 'all') addGround('candle', -8, -5, 3.0, 'candlelight');
      }
      if (m === 'all' || m === 'gravediggers-arc') {
        for (let k = 0; k < 6; k++) {
          const a = k * 1.1 + 0.4;
          addGround('grave', Math.sin(a) * (4 + k), Math.cos(a) * (4 + k), 1, 'grave');
        }
      }
      if (m === 'all' || m === 'grasping-plot') addGround('plot', 4, -5, 2.6, 'pinned');
      if (m === 'all') {
        addGround('trench', -9, 2, 3, null, -6, 7);
        addGround('fire-wall', 8, 7, 0.6, null, 11, 3);
        addGround('open-grave', 10, -6, 1, null);
      }
      if (m === 'gravediggers-arc') addGround('open-grave', -6, -5, 1, null);
      // States on the crowd.
      if (m === 'all') {
        setStatesBy((i, x, z) => {
          let b = 0;
          if (i % 5 === 1) b |= STATE_BIT.pinned;
          if (i % 7 === 2) b |= STATE_BIT.grave;
          if (inCandle(x, z)) b |= STATE_BIT.candlelight;
          if (i === 0 || i === 41 || i === 97) b |= STATE_BIT.named;
          return b;
        });
      } else if (m === 'coffin-nails' || m === 'hearse-wheel' || m === 'grasping-plot') {
        setStatesBy((i) => (i % 3 === 0 ? STATE_BIT.pinned : 0));
      } else if (m === 'vigil-candles' || m === 'pallbearers') {
        setStatesBy(
          (i, x, z) =>
            (inCandle(x, z) ? STATE_BIT.candlelight : 0) | (i % 6 === 0 ? STATE_BIT.pinned : 0),
        );
      } else if (m === 'fence-line' || m === 'breaking-wheel') {
        setStatesBy((i) => (i % 4 === 0 ? STATE_BIT.pinned : 0));
      } else if (m === 'restless-hound') {
        setStatesBy((i) => (i === 0 ? STATE_BIT.named : i % 5 === 0 ? STATE_BIT.grave : 0));
      } else if (m === 'censer') {
        setStatesBy((_i, x, z) => (inCandle(x, z) ? STATE_BIT.candlelight : 0));
      } else if (
        m === 'last-words' ||
        m === 'murder-of-ravens' ||
        m === 'passing-bell' ||
        m === 'carrion-verdict'
      ) {
        setStatesBy((i) => (i === 0 ? STATE_BIT.named : i % 6 === 0 ? STATE_BIT.pinned : 0));
      }
      // Shards.
      const ns = m === 'all' ? 40 : 12;
      for (let k = 0; k < ns; k++) {
        const a = rnd() * TAU;
        const r = 2 + rnd() * 10;
        shards.x[k] = Math.sin(a) * r;
        shards.z[k] = Math.cos(a) * r;
        shards.homing[k] = k % 8 === 0 ? 1 : 0;
        // Every fifth one has gathered others into it.
        shards.xp[k] = k % 5 === 0 ? 4 + (k % 3) * 12 : 1;
      }
      shards.count = ns;
    }
  };

  // ----------------------------------------------------------------- actors ----
  const actor = (skill: SkillId, part: string): SkillActor | null => {
    if (actors.length >= MAX_ACTORS) return null;
    const a = actorPool[actors.length]!;
    a.skill = skill;
    a.part = part;
    a.x = 0;
    a.y = 0;
    a.z = 0;
    a.yaw = 0;
    a.t = 0;
    a.scale = 1;
    actors.push(a);
    return a;
  };

  const tel = (kind: Telegraph['kind'], x: number, z: number, yaw: number, t: number) => {
    const g = telPool[telegraphs.length]!;
    g.kind = kind;
    g.x = x;
    g.z = z;
    g.yaw = yaw;
    g.t = Math.min(1, t);
    g.r = 1;
    g.arc = 0;
    g.len = 0;
    g.grow = 0;
    telegraphs.push(g);
    return g;
  };

  /** Every warning in turn (8 s each way round), the shrines' gifts, and rage in the second half. */
  const danger = (T: number) => {
    telegraphs.length = 0;
    shrineFx.length = 0;
    const bx = enemies.x[0]!;
    const bz = enemies.z[0]!;
    const kx = enemies.x[1]!;
    const kz = enemies.z[1]!;
    const hx = view.hero.x;
    const hz = view.hero.z;
    view.bossPhase = T % 20 >= 10 ? 2 : 1;
    // The hide: it drains over three seconds of blows, turns them away for two, then refills.
    const hu = T % 6;
    view.bossHide01 = hu < 3 ? 1 - hu / 3 : hu < 5 ? 0 : (hu - 5) / 1;
    view.bossAbsorbT = hu >= 3 && hu < 5 ? (hu - 3) % 0.5 : 99;
    // The knight's cleave, every 2.4 s (numbers from rules/elites.ts).
    const cu = (T % 2.4) / 1.2;
    if (cu < 1) {
      const c = tel('cleave', kx, kz, Math.atan2(hx - kx, hz - kz), cu);
      c.r = 3.8;
      c.arc = Math.PI / 3;
    }
    // The boss: slam, charge, toll, one after another.
    const u = T % 10;
    if (u < 1.5) tel('slam', hx + 2.5, hz - 3, 0, u / 1.5).r = 3;
    else if (u >= 2 && u < 3.6) {
      const c = tel('charge', bx, bz, Math.atan2(hx - bx, hz - bz), (u - 2) / 1.1);
      c.len = 14;
      c.r = 1.6;
    } else if (u >= 4.5 && u < 7) {
      const c = tel('toll', bx, bz, 0, (u - 4.5) / 1.0);
      c.r = 9;
      c.grow = Math.max(0, Math.min(9, (u - 5.5) * 6));
    }
    const ru = (T % 6) / 1.6;
    if (ru < 1) tel('rise', -1, 8, 0, ru).r = 1.35;
    // A Brute's thrown headstone (1 s in the air, 1.4 s lying) and the grasping earth (1 s of
    // warning, 0.9 s of hands), from rules/hazards.ts.
    const stoneU = T % 5;
    if (stoneU < 2.4) {
      const st = tel('stone', hx - 1.5, hz + 2, 0.6, Math.min(1, stoneU));
      st.r = 1.4;
      st.len = 7;
      st.grow = Math.max(0, stoneU - 1);
    }
    const earthU = (T % 4) - 1;
    if (earthU >= 0 && earthU < 1.9) {
      const ea = tel('earth', hx + 1.6, hz + 0.8, 0, Math.min(1, earthU));
      ea.r = 1.3;
      ea.grow = Math.max(0, earthU - 1);
    }
    // The pyre burns the knight for 4 s in every 8; the storm rides the hero for 6 in every 9.
    const pu = T % 8;
    view.pyreT = pu < 4 ? 4 - pu : 0;
    if (pu < 4) {
      const f = sfxPool[shrineFx.length]!;
      f.kind = 'beam';
      f.x = 9;
      f.z = -6;
      f.x2 = kx;
      f.z2 = kz;
      f.t = pu / 4;
      shrineFx.push(f);
    }
    const su = T % 9;
    view.stormT = su < 6 ? 6 - su : 0;
    if (su < 6 && su % 0.35 < 0.25) {
      const f = sfxPool[shrineFx.length]!;
      const j = Math.floor(su / 0.35) % 2;
      f.kind = 'arc';
      f.x = hx;
      f.z = hz;
      f.x2 = j ? kx : bx;
      f.z2 = j ? kz : bz;
      f.t = (su % 0.35) / 0.25;
      shrineFx.push(f);
    }
    for (const s of shrines) if (s.kind === 'storm') s.ready01 = su < 6 ? su / 6 : 1;
    view.tier = T >= 14 ? 1 : 0;
  };

  const skillOn = (s: SkillId) => state.mode === 'all' || state.mode === s;

  const animate = () => {
    actors.length = 0;
    const T = state.time;
    const hx = view.hero.x;
    const hz = view.hero.z;
    if (skillOn('gravediggers-arc')) {
      const u = (T % 1.4) / 0.55;
      if (u < 1) {
        // Every other swing is the wide rank-3 one.
        const n = Math.floor(T / 1.4);
        const a = actor('gravediggers-arc', n % 2 ? 'swing-half' : 'swing')!;
        a.x = hx;
        a.y = 1;
        a.z = hz;
        a.yaw = n * 2.1 + 0.6;
        a.t = u;
        a.scale = 1;
      }
    }
    if (skillOn('coffin-nails')) {
      const u = (T % 1.1) / 0.7;
      if (u < 1) {
        const base = Math.floor(T / 1.1) * 1.3 + 2;
        for (let k = 0; k < 5; k++) {
          const a = actor('coffin-nails', 'nail');
          if (!a) break;
          a.yaw = base + (k - 2) * 0.16;
          const d = 1 + u * 11;
          a.x = hx + Math.sin(a.yaw) * d;
          a.z = hz + Math.cos(a.yaw) * d;
          a.y = 1;
          a.t = u;
        }
      }
    }
    if (skillOn('hearse-wheel')) {
      const u = (T % 3) / 3;
      const dir = 0.9 + Math.floor(T / 3) * 1.7;
      const d = Math.sin(u * Math.PI) * 9;
      const a = actor('hearse-wheel', 'wheel')!;
      a.x = hx + Math.sin(dir) * d;
      a.z = hz + Math.cos(dir) * d;
      a.yaw = u < 0.5 ? dir : dir + Math.PI;
      a.t = u;
      // y is the wheel's radius; every third roll is the big rank-5 wheel.
      a.scale = Math.floor(T / 3) % 3 === 2 ? 1.5 : 1;
      a.y = 0.9 * a.scale;
    }
    if (skillOn('passing-bell') && state.mode !== 'all') {
      const b = actor('passing-bell', 'bell')!;
      b.x = hx;
      b.z = hz;
      b.y = 3;
      b.t = (T % 2.2) / 2.2;
    }
    if (skillOn('passing-bell')) {
      const u = (T % 2.2) / 1.2;
      if (u < 1) {
        // rules-core: t = radius / max, scale = the current radius.
        const r = actor('passing-bell', 'ring')!;
        r.x = hx;
        r.z = hz;
        r.t = u;
        r.scale = 8 * u;
      }
    }
    if (skillOn('last-words')) {
      const u = (T % 3) / 1.2;
      if (u < 1 && enemies.count > 0) {
        const c = actor('last-words', 'epitaph')!;
        c.x = enemies.x[0]!;
        c.y = 3.6;
        c.z = enemies.z[0]!;
        c.t = u;
        c.scale = 1;
      }
    }
    const procession = (skill: SkillId) => {
      const ang = T * 0.8;
      const cx = hx + Math.sin(ang) * 3.2;
      const cz = hz + Math.cos(ang) * 3.2;
      const yaw = ang + Math.PI / 2;
      const u = (T % 2.5) / 2.5;
      const lift = u < 0.8 ? 1.3 : Math.max(0, 1.3 - ((u - 0.8) / 0.08) * 1.3);
      const c = actor(skill, 'coffin')!;
      c.x = cx;
      c.z = cz;
      c.y = 1.1 + lift;
      c.yaw = yaw;
      c.t = lift / 1.3;
      c.scale = skill === 'funeral-march' ? 1.15 : 1;
      for (let k = 0; k < 4; k++) {
        const b = actor(skill, 'bearer');
        if (!b) break;
        const side = k < 2 ? -1 : 1;
        const fwd = k % 2 === 0 ? -0.7 : 0.7;
        b.x = cx + Math.cos(yaw) * side * 0.75 + Math.sin(yaw) * fwd;
        b.z = cz - Math.sin(yaw) * side * 0.75 + Math.cos(yaw) * fwd;
        b.y = 0;
        b.t = lift;
      }
      if (u > 0.86) {
        const s = actor(skill, 'slam')!;
        s.x = cx;
        s.z = cz;
        s.t = (u - 0.86) / 0.14;
        s.scale = 3;
        if (skill === 'funeral-march') {
          const r = actor(skill, 'ring')!;
          r.x = cx;
          r.z = cz;
          r.t = (u - 0.86) / 0.14;
          r.scale = 6 * r.t;
        }
      }
    };
    if (skillOn('pallbearers')) procession('pallbearers');
    if (state.mode === 'funeral-march') procession('funeral-march');
    if (skillOn('murder-of-ravens')) {
      for (let k = 0; k < 6; k++) {
        const r = actor('murder-of-ravens', 'raven');
        if (!r) break;
        const a = T * 1.4 + (k / 6) * TAU;
        const dive = state.mode !== 'all' && k === 0 && T % 4 > 2.6;
        if (dive && enemies.count > 0) {
          const u = ((T % 4) - 2.6) / 1.4;
          r.x = enemies.x[0]! + Math.sin(a) * (1 - u) * 3;
          r.z = enemies.z[0]! + Math.cos(a) * (1 - u) * 3;
          r.y = 4.5 - u * 3.2;
          r.t = 0.5;
        } else {
          r.x = hx + Math.sin(a) * 4.5;
          r.z = hz + Math.cos(a) * 4.5;
          r.y = 4.2 + Math.sin(T * 2 + k) * 0.3;
          r.t = 0;
        }
        r.yaw = a + Math.PI / 2;
      }
    }
    if (state.mode === 'ossuary-choir') {
      for (let k = 0; k < 3; k++) {
        const c = actor('ossuary-choir', 'chorister')!;
        const a = (k / 3) * TAU + T * 0.3;
        c.x = hx + Math.sin(a) * 2.5;
        c.z = hz + Math.cos(a) * 2.5;
        c.yaw = a + Math.PI;
        c.t = (T % 2) / 2;
      }
      const u = (T % 2) / 0.9;
      if (u < 1) {
        const r = actor('ossuary-choir', 'ring')!;
        r.x = hx + Math.sin(T * 0.3) * 2.5;
        r.z = hz + Math.cos(T * 0.3) * 2.5;
        r.t = u;
        r.scale = 5 * u;
      }
    }
    const m = state.mode;
    if (m === 'fence-line') {
      // A row stands for 4 s in every 5, across the hero's front; driven deep every other time.
      const u = (T % 5) / 4;
      if (u < 1) {
        const f = actor('fence-line', 'row')!;
        const yaw = 0.8 + Math.floor(T / 5) * 1.3;
        f.x = hx + Math.sin(yaw + Math.PI / 2) * 3;
        f.z = hz + Math.cos(yaw + Math.PI / 2) * 3;
        f.yaw = yaw;
        f.y = Math.floor(T / 5) % 2 ? 7.4 : 7;
        f.t = u;
        f.scale = 3;
      }
    }
    if (m === 'censer') {
      const u = (T % 2.4) / 2.4;
      const ang = u * TAU;
      const c = actor('censer', 'censer')!;
      c.scale = 2.6;
      c.x = hx + Math.sin(ang) * c.scale;
      c.z = hz + Math.cos(ang) * c.scale;
      c.y = 1.1;
      c.yaw = ang + Math.PI / 2;
      c.t = u;
      for (let k = 0; k < 4; k++) {
        const s = actor('censer', k === 3 ? 'smoke-lit' : 'smoke');
        if (!s) break;
        const a2 = k * 1.6 + 0.3;
        s.x = k === 3 ? -4 : hx + Math.sin(a2) * 3.4;
        s.z = k === 3 ? 4 : hz + Math.cos(a2) * 3.4;
        s.t = ((T * 0.25 + k * 0.23) % 1) * 0.9 + 0.05;
        s.scale = 1.2;
      }
    }
    if (m === 'restless-hound') {
      // At heel, then running one of the dead down, dragging, clawing out of a grave.
      const u = T % 8;
      const h = actor('restless-hound', 'hound')!;
      if (u < 2) {
        h.x = hx - 1;
        h.z = hz - 0.6;
        h.yaw = 0.5;
        h.t = 0;
        h.scale = 1;
      } else if (u < 5) {
        const k = (u - 2) / 3;
        const ex = enemies.count > 0 ? enemies.x[0]! : 6;
        const ez = enemies.count > 0 ? enemies.z[0]! : 6;
        h.x = hx + (ex - hx) * k;
        h.z = hz + (ez - hz) * k;
        h.yaw = Math.atan2(ex - hx, ez - hz);
        h.t = 0.4;
        h.scale = 1;
      } else if (u < 6.5) {
        h.x = -4;
        h.z = 4;
        h.yaw = 2;
        h.t = 0.8;
        h.scale = (u - 5) / 1.5;
      } else {
        h.x = -4;
        h.z = 4;
        h.yaw = 2;
        h.t = 0.2;
        h.scale = 1;
      }
    }
    if (m === 'carrion-verdict') {
      for (let k = 0; k < 7; k++) {
        const r = actor('carrion-verdict', 'raven');
        if (!r) break;
        const a = T * 1.6 + (k / 7) * TAU;
        r.x = hx + Math.sin(a) * 4;
        r.z = hz + Math.cos(a) * 4;
        r.y = 4 + Math.sin(T * 2 + k) * 0.3;
        r.t = 0;
        r.yaw = a + Math.PI / 2;
      }
      const u = (T % 3) / 1.2;
      if (u < 1 && enemies.count > 0) {
        const c = actor('carrion-verdict', 'epitaph')!;
        c.x = enemies.x[0]!;
        c.y = 2.2;
        c.z = enemies.z[0]!;
        c.t = u;
      }
    }
    if (m === 'breaking-wheel') {
      const u = (T % 3) / 3;
      const dir = 0.4 + Math.floor(T / 3) * 1.9;
      const d = Math.sin(u * Math.PI) * 8;
      const w = actor('breaking-wheel', 'wheel')!;
      w.x = hx + Math.sin(dir) * d;
      w.z = hz + Math.cos(dir) * d;
      w.yaw = u < 0.5 ? dir : dir + Math.PI;
      w.t = u;
      w.scale = 1.25;
      w.y = 0.9 * 1.25;
      const nu = (T % 1) / 0.5;
      if (nu < 1) {
        for (let k = 0; k < 2; k++) {
          const n = actor('breaking-wheel', 'nail');
          if (!n) break;
          n.yaw = w.yaw + (k ? 1 : -1) * Math.PI * 0.5;
          const dd = nu * 6;
          n.x = w.x + Math.sin(n.yaw) * dd;
          n.z = w.z + Math.cos(n.yaw) * dd;
          n.y = 1;
          n.t = nu;
        }
      }
    }
    if (m === 'unmarked-grave') {
      const p = actor('unmarked-grave', 'pit')!;
      p.x = hx + 4;
      p.z = hz - 3;
      p.y = 0.02;
      p.t = (T % 6) / 6;
      p.scale = 3;
    }
    if (m === 'deathwatch') {
      const s = actor('deathwatch', 'swarm')!;
      const ex = enemies.count > 0 ? enemies.x[0]! : 4;
      const ez = enemies.count > 0 ? enemies.z[0]! : 4;
      s.x = ex;
      s.z = ez;
      s.y = 0.3;
      s.yaw = T;
      s.t = (T % 1.2) / 1.2;
      s.scale = (T % 9) / 9;
    }
    if (m === 'shrines') {
      shrineFx.length = 0;
      const ex = enemies.count > 0 ? enemies.x[0]! : 4;
      const ez = enemies.count > 0 ? enemies.z[0]! : 4;
      const pu = T % 8;
      view.pyreT = pu < 4 ? 4 - pu : 0;
      if (pu < 4) {
        const f = sfxPool[shrineFx.length]!;
        f.kind = 'beam';
        f.x = 7;
        f.z = -5;
        f.x2 = ex;
        f.z2 = ez;
        f.t = pu / 4;
        shrineFx.push(f);
      }
      const su = T % 9;
      view.stormT = su < 6 ? 6 - su : 0;
      if (su < 6 && su % 0.35 < 0.25 && enemies.count > 2) {
        const f = sfxPool[shrineFx.length]!;
        const j = 1 + (Math.floor(su / 0.35) % 2);
        f.kind = 'arc';
        f.x = hx;
        f.z = hz;
        f.x2 = enemies.x[j]!;
        f.z2 = enemies.z[j]!;
        f.t = (su % 0.35) / 0.25;
        shrineFx.push(f);
      }
      for (const s of shrines) if (s.id === 4) s.ready01 = 0.2 + 0.7 * ((T % 10) / 10);
    }
    if (state.mode === 'ground' || state.mode === 'danger') {
      // The open grave seals and reopens: ttl is the fraction still open.
      for (const g of ground) {
        if (g.kind === 'open-grave') g.ttl = Math.min(1, Math.max(0, 1.4 - ((T % 5) / 5) * 1.6));
      }
    }
    if (state.mode === 'danger') danger(T);
    if (state.mode === 'events' || state.mode === 'all') {
      // An unknown part, to show the default.
      if (state.mode === 'events') {
        const u = actor('coffin-nails', 'mystery')!;
        u.x = hx - 3;
        u.z = hz + 3;
        u.y = 1.2;
      }
    }
  };

  // ----------------------------------------------------------------- events ----
  const push = (e: RunEvent) => {
    if (events.length < MAX_EVENTS) events.push(e);
  };
  // Events are fresh objects (a dev tool and tests; the real run pools its own).
  void evPool;

  const chain = (first: boolean) => {
    const c = CHAINS[state.chainStep++ % CHAINS.length]!;
    const i = enemies.count > 0 ? Math.floor(rnd() * enemies.count) : -1;
    const x = i >= 0 ? enemies.x[i]! : 4;
    const z = i >= 0 ? enemies.z[i]! : 4;
    push({
      type: 'chain',
      chainId: `${c[0]}>${c[1]}`,
      name: c[2],
      from: c[0],
      to: c[1],
      x,
      z,
      // The rules give the other end; here it is the hero.
      sx: view.hero.x,
      sz: view.hero.z,
      first,
    });
  };

  const emitEvents = (dt: number) => {
    const T = state.time;
    if (enemies.count > 0 && state.mode !== 'states') {
      state.nextHit -= dt;
      while (state.nextHit <= 0) {
        state.nextHit += state.mode === 'all' ? 0.06 : 0.2;
        const i = Math.floor(rnd() * enemies.count);
        const crit = rnd() < 0.15;
        push({
          type: 'hit',
          enemyId: enemies.id[i]!,
          x: enemies.x[i]!,
          z: enemies.z[i]!,
          amount: crit ? 40 : 12,
          crit,
          skill: null,
        });
        if (rnd() < 0.2) {
          push({
            type: 'kill',
            enemyId: enemies.id[i]!,
            kind: ENEMY_KINDS[enemies.kind[i]!]!,
            x: enemies.x[i]!,
            z: enemies.z[i]!,
          });
        }
      }
    }
    if (state.mode === 'all' || state.mode === 'events') {
      state.nextChain -= dt;
      if (state.nextChain <= 0) {
        state.nextChain = state.mode === 'all' ? 0.9 : 1.6;
        chain(state.chainStep % 4 === 0);
        // Something bites the Warden as well, from a side that turns.
        push({
          type: 'hurt',
          amount: 6,
          by: 'shambler',
          attack: state.chainStep % 3 === 0 ? 'slam' : 'touch',
          x: view.hero.x + Math.sin(T * 1.7) * 3,
          z: view.hero.z + Math.cos(T * 1.7) * 3,
        });
      }
    }
    if (state.mode === 'shrines') {
      state.nextEvent -= dt;
      if (state.nextEvent <= 0) {
        state.nextEvent = 1.5;
        const k = state.eventStep++ % 3;
        const s = shrines[k]!;
        push({ type: 'shrine', kind: s.kind, x: s.x, z: s.z });
      }
    }
    if (state.mode === 'events') {
      state.nextEvent -= dt;
      if (state.nextEvent <= 0) {
        state.nextEvent = 1.1;
        const k = state.eventStep++ % 12;
        const ex = Math.sin(T) * 6;
        const ez = Math.cos(T) * 6;
        if (k === 0) push({ type: 'level', level: 2 + state.eventStep });
        else if (k === 1) push({ type: 'shrine', kind: 'font', x: -6, z: 4 });
        else if (k === 2) push({ type: 'shrine', kind: 'pyre', x: 6, z: 4 });
        else if (k === 3) push({ type: 'shrine', kind: 'storm', x: 0, z: -6 });
        else if (k === 4)
          push({ type: 'elite-rise', enemyId: 1, kind: 'grave-knight', x: ex, z: ez });
        else if (k === 5) push({ type: 'state', state: 'named', enemyId: 1, x: ex, z: ez });
        else if (k === 6) push({ type: 'grave-sealed', x: ex, z: ez });
        else if (k === 7) push({ type: 'union', skill: 'funeral-march' });
        else if (k === 8) push({ type: 'boss', phase: 'rise' });
        else if (k === 9) push({ type: 'boss', phase: 'rage' });
        else if (k === 10) push({ type: 'boss', phase: 'dead' });
        else push({ type: 'shard', xp: 1 });
      }
    }
  };

  const moveCrowd = (dt: number) => {
    if (state.mode === 'states' || state.mode === 'danger') return;
    for (let i = 0; i < enemies.count; i++) {
      if (enemies.states[i]! & STATE_BIT.pinned) continue;
      const x = enemies.x[i]!;
      const z = enemies.z[i]!;
      const r = Math.hypot(x, z) || 1;
      // Circle slowly so the marks move through the light.
      const s = 0.35 * dt;
      enemies.x[i] = x + (-z / r) * s;
      enemies.z[i] = z + (x / r) * s;
      enemies.yaw[i] = Math.atan2(-z, x);
    }
  };

  const reset = () => {
    state.time = 0;
    state.nextHit = 0;
    state.nextChain = 0.4;
    state.nextEvent = 0;
    state.eventStep = 0;
    state.chainStep = 0;
    events.length = 0;
    build();
    animate();
  };
  reset();

  return {
    view,
    get mode() {
      return state.mode;
    },
    get time() {
      return state.time;
    },
    setMode(m, n, sn) {
      state.mode = m;
      if (n !== undefined) state.crowd = n;
      if (sn !== undefined) state.skillCrowd = sn;
      reset();
    },
    step(dt) {
      state.time += dt;
      moveCrowd(dt);
      animate();
      emitEvents(dt);
      for (let i = 0; i < shards.count; i++) {
        if (!shards.homing[i]) continue;
        const dx = view.hero.x - shards.x[i]!;
        const dz = view.hero.z - shards.z[i]!;
        const l = Math.hypot(dx, dz);
        if (l < 0.5) {
          const a = rnd() * TAU;
          shards.x[i] = Math.sin(a) * 10;
          shards.z[i] = Math.cos(a) * 10;
          push({ type: 'shard', xp: 1 });
        } else {
          shards.x[i] = shards.x[i]! + (dx / l) * 9 * dt;
          shards.z[i] = shards.z[i]! + (dz / l) * 9 * dt;
        }
      }
    },
    drainEvents(out) {
      out.length = 0;
      for (let i = 0; i < events.length; i++) out.push(events[i]!);
      events.length = 0;
      return out.length;
    },
    chainNow(first) {
      chain(first);
    },
  };
}

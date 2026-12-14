/**
 * C6: `createRun`, the whole night as a pure fixed-step sim. Owned by the rules-core lane.
 *
 * One step: the director raises the dead, the hero moves, elites wind up and strike, the dead
 * move, the ground burns and holds, every skill casts itself, shrines help, shards fly home,
 * the finished dead are cleared away, and levels are counted. Choices (rite, level-up,
 * reliquary, dawn) pause the night until `choose` answers them.
 */
import {
  applyCard,
  applyGear,
  applyUnion,
  availableUnion,
  computeModifiers,
  createBuild,
  dealCards,
  dealRites,
  rollReliquary,
} from './build';
import { Director, NIGHT } from './director';
import { F_BOSS, F_ELITE, KIND_STATS, PHASE_DYING } from './enemies';
import type { RunExtra } from './extra';
import { stepGround } from './ground';
import { compactDead, moveEnemies, moveHero, updateGuard } from './motion';
import { createRandom } from './rng';
import { Shrines } from './shrines';
import { createSkill, type SkillRuntime } from './skills';
import { placeCandle } from './skills/candles';
import type {
  BuildState,
  Card,
  Choice,
  Modifiers,
  OwnedSkill,
  Pending,
  Run,
  RunEvent,
  RunHud,
  RunInput,
  RunOptions,
  RunResult,
  RunView,
  SkillId,
  SlotView,
} from './types';
import { HERO, readFlags, World } from './world';
import { ARENA_RADIUS } from './yard';

/** XP to go from `level` to `level + 1`. Tuned so a bot night reaches about 24 by dawn. */
export function xpToNext(level: number): number {
  const l = level - 1;
  return Math.round(XP.base + XP.linear * l + XP.square * l * l);
}

/** Mourning Plate's candle when you own no Vigil Candles, and how often it can light. */
const PLATE_CANDLE: OwnedSkill = { id: 'vigil-candles', rank: 1, oath: null, endless: 0 };
const PLATE_EVERY = 2;

export const XP = {
  base: 5,
  linear: 3,
  square: 0.38,
  /** Shards fly home at this acceleration once inside pickup range, and are taken this close. */
  homeAccel: 40,
  collect: 0.6,
} as const;

/** The modifiers a build gives, with the Rite of Salt applied (rules-core owns that one rite). */
function effectiveMods(build: BuildState): Modifiers {
  const m = computeModifiers(build);
  if (!build.rites.includes('salt')) return m;
  return { ...m, groundRadius: m.groundRadius * 2, groundDuration: m.groundDuration * 0.5 };
}

export function createRun(opts: RunOptions): Run {
  const rng = createRandom(opts.seed);
  const practice = opts.practice !== undefined;
  const build: BuildState = createBuild(opts.classId, rng.fork('build'));
  if (opts.practice) Object.assign(build, opts.practice);
  const cardRng = rng.fork('cards');
  const lootRng = rng.fork('loot');
  const w = new World(build, effectiveMods(build), rng.fork('world'));
  const director = new Director(w, rng.fork('director'), practice);
  const shrines = new Shrines(w);

  const extra: RunExtra = {
    telegraphs: w.telegraphs,
    shrineFx: w.shrineFx,
    bossPhase: 0,
    stormT: 0,
    pyreT: 0,
    tier: 0,
  };
  const view = {
    hero: w.heroView,
    enemies: w.en.view,
    ground: w.ground.live,
    actors: w.actors.live,
    shards: w.shards.view,
    shrines: w.shrines,
    arenaRadius: ARENA_RADIUS,
    ...extra,
  } as RunView & RunExtra;

  // ---------------------------------------------------------------- skills ----
  const runtimes = new Map<SkillId, SkillRuntime>();
  const order: { s: OwnedSkill; rt: SkillRuntime }[] = [];
  const syncSkills = () => {
    const owned = new Set<SkillId>();
    for (const s of build.skills) owned.add(s.id);
    for (const [id, rt] of runtimes) {
      if (!owned.has(id)) {
        rt.dispose?.(w);
        runtimes.delete(id);
      }
    }
    order.length = 0;
    let choir: { s: OwnedSkill; rt: SkillRuntime } | null = null;
    for (const s of build.skills) {
      let rt = runtimes.get(s.id);
      if (!rt) {
        rt = createSkill(s.id);
        runtimes.set(s.id, rt);
        if (s.id === 'ossuary-choir') w.emit({ type: 'vow', skill: s.id });
      }
      // The choir sings last, so it hears every cast this step.
      if (s.id === 'ossuary-choir') choir = { s, rt };
      else order.push({ s, rt });
    }
    if (choir) order.push(choir);
  };
  w.echoCast = (skill, x, z, yaw) => {
    const rt = runtimes.get(skill);
    const s = build.skills.find((o) => o.id === skill);
    if (rt?.echo && s) rt.echo(w, s, x, z, yaw);
  };
  const rebuild = () => {
    const before = w.hero.hpMax;
    w.mods = effectiveMods(build);
    w.flags = readFlags(w.mods, build);
    const hpMax = HERO.life * w.mods.maxLife;
    if (hpMax !== before) {
      w.hero.hp = Math.max(1, w.hero.hp + (hpMax - before));
      w.hero.hpMax = hpMax;
    }
    syncSkills();
  };
  syncSkills();

  // -------------------------------------------------------------- choices ----
  let level = 1;
  let xpInto = 0;
  let levelsOwed = 0;
  let pending: Pending | null = null;
  let ended = false;
  let nextExit = 0;
  let exitIdx = 0;
  let dawnOwed = false;
  let plateT = 0;
  let won = false;
  if (!practice) pending = { kind: 'rite', rites: dealRites(rng.fork('rites')) };

  const result = (didWin: boolean): RunResult => ({
    won: didWin,
    time: w.time,
    level,
    kills: w.kills,
    build,
    chainsSeen: w.chainsSeen.slice(),
  });

  const end = (didWin: boolean) => {
    ended = true;
    pending = { kind: 'ended', result: result(didWin) };
  };

  const deal = (): Card[] => {
    const cards = dealCards(build, level, cardRng);
    return cards.filter((c) => !build.banished.includes(c.id));
  };

  /** Opens the next owed choice, if any. Dawn first, then levels, then reliquaries. */
  const openNext = () => {
    if (ended || pending) return;
    if (dawnOwed) {
      dawnOwed = false;
      const exits = NIGHT.exits;
      pending = { kind: 'dawn', nextExitAt: exitIdx < exits.length ? exits[exitIdx]! : null };
      return;
    }
    while (levelsOwed > 0) {
      levelsOwed--;
      const cards = deal();
      if (cards.length > 0) {
        pending = { kind: 'level-up', cards };
        return;
      }
    }
    while (w.reliquariesOwed > 0) {
      w.reliquariesOwed--;
      const items = rollReliquary(build, lootRng);
      const union = availableUnion(build);
      if (items.length > 0 || union) {
        pending = { kind: 'reliquary', items, union };
        return;
      }
    }
  };

  // ------------------------------------------------------------------ hud ----
  const slots: SlotView[] = [];
  const hud: RunHud = {
    time: 0,
    dawnAt: NIGHT.dawn,
    level: 1,
    xp01: 0,
    kills: 0,
    hp01: 1,
    guard01: 0,
    slots,
    keepsakes: build.keepsakes,
    gear: build.gear,
    rites: build.rites,
    rerolls: build.rerolls,
    banishes: build.banishes,
    boss: null,
  };
  const plate = { name: '', hp01: 1, enemyId: 0 };

  const syncView = () => {
    const h = w.hero;
    const hv = w.heroView;
    hv.x = h.x;
    hv.z = h.z;
    hv.yaw = h.yaw;
    hv.moving = h.moving;
    hv.hp = h.hp;
    hv.hpMax = h.hpMax;
    hv.guard01 = h.guard;
    hv.hurtT = h.hurtT;
    view.bossPhase = w.bossPhase;
    view.stormT = w.stormT;
    view.pyreT = w.pyreT;
    view.tier = w.tier;
  };

  // ----------------------------------------------------------------- step ----
  const stepShards = (dt: number) => {
    const sh = w.shards;
    const v = sh.view;
    const h = w.hero;
    const reach = w.mods.pickupRadius;
    for (let i = v.count - 1; i >= 0; i--) {
      const dx = h.x - v.x[i]!;
      const dz = h.z - v.z[i]!;
      const d = Math.hypot(dx, dz);
      sh.age[i]! += dt;
      if (d <= XP.collect) {
        const xp = sh.xp[i]!;
        sh.remove(i);
        gainXp(xp);
        continue;
      }
      if (!v.homing[i] && d <= reach) v.homing[i] = 1;
      if (v.homing[i]) {
        sh.vel[i]! += XP.homeAccel * dt;
        const st = Math.min(d, sh.vel[i]! * dt);
        v.x[i]! += (dx / d) * st;
        v.z[i]! += (dz / d) * st;
      }
    }
  };

  const gainXp = (xp: number) => {
    w.xp += xp;
    w.emit({ type: 'shard', xp });
    if (practice) return;
    xpInto += xp;
    let need = xpToNext(level);
    while (xpInto >= need) {
      xpInto -= need;
      level++;
      levelsOwed++;
      w.emit({ type: 'level', level });
      need = xpToNext(level);
    }
  };

  const stepOnce = (input: RunInput, dt: number) => {
    w.time += dt;
    w.dt = dt;
    w.namedDeathCount = 0;
    w.candleCasts.length = 0;
    director.step(dt);
    w.grid.rebuild(w.en);
    moveHero(w, input, dt);
    director.elites.step(dt);
    moveEnemies(w, dt);
    w.grid.rebuild(w.en);
    updateGuard(w);
    stepGround(w, dt);
    w.actors.begin();
    for (const o of order) o.rt.step(w, o.s, dt);
    w.actors.end();
    // Mourning Plate: taking a hit lights a Vigil Candle at your feet (at most every 2 s).
    plateT -= dt;
    if (w.plateHit) {
      w.plateHit = false;
      if (plateT <= 0) {
        plateT = PLATE_EVERY;
        const own = w.build.skills.find((k) => k.id === 'vigil-candles');
        placeCandle(w, own ?? PLATE_CANDLE, w.hero.x, w.hero.z);
      }
    }
    shrines.step(dt);
    stepShards(dt);
    compactDead(w);

    if (w.hero.hp > 0) w.heal(HERO.regen * dt);
    if (practice && w.hero.hp < w.hero.hpMax * 0.25) w.hero.hp = w.hero.hpMax;
    if (w.hero.hp <= 0) {
      w.emit({ type: 'death' });
      end(false);
      return;
    }
    if (!practice) {
      if (w.bossBeaten && !won) {
        won = true;
        w.emit({ type: 'dawn' });
        dawnOwed = true;
      } else if (nextExit > 0 && w.time >= nextExit) {
        nextExit = 0;
        dawnOwed = true;
      }
    }
    openNext();
  };

  // ----------------------------------------------------------------- run ----
  const run: Run = {
    view,
    build,
    get pending() {
      return pending;
    },
    hud() {
      const h = w.hero;
      hud.time = w.time;
      hud.level = level;
      hud.xp01 = Math.min(1, xpInto / xpToNext(level));
      hud.kills = w.kills;
      hud.hp01 = h.hpMax > 0 ? h.hp / h.hpMax : 0;
      hud.guard01 = h.guard;
      hud.keepsakes = build.keepsakes;
      hud.gear = build.gear;
      hud.rites = build.rites;
      hud.rerolls = build.rerolls;
      hud.banishes = build.banishes;
      slots.length = build.skills.length;
      for (let k = 0; k < build.skills.length; k++) {
        const s = build.skills[k]!;
        let slot = slots[k];
        if (!slot) {
          slot = { id: s.id, rank: 1, oath: null, cooldown01: 0 };
          slots[k] = slot;
        }
        slot.id = s.id;
        slot.rank = s.rank;
        slot.oath = s.oath;
        slot.cooldown01 = runtimes.get(s.id)?.cooldown01 ?? 0;
      }
      hud.boss = bossPlate();
      return hud;
    },
    step(input: RunInput, dt: number) {
      if (pending) return;
      // Guard the sim against a bad frame time.
      const d = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
      if (d <= 0) return;
      stepOnce(input, d);
      syncView();
    },
    drainEvents(out: RunEvent[]) {
      out.length = 0;
      const ev = w.events;
      for (let k = 0; k < ev.length; k++) out.push(ev[k]!);
      ev.length = 0;
      return out.length;
    },
    choose(choice: Choice) {
      const p = pending;
      if (!p || p.kind === 'ended') return;
      switch (p.kind) {
        case 'rite': {
          if (choice.kind !== 'rite' || !p.rites.includes(choice.rite)) return;
          build.rites.push(choice.rite);
          pending = null;
          rebuild();
          break;
        }
        case 'level-up': {
          if (choice.kind === 'card') {
            const card = p.cards.find((c) => c.id === choice.cardId);
            if (!card) return;
            applyCard(build, card);
            pending = null;
            rebuild();
          } else if (choice.kind === 'reroll') {
            if (build.rerolls <= 0) return;
            build.rerolls--;
            pending = { kind: 'level-up', cards: deal() };
            if (pending.cards.length === 0) pending = null;
          } else if (choice.kind === 'banish') {
            if (build.banishes <= 0 || !p.cards.some((c) => c.id === choice.cardId)) return;
            build.banishes--;
            build.banished.push(choice.cardId);
            pending = { kind: 'level-up', cards: deal() };
            if (pending.cards.length === 0) pending = null;
          } else return;
          break;
        }
        case 'reliquary': {
          if (choice.kind === 'gear' && p.items.includes(choice.gearId)) {
            applyGear(build, choice.gearId);
          } else if (choice.kind === 'salvage') {
            build.rerolls++;
          } else if (choice.kind === 'union' && p.union) {
            applyUnion(build, p.union);
            w.emit({ type: 'union', skill: p.union });
          } else return;
          pending = null;
          rebuild();
          break;
        }
        case 'dawn': {
          if (choice.kind === 'leave' || p.nextExitAt === null) {
            end(true);
            return;
          }
          if (choice.kind !== 'stay') return;
          nextExit = p.nextExitAt;
          exitIdx++;
          w.tier++;
          pending = null;
          break;
        }
      }
      openNext();
    },
  };

  const bossPlate = (): RunHud['boss'] => {
    const en = w.en;
    const v = en.view;
    const h = w.hero;
    let best = -1;
    let bd = 20 * 20;
    for (let i = 0; i < v.count; i++) {
      if (!(en.flags[i]! & F_ELITE) || v.phase[i] === PHASE_DYING) continue;
      if (en.flags[i]! & F_BOSS) {
        best = i;
        break;
      }
      const d = (v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return null;
    plate.name = KIND_STATS[v.kind[best]!]!.name;
    plate.hp01 = v.hp01[best]!;
    plate.enemyId = v.id[best]!;
    return plate;
  };

  syncView();
  return run;
}

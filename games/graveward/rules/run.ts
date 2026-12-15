/**
 * C6: `createRun`, the whole night as a pure fixed-step sim. Owned by the rules-core lane.
 *
 * One step: the director raises the dead, the hero moves, elites wind up and strike, the dead
 * move, the ground burns and holds, every skill casts itself, shrines help, shards fly home,
 * the finished dead are cleared away, and levels are counted. Choices (rite, level-up,
 * reliquary, dawn) pause the night until `choose` answers them.
 */

import { attackWords } from '../content/codex';
import { NIGHT_RULES } from '../content/daily';
import { GEAR } from '../content/gear';
import { MIDNIGHT_RITE, RITES } from '../content/rites';
import { CHAIN_IDS, isVowSkill } from '../content/skills';
import {
  applyCard,
  applyGear,
  applyRite,
  applyUnion,
  availableUnion,
  banishCard,
  canReroll,
  computeModifiersInto,
  createBuild,
  DEATHWATCH_SECONDS,
  dealCards,
  dealRites,
  earnVow,
  emptyModifiers,
  heldVow,
  rerollCards,
  rollReliquary,
  UNMARKED_SEALS,
  vowReady,
} from './build';
import { createGearFx } from './build/gear-effects';
import { Director, NIGHT } from './director';
import { F_BOSS, F_ELITE, KIND_STATS, PHASE_ACTIVE, PHASE_DYING } from './enemies';
import { stepGround } from './ground';
import { holdChoice } from './hold';
import { compactDead, moveEnemies, moveHero, updateGuard } from './motion';
import { carryUnlocks, cleanUnlocks, NO_UNLOCKS } from './ossuary';
import { createRandom } from './rng';
import { Shrines } from './shrines';
import { createSkill, type SkillRuntime } from './skills';
import { placeCandle } from './skills/candles';
import { TALLY } from './tally';
import type {
  BuildState,
  Card,
  Choice,
  EnemyKind,
  GearId,
  HurtAttack,
  NightCodex,
  OwnedSkill,
  Pending,
  RiteId,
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
import { ENEMY_KINDS } from './types';
import { DEFAULT_VIEW_SHAPE, Footprint, REFERENCE_FOOTPRINT, VIEW, type ViewShape } from './view';
import { emptyFlags, HERO, readFlags, World } from './world';
import { ARENA_RADIUS, districtAt, YARD_DISTRICTS, yardDepth } from './yard';

/** XP to go from `level` to `level + 1`. Tuned so a bot night reaches about 23 by dawn. */
export function xpToNext(level: number): number {
  const l = level - 1;
  return Math.round(XP.base + XP.linear * l + XP.square * l * l) + (XP.early[l] ?? 0);
}

/** Mourning Plate's candle when you own no Vigil Candles, and how often it can light. */
const PLATE_CANDLE: OwnedSkill = { id: 'vigil-candles', rank: 1, oath: null, endless: 0 };
const PLATE_EVERY = GEAR['mourning-plate'].params.every ?? 2;

/** The longest slice of time one sim step takes; `step` cuts a longer frame into these. */
export const MAX_STEP = 1 / 30;
/** The most time one `step` call will simulate (a stalled tab does not fast-forward the night). */
export const MAX_FRAME = 0.25;
/** Undrained events are dropped past this many (a caller that never drains cannot grow memory). */
const EVENT_CAP = 8192;
/** How near 16:9 an unpulled window may be and still be framed as the reference screen. */
const VIEW_SNAP = 0.01;

/**
 * "A Grave Knight's cleave", "A Wraith's lunge", "The Bell-Eater's slam", "A shambler's touch", "A Brute's thrown
 * headstone", "Hands from the earth".
 */
export function deathText(by: EnemyKind, attack: HurtAttack): string {
  // The earth is the yard's, not one of the dead's.
  if (attack === 'earth') return 'Hands from the earth';
  const name = KIND_STATS[ENEMY_KINDS.indexOf(by)]!.name;
  const who = by === 'bell-eater' ? name : `${/^[AEIOU]/i.test(name) ? 'An' : 'A'} ${name}`;
  return `${who}'s ${attackWords(by, attack).one}`;
}

/** Seconds of play between one reliquary choice and the next. */
export const RELIQUARY_GAP = 25;

export const XP = {
  base: 4,
  linear: 3,
  square: 2.7,
  /**
   * More to each of the first levels, so the first minute is a few cards and not a slideshow:
   * about three hands in the first minute and a new slot every half minute or so after, while
   * the level at dawn moves by about one.
   */
  early: [0, 40, 110, 150, 130, 90, 50, 25],
  /**
   * Every shard you gather mends life per point of its worth: `mend` times the share of your
   * life that is gone, to the power `mendCurve`. Badly hurt, the shards you walk through bring
   * you back up and you see the orb rise; nearly whole, they do almost nothing, so it carries a
   * struggling player and not one who is rarely hit.
   */
  mend: 0.33,
  mendCurve: 1.5,
  /** Shards fly home at this acceleration once inside pickup range, and are taken this close. */
  homeAccel: 40,
  collect: 0.6,
  /**
   * A shard left lying follows the warden while they walk: it starts once it is `driftAfter`
   * seconds old and gathers speed up to `driftMax` (faster than the warden), so running never
   * leaves the night's worth behind. Stand still and the shards lie where they fell.
   */
  driftAfter: 1.5,
  driftAccel: 5,
  driftMax: 11,
} as const;

/** The three rites this seed's night offers, for a dusk step that asks before the night begins. */
export function ritesFor(seed: string | number): RiteId[] {
  return dealRites(createRandom(seed).fork('rites'));
}

/** Rite of the Quiet Hour: seconds a shard may lie before it fades. */
const QUIET_FADE = RITES['quiet-hour'].params.fadeAfter ?? 8;
/** How near (metres) the dead must stand to count as met: about what the camera shows. */
export const MET_RANGE = 14;
/** How often (seconds of the night) the codex looks around for kinds not yet met. */
const MET_EVERY = 0.5;

const CODEX = new WeakMap<Run, () => NightCodex>();

/**
 * What the night has shown so far, for the codex: the same block a finished night carries in
 * `RunResult.codex`. For a night ended from outside the rules (given up from the pause menu).
 */
export function nightCodex(run: Run): NightCodex | undefined {
  return CODEX.get(run)?.();
}

export function createRun(opts: RunOptions): Run {
  return createSim(opts).run;
}

/**
 * The run with its insides showing: the world and the director. For tests and the stats bot
 * inside `rules/` only; scenes use `createRun`.
 */
export function createSim(opts: RunOptions): {
  run: Run;
  w: World;
  director: Director;
  /** Folds the build again after a test changed it by hand. */
  rebuild: () => void;
} {
  const rng = createRandom(opts.seed);
  const practice = opts.practice !== undefined;
  // The practice yard the player set up: a real night from `startAt` with a build of their own.
  const yard = practice ? undefined : opts.yard;
  const build: BuildState = createBuild(opts.classId, rng.fork('build'));
  if (opts.practice) Object.assign(build, opts.practice);
  if (yard) {
    build.skills = yard.build.skills.map((s) => ({ ...s }));
    build.keepsakes = yard.build.keepsakes.map((k) => ({ ...k }));
    build.gear = { ...yard.build.gear };
    build.rites = yard.build.rites.slice();
  }
  // What the Ossuary sends along (nothing in either practice yard). With none, nothing here acts.
  const boon = practice || yard ? NO_UNLOCKS : cleanUnlocks(opts.unlocks);
  carryUnlocks(build, boon);
  const cardRng = rng.fork('cards');
  const lootRng = rng.fork('loot');
  // The build's numbers, folded once here and again only when the build changes (`rebuild`).
  const mods = computeModifiersInto(build, emptyModifiers());
  const flags = emptyFlags();
  const w = new World(build, mods, rng.fork('world'));
  const director = new Director(w, rng.fork('director'), practice);
  // The daily night's rule, as numbers the world, director and shrines read.
  const rule = opts.rule ? NIGHT_RULES[opts.rule]?.params : undefined;
  if (rule) {
    w.rule.fontHeal = rule.fontHeal ?? 1;
    w.rule.deadSpeed = rule.deadSpeed ?? 1;
    w.rule.reliquaries = rule.reliquaries ?? 1;
    w.rule.crowd = rule.crowd ?? 1;
  }
  if (!practice && (yard || rule?.firstKnight !== undefined)) {
    // Whole seconds before dawn; the night opens there with that minute's table.
    const at = yard ? Math.max(0, Math.min(NIGHT.dawn - 60, Math.floor(yard.startAt))) : 0;
    w.time = at;
    w.tally.startAt(at);
    director.startAt(at, rule?.firstKnight);
  }
  /** "Can't die" in the practice yard: the blows that would have ended you. */
  let falls = 0;
  const shrines = new Shrines(w);

  const view: { -readonly [K in keyof RunView]: RunView[K] } = {
    hero: w.heroView,
    enemies: w.en.view,
    ground: w.ground.live,
    actors: w.actors.live,
    shards: w.shards.view,
    shrines: w.shrines,
    arenaRadius: ARENA_RADIUS,
    telegraphs: w.telegraphs,
    shrineFx: w.shrineFx,
    bossPhase: 0,
    bossHide01: 1,
    bossAbsorbT: 99,
    stormT: 0,
    pyreT: 0,
    tier: 0,
  };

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
        if (isVowSkill(s.id)) w.emit({ type: 'vow', skill: s.id });
      }
      // The vow acts last: the choir hears every cast this step.
      if (isVowSkill(s.id)) choir = { s, rt };
      else order.push({ s, rt });
    }
    if (choir) order.push(choir);
  };
  w.echoCast = (skill, x, z, yaw, strength) => {
    for (let k = 0; k < order.length; k++) {
      const o = order[k]!;
      if (o.s.id === skill) {
        o.rt.echo?.(w, o.s, x, z, yaw, strength);
        return;
      }
    }
  };
  /** The hero's full life follows the build and the Rite of Mourning; life moves with it. */
  const syncLife = () => {
    const before = w.hero.hpMax;
    const hpMax = w.fullLife();
    if (hpMax !== before) {
      w.hero.hp = Math.max(1, w.hero.hp + (hpMax - before));
      w.hero.hpMax = hpMax;
    }
    w.lifeDirty = false;
  };
  const rebuild = () => {
    computeModifiersInto(build, mods);
    if (boon.life > 0) mods.maxLife *= 1 + boon.life / w.cls.life;
    if (boon.reach > 0) mods.pickupRadius += boon.reach;
    w.flags = readFlags(mods, flags);
    syncLife();
    syncSkills();
    // Ossuary Choir is earned by the build itself: say so the moment it is.
    if (!choirAnnounced && !practice && heldVow(build) === null && vowReady(build)) {
      choirAnnounced = true;
      w.emit({ type: 'vow-earned', skill: 'ossuary-choir' });
    }
  };
  let choirAnnounced = false;
  rebuild();

  // ---------------------------------------------------------------- codex ----
  // What the night showed, kept in fixed arrays and sets so the step allocates nothing.
  const metOrder: EnemyKind[] = [];
  const metKind = new Uint8Array(ENEMY_KINDS.length);
  const slainKind = new Uint32Array(ENEMY_KINDS.length);
  const seenCards = new Set<string>();
  const seenGear = new Set<GearId>();
  const seenRites = new Set<RiteId>();
  const seenUnions = new Set<SkillId>();
  let metT = 0;
  /** Where in `w.events` the codex has read up to. */
  let noted = 0;
  const meet = (k: number) => {
    if (metKind[k]) return;
    metKind[k] = 1;
    metOrder.push(ENEMY_KINDS[k]!);
  };
  /** Counts the kills not yet read from `w.events` and, now and then, looks for kinds not yet met. */
  const noteCodex = () => {
    const ev = w.events;
    const from = noted;
    noted = ev.length;
    for (let k = from; k < ev.length; k++) {
      const e = ev[k]!;
      if (e.type === 'kill') {
        const kind = ENEMY_KINDS.indexOf(e.kind);
        slainKind[kind]!++;
        meet(kind);
      } else if (e.type === 'hurt') meet(ENEMY_KINDS.indexOf(e.by));
    }
    if (w.time < metT) return;
    metT = w.time + MET_EVERY;
    if (metOrder.length === ENEMY_KINDS.length) return;
    const v = w.en.view;
    const h = w.hero;
    const r2 = MET_RANGE * MET_RANGE;
    for (let i = 0; i < v.count; i++) {
      const kind = v.kind[i]!;
      if (metKind[kind] || v.phase[i] !== PHASE_ACTIVE) continue;
      if ((v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2 <= r2) meet(kind);
    }
  };
  const codex = (): NightCodex => {
    noteCodex();
    const slain: NightCodex['slain'] = {};
    for (let k = 0; k < slainKind.length; k++) {
      if (slainKind[k]! > 0) slain[ENEMY_KINDS[k]!] = slainKind[k]!;
    }
    const chains: Record<string, number> = {};
    for (let k = 0; k < w.chainCount.length; k++) {
      if (w.chainCount[k]! > 0) chains[CHAIN_IDS[k]!] = w.chainCount[k]!;
    }
    return {
      met: metOrder.slice(),
      slain,
      cards: [...seenCards],
      gear: [...seenGear],
      rites: [...seenRites],
      unions: [...seenUnions],
      chains,
    };
  };

  // -------------------------------------------------------------- choices ----
  // A head start is levels already in hand: the cards for them are dealt as the night opens.
  let level = 1 + boon.headStart;
  let xpInto = 0;
  let levelsOwed = boon.headStart;
  let pending: Pending | null = null;
  let ended = false;
  let nextExit = 0;
  let exitIdx = 0;
  let dawnOwed = false;
  let plateT = 0;
  /**
   * A level-up or casket held back while a wind-up near the hero lands or an elite's rise is
   * read (rules/hold.ts): seconds it has waited, when an elite last rose, and where in
   * `w.events` the rises have been read up to.
   */
  let choiceHeld = 0;
  /** Elites and the Bell-Eater: the only attackers whose wind-up holds a choice back. */
  const bigFoe = (id: number): boolean => {
    const i = id > 0 ? w.en.find(id) : -1;
    return i >= 0 && (w.en.flags[i]! & (F_ELITE | F_BOSS)) !== 0;
  };
  let riseAt = -1e9;
  let riseRead = 0;
  const gearFx = createGearFx();
  let won = false;
  const riteRng = rng.fork('rites');
  /** The second rite has been offered (see `openNext`). Never in a practice yard. */
  let midnightDone = practice || !!yard;
  if (!practice && !yard) {
    const dealt = dealRites(riteRng);
    for (const r of dealt) seenRites.add(r);
    // The rite may be sworn before the night (the dusk step); then no choice opens at 0:00.
    if (opts.rite) {
      seenRites.add(opts.rite);
      applyRite(build, opts.rite);
      rebuild();
    } else pending = { kind: 'rite', rites: dealt };
  }

  let nextReliquary = 0;
  if (boon.casket) w.reliquariesOwed++;
  let canRerollNow = false;
  /** Unions already carried to you once (see `openNext`). */
  const unionsBrought: SkillId[] = [];

  /** The dead still standing within `reach` metres of the warden, and those on screen. */
  const crowd = { near: 0, onScreen: 0 };
  const countCrowd = (reach: number) => {
    const v = w.en.view;
    const h = w.hero;
    const dist = w.bossId !== 0 ? VIEW.distBoss : VIEW.dist;
    let near = 0;
    let seen = 0;
    for (let i = 0; i < v.count; i++) {
      if (v.phase[i] === PHASE_DYING) continue;
      const dx = v.x[i]! - h.x;
      const dz = v.z[i]! - h.z;
      if (dx * dx + dz * dz <= reach * reach) near++;
      if (w.frame.onScreen(dx, dz, dist)) seen++;
    }
    crowd.near = near;
    crowd.onScreen = seen;
    return crowd;
  };

  const result = (didWin: boolean): RunResult => {
    let chainsFired = 0;
    for (let k = 0; k < w.chainCount.length; k++) chainsFired += w.chainCount[k]!;
    const r: RunResult = {
      won: didWin,
      time: w.time,
      dawnAt: NIGHT.dawn,
      level,
      kills: w.kills,
      build,
      chainsSeen: w.chainsSeen.slice(),
      chainsFired,
      elitesSlain: w.elitesSlain,
      bossSlain: w.bossBeaten,
      codex: codex(),
    };
    if (yard?.cantDie) r.falls = falls;
    if (!didWin && w.hero.hp <= 0) {
      const c = countCrowd(TALLY.nearReach);
      r.death = {
        by: w.lastHurtBy,
        attack: w.lastHurtAttack,
        text: deathText(w.lastHurtBy, w.lastHurtAttack),
        detail: w.tally.deathDetail(
          w.time,
          {
            x: w.hero.x,
            z: w.hero.z,
            fence01: fenceShare(w.hero.x, w.hero.z, w.yardRadius),
            near: c.near,
            onScreen: c.onScreen,
          },
          w.hero.hpMax,
        ),
      };
    }
    r.stats = w.tally.stats(w.xp, w.chainCount);
    return r;
  };

  const end = (didWin: boolean) => {
    if (!didWin && w.hero.hp <= 0) w.tally.mark(w.time, 'death');
    ended = true;
    pending = { kind: 'ended', result: result(didWin) };
  };

  /** Shows a hand (or nothing, if there is no card left to deal). */
  const offer = (cards: Card[]) => {
    for (const c of cards) seenCards.add(c.id);
    pending = cards.length > 0 ? { kind: 'level-up', cards } : null;
    canRerollNow = cards.length > 0 && canReroll(build, cards, level);
  };

  /** Opens the next owed choice, if any. Dawn first, then levels, then reliquaries. */
  const openNext = (dt = 0) => {
    if (ended || pending) return;
    if (dawnOwed) {
      dawnOwed = false;
      const exits = NIGHT.exits;
      pending = { kind: 'dawn', nextExitAt: exitIdx < exits.length ? exits[exitIdx]! : null };
      return;
    }
    // The midnight rite: a second pick, once an elite has fallen near midnight (or a little
    // after midnight whatever happened), from the rites you did not take.
    if (
      !midnightDone &&
      w.time >= MIDNIGHT_RITE.at &&
      (w.elitesSlain > 0 || w.time >= MIDNIGHT_RITE.latest)
    ) {
      midnightDone = true;
      const rites = dealRites(riteRng, build.rites);
      if (rites.length > 0) {
        for (const r of rites) seenRites.add(r);
        pending = { kind: 'rite', rites, midnight: true };
        return;
      }
    }
    // A level-up or a casket waits a moment rather than open over an elite's or the Bell-Eater's
    // wind-up, or a rise banner.
    const ev = w.events;
    for (; riseRead < ev.length; riseRead++) {
      const e = ev[riseRead]!;
      if (e.type === 'elite-rise' || (e.type === 'boss' && e.phase !== 'dead')) riseAt = w.time;
    }
    if (levelsOwed > 0 || (w.reliquariesOwed > 0 && w.time >= nextReliquary)) {
      if (holdChoice(choiceHeld, w.telegraphs, w.hero.x, w.hero.z, w.time - riseAt, bigFoe)) {
        choiceHeld += dt;
        return;
      }
      choiceHeld = 0;
    } else choiceHeld = 0;
    while (levelsOwed > 0) {
      levelsOwed--;
      offer(dealCards(build, level, cardRng));
      if (pending) return;
    }
    // The union does not wait for the next elite: the moment both halves hold their Oaths, a
    // reliquary is carried to you with it inside (once; turn it down and it waits in the next).
    const ready = availableUnion(build);
    if (ready && !unionsBrought.includes(ready) && w.reliquariesOwed === 0) {
      unionsBrought.push(ready);
      w.reliquariesOwed++;
    }
    // Two caskets never open back to back: the second waits `RELIQUARY_GAP` seconds of play.
    if (w.reliquariesOwed > 0 && w.time < nextReliquary) return;
    while (w.reliquariesOwed > 0) {
      w.reliquariesOwed--;
      nextReliquary = w.time + RELIQUARY_GAP;
      const items = rollReliquary(build, lootRng);
      const union = availableUnion(build);
      if (items.length > 0 || union) {
        w.tally.mark(w.time, 'reliquary');
        for (const g of items) seenGear.add(g);
        if (union) seenUnions.add(union);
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
    chainsFired: 0,
    hp01: 1,
    hp: w.cls.life,
    hpMax: w.cls.life,
    guard01: 0,
    slots,
    keepsakes: build.keepsakes,
    gear: build.gear,
    rites: build.rites,
    rerolls: build.rerolls,
    banishes: build.banishes,
    canReroll: false,
    boss: null,
  };
  const plate: NonNullable<RunHud['boss']> = {
    name: '',
    hp01: 1,
    enemyId: 0,
    kind: 'grave-knight',
    boss: false,
  };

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
    hv.untouchableT = h.shroudT;
    if (w.cls.lantern) hv.lanternMend = w.heroLit && h.hp > 0 && h.hp < h.hpMax;
    view.bossPhase = w.bossPhase;
    view.bossHide01 =
      w.bossId !== 0 && w.bossHideMax > 0 ? Math.min(1, w.bossHide / w.bossHideMax) : 1;
    view.bossAbsorbT = w.bossAbsorbT;
    view.stormT = w.stormT;
    view.pyreT = w.pyreT;
    view.tier = w.tier;
  };

  // ----------------------------------------------------------------- step ----
  /** A vow earned by deed: recorded once, and announced when the vow slot is still open. */
  const deed = (vow: SkillId) => {
    if (earnVow(build, vow) && heldVow(build) === null) w.emit({ type: 'vow-earned', skill: vow });
  };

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
      // Rite of the Quiet Hour: a shard left lying too long fades away.
      if (w.flags.quietHour && !v.homing[i]) {
        if (sh.age[i]! >= QUIET_FADE) {
          sh.remove(i);
          continue;
        }
        v.fade![i] = sh.age[i]! / QUIET_FADE;
      }
      if (d <= XP.collect) {
        const xp = sh.xp[i]!;
        sh.remove(i);
        gainXp(xp);
        continue;
      }
      if (!v.homing[i] && d <= reach) v.homing[i] = 1;
      if (!v.homing[i]) {
        const late = sh.age[i]! - XP.driftAfter;
        if (late > 0 && h.moving) {
          const st = Math.min(d, Math.min(XP.driftMax, late * XP.driftAccel) * dt);
          v.x[i]! += (dx / d) * st;
          v.z[i]! += (dz / d) * st;
        }
      } else {
        sh.vel[i]! += XP.homeAccel * dt;
        const st = Math.min(d, sh.vel[i]! * dt);
        v.x[i]! += (dx / d) * st;
        v.z[i]! += (dz / d) * st;
      }
    }
  };

  const gainXp = (xp: number) => {
    w.xp += xp;
    const before = w.hero.hp;
    if (before > 0) w.heal(xp * XP.mend * (1 - before / w.hero.hpMax) ** XP.mendCurve);
    w.shard(xp, w.hero.hp - before);
    if (practice || (yard && !yard.cards)) return;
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
    // (The death lists are cleared by the skills that read them, so a death late in one step is
    // still seen by a skill that runs early in the next.)
    w.candleCastCount = 0;
    w.tick(dt);
    director.step(dt);
    w.grid.rebuild(w.en, w.hero.x, w.hero.z);
    moveHero(w, input, dt);
    director.elites.step(dt);
    director.lunges.step(dt, director.lungeAllowed(), director.rampScale());
    director.hazards.step(dt, !practice, director.rampScale());
    moveEnemies(w, dt);
    w.grid.rebuild(w.en, w.hero.x, w.hero.z);
    updateGuard(w);
    stepGround(w, dt);
    w.actors.begin();
    for (let k = 0; k < order.length; k++) order[k]!.rt.step(w, order[k]!.s, dt);
    w.actors.end();
    gearFx.step(w, dt);
    // Mourning Plate: taking a hit lights a Vigil Candle at your feet (at most every 2 s).
    plateT -= dt;
    if (w.plateHit) {
      w.plateHit = false;
      if (plateT <= 0) {
        plateT = PLATE_EVERY;
        let own = PLATE_CANDLE;
        for (let k = 0; k < order.length; k++) {
          if (order[k]!.s.id === 'vigil-candles') own = order[k]!.s;
        }
        placeCandle(w, own, w.hero.x, w.hero.z);
        w.emit({ type: 'gear', gear: 'mourning-plate', x: w.hero.x, z: w.hero.z });
      }
    }
    shrines.step(dt);
    stepShards(dt);
    // Vows earned by deed: three open graves sealed, 90 s in candlelight with the dead close.
    if (!practice) {
      if (w.gravesSealed >= UNMARKED_SEALS) deed('unmarked-grave');
      if (w.candleTime >= DEATHWATCH_SECONDS) deed('deathwatch');
    }
    compactDead(w);
    if (w.lifeDirty) syncLife();

    // While the burst cap is holding blows off (they land and take nothing), nothing mends:
    // a hero being pounded must step out, not out-heal it.
    const pounded = w.time - w.burstHeldAt < HERO.mendWait;
    if (w.hero.hp > 0 && w.hero.hurtT >= HERO.mendWait && !pounded) {
      w.heal(HERO.mend * (1 - w.hero.hp / w.hero.hpMax) ** HERO.mendCurve * dt);
    }
    if (practice && w.hero.hp < w.hero.hpMax * 0.25) w.hero.hp = w.hero.hpMax;
    // The Lamplighter's lantern: candlelight she stands in mends her.
    if (w.hero.hp > 0 && !pounded && w.cls.lantern && w.heroLit) w.heal(w.cls.lantern.mend * dt);
    // The Ossuarist's Gravekeeper: a fresh grave he stands on mends him.
    if (w.hero.hp > 0 && !pounded && w.cls.gravekeeper && w.heroOnGrave) {
      w.heal(w.cls.gravekeeper.mend * dt);
    }
    if (w.tally.sampleDue(w.time)) {
      w.tally.sample(w.time, w.hero.hp / w.hero.hpMax, countCrowd(TALLY.nearReach).onScreen);
    }
    if (yard?.cantDie && w.hero.hp <= 0) {
      // The practice yard's "can't die": the blow is counted and you stand again, whole.
      falls++;
      w.hero.hp = w.hero.hpMax;
    }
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
    openNext(dt);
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
      let fired = 0;
      for (let k = 0; k < w.chainCount.length; k++) fired += w.chainCount[k]!;
      hud.chainsFired = fired;
      if (yard?.cantDie) hud.falls = falls;
      hud.hp01 = h.hpMax > 0 ? h.hp / h.hpMax : 0;
      hud.hp = h.hp;
      hud.hpMax = h.hpMax;
      hud.guard01 = h.guard;
      hud.keepsakes = build.keepsakes;
      hud.gear = build.gear;
      hud.rites = build.rites;
      hud.rerolls = build.rerolls;
      hud.banishes = build.banishes;
      hud.canReroll = pending?.kind === 'level-up' && canRerollNow;
      // Six slots in the order they were taken, then the vow in its own slot, always last.
      slots.length = build.skills.length;
      let at = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < build.skills.length; j++) {
          const s = build.skills[j]!;
          if (isVowSkill(s.id) !== (pass === 1)) continue;
          const k = at++;
          let slot = slots[k];
          if (!slot) {
            slot = { id: s.id, rank: 1, oath: null, endless: 0, cooldown01: 0 };
            slots[k] = slot;
          }
          slot.id = s.id;
          slot.rank = s.rank;
          slot.oath = s.oath;
          slot.endless = s.endless;
          slot.cooldown01 = runtimes.get(s.id)?.cooldown01 ?? 0;
        }
      }
      hud.boss = bossPlate();
      return hud;
    },
    step(input: RunInput, dt: number) {
      if (pending) return;
      // Guard the sim against a bad frame time, and cut a long one into steps the sim can trust
      // (nothing tunnels through a wall or a telegraph because a frame was slow).
      let left = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), MAX_FRAME) : 0;
      if (left <= 0) return;
      if (w.events.length > EVENT_CAP) {
        w.events.length = 0;
        riseRead = 0;
        w.flipEvents();
      }
      noted = w.events.length;
      while (left > 1e-9 && !pending) {
        const d = Math.min(left, MAX_STEP);
        left -= d;
        stepOnce(input, d);
      }
      noteCodex();
      syncView();
    },
    setView(shape: ViewShape) {
      // A window too odd to frame (zero, negative, not a number) is the reference screen.
      const ok =
        Number.isFinite(shape.aspect) &&
        shape.aspect > 0 &&
        Number.isFinite(shape.pull) &&
        shape.pull >= 1;
      // A desktop a hair off 16:9 (1366x768 is 1.7786) is the reference screen too: its edge is
      // under a centimetre away, and its nights stay the nights they always were.
      const near =
        ok &&
        shape.pull === 1 &&
        Math.abs(shape.aspect / DEFAULT_VIEW_SHAPE.aspect - 1) < VIEW_SNAP;
      const s = ok && !near ? shape : DEFAULT_VIEW_SHAPE;
      if (w.frame.is(s)) return;
      w.frame = REFERENCE_FOOTPRINT.is(s) ? REFERENCE_FOOTPRINT : new Footprint(s);
    },
    drainEvents(out: RunEvent[]) {
      out.length = 0;
      const ev = w.events;
      for (let k = 0; k < ev.length; k++) out.push(ev[k]!);
      ev.length = 0;
      noted = 0;
      riseRead = 0;
      // Hits, kills, states, shards and casts are pooled: these stay as they are until the next
      // drain, then they are reused.
      w.flipEvents();
      return out.length;
    },
    result() {
      return ended && pending?.kind === 'ended' ? pending.result : result(false);
    },
    choose(choice: Choice) {
      const p = pending;
      if (!p || p.kind === 'ended') return;
      switch (p.kind) {
        case 'rite': {
          if (choice.kind !== 'rite' || !p.rites.includes(choice.rite)) return;
          applyRite(build, choice.rite);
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
            // A reroll that cannot change the hand spends nothing and changes nothing.
            const next = rerollCards(build, p.cards, level, cardRng);
            if (!next) return;
            offer(next);
          } else if (choice.kind === 'banish') {
            const next = banishCard(build, p.cards, choice.cardId, level, cardRng);
            if (!next) return;
            offer(next);
          } else return;
          break;
        }
        case 'reliquary': {
          if (choice.kind === 'gear' && p.items.includes(choice.gearId)) {
            applyGear(build, choice.gearId);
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
          w.tally.mark(w.time, 'stay');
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
    plate.kind = ENEMY_KINDS[v.kind[best]!]!;
    plate.boss = (en.flags[best]! & F_BOSS) !== 0;
    return plate;
  };

  CODEX.set(run, codex);
  syncView();
  return { run, w, director, rebuild };
}

/**
 * How far out toward the fence a point is: 0 the middle of the district it stands in, 1 the fence
 * itself. (The yard is districts, not one disc: the middle of the bell field is not "near the
 * fence" for being far from the court. A fence moved out past the map, tests only, is a disc.)
 */
function fenceShare(x: number, z: number, fence: number): number {
  if (fence > ARENA_RADIUS) return Math.min(1, Math.hypot(x, z) / fence);
  const r = YARD_DISTRICTS[districtAt(x, z)]!.r;
  return Math.min(1, Math.max(0, 1 - yardDepth(x, z) / r));
}

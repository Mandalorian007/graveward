/**
 * The night's tally: what each skill did, what died, what hurt you, and the night sampled over
 * time, for the end-of-night report (`RunResult.stats`, `RunResult.death.detail`).
 *
 * Everything is counted in arrays made once. The hooks (`dealt`, `kill`, `chain`, `hurt`,
 * `event`, `sample`) write numbers and allocate nothing; `stats` and `deathDetail` build plain
 * objects once, when the night ends. Nothing here reads a clock or a random number, so the same
 * night gives the same tally.
 */
import { CHAINS } from '../content/skills';
import type {
  DeathDetail,
  EnemyKind,
  HurtAttack,
  HurtSource,
  NightMark,
  NightMarkKind,
  RunEvent,
  RunStats,
  SkillId,
  SkillStat,
} from './types';
import { ENEMY_KINDS } from './types';

/**
 * Skill order for the tally's arrays. The same list as `SKILL_ORDER` in `world.ts` (a test
 * holds them together); it lives here so the tally imports nothing from the world.
 */
export const TALLY_SKILLS: readonly SkillId[] = [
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
];

export const TALLY = {
  /** Seconds between timeline samples at first, and the most samples kept. */
  sampleEvery: 2,
  sampleCap: 512,
  /** The most marks kept; level-ups stop this many short so the rarer marks always fit. */
  markCap: 256,
  markReserve: 96,
  /** The best moment is the best stretch of this many seconds. */
  momentSeconds: 5,
  /** Blows remembered for the death report, and how far back its summary looks (seconds). */
  hurtCap: 64,
  lookback: 10,
  /** "Surrounded" counts the dead within this many metres. */
  nearReach: 6,
} as const;

const MARKS: readonly NightMarkKind[] = [
  'level',
  'elite',
  'reliquary',
  'boss',
  'boss-dead',
  'stay',
  'death',
];
const MARK_LEVEL = 0;

export const ATTACKS: readonly HurtAttack[] = [
  'touch',
  'cleave',
  'slam',
  'charge',
  'toll',
  'stone',
  'earth',
];

export class Tally {
  /** Index 0 is "no skill" (shrines); `1 + k` is `TALLY_SKILLS[k]`. */
  private readonly damage = new Float64Array(TALLY_SKILLS.length + 1);
  private readonly kills = new Uint32Array(TALLY_SKILLS.length + 1);
  private readonly started = new Uint32Array(TALLY_SKILLS.length);
  private readonly finished = new Uint32Array(TALLY_SKILLS.length);
  private readonly byKind = new Uint32Array(ENEMY_KINDS.length);
  private elites = 0;
  private taken = 0;
  /** Chains started from graves the Gravekeeper dug. */
  private keeper = 0;

  private readonly life = new Float32Array(TALLY.sampleCap);
  private readonly dead = new Uint16Array(TALLY.sampleCap);
  private samples = 0;
  private every: number = TALLY.sampleEvery;
  /** The second the night opened at (a practice yard may start late); samples count from here. */
  private from = 0;
  private mostDead = 0;
  private mostDeadT = 0;

  private readonly markT = new Float32Array(TALLY.markCap);
  private readonly markKind = new Uint8Array(TALLY.markCap);
  private marks = 0;

  private momentBucket = -1;
  private momentKills = 0;
  private bestKills = 0;
  private bestT = 0;
  private burstBucket = -1;
  private burstCount = 0;
  private bestBurst = 0;
  private bestBurstT = 0;

  private readonly hurtT = new Float64Array(TALLY.hurtCap);
  private readonly hurtAmount = new Float32Array(TALLY.hurtCap);
  private readonly hurtBefore = new Float32Array(TALLY.hurtCap);
  /** kind * 16 + attack * 2 + elite. */
  private readonly hurtWhat = new Uint8Array(TALLY.hurtCap);
  private hurts = 0;

  /** A hit took `amount` life from one of the dead. `by` is 0 for no skill, else `1 + index`. */
  dealt(by: number, amount: number): void {
    if (amount > 0) this.damage[by]! += amount;
  }

  /** One of the dead was put down. `by` as in `dealt` (the last skill to touch it). */
  kill(kindIdx: number, by: number, elite: boolean, time: number): void {
    this.byKind[kindIdx]!++;
    this.kills[by]!++;
    if (elite) this.elites++;
    const b = Math.floor(time / TALLY.momentSeconds);
    if (b !== this.momentBucket) {
      this.momentBucket = b;
      this.momentKills = 0;
    }
    if (++this.momentKills > this.bestKills) {
      this.bestKills = this.momentKills;
      this.bestT = b * TALLY.momentSeconds;
    }
  }

  /** A chain began on a grave the Ossuarist's Gravekeeper dug: his, not any skill's. */
  keeperChain(): void {
    this.keeper++;
  }

  /** A chain fired: `from` left the state (null: no skill did), `to` set it off. */
  chain(from: SkillId | null, to: SkillId, time: number): void {
    const f = from === null ? -1 : TALLY_SKILLS.indexOf(from);
    const t = TALLY_SKILLS.indexOf(to);
    if (f >= 0) this.started[f]!++;
    if (t >= 0) this.finished[t]!++;
    const b = Math.floor(time);
    if (b !== this.burstBucket) {
      this.burstBucket = b;
      this.burstCount = 0;
    }
    if (++this.burstCount > this.bestBurst) {
      this.bestBurst = this.burstCount;
      this.bestBurstT = b;
    }
  }

  /** The warden took a blow of `amount` (after Guard) with `before` life left. */
  hurt(
    time: number,
    amount: number,
    before: number,
    kindIdx: number,
    attack: HurtAttack,
    elite: boolean,
  ): void {
    if (!(amount > 0)) return;
    this.taken += Math.min(amount, before);
    const k = this.hurts++ % TALLY.hurtCap;
    this.hurtT[k] = time;
    this.hurtAmount[k] = Math.min(amount, before);
    this.hurtBefore[k] = before;
    this.hurtWhat[k] = kindIdx * 16 + Math.max(0, ATTACKS.indexOf(attack)) * 2 + (elite ? 1 : 0);
  }

  /** Every unpooled event passes through here; the ones worth a mark on the timeline get one. */
  event(e: RunEvent, time: number): void {
    switch (e.type) {
      case 'level':
        this.mark(time, 'level');
        break;
      case 'elite-rise':
        if (e.kind !== 'bell-eater') this.mark(time, 'elite');
        break;
      case 'boss':
        if (e.phase === 'rise') this.mark(time, 'boss');
        else if (e.phase === 'dead') this.mark(time, 'boss-dead');
        break;
      default:
        break;
    }
  }

  mark(time: number, kind: NightMarkKind): void {
    const k = MARKS.indexOf(kind);
    const room = k === MARK_LEVEL ? TALLY.markCap - TALLY.markReserve : TALLY.markCap;
    if (this.marks >= room) return;
    this.markT[this.marks] = time;
    this.markKind[this.marks] = k;
    this.marks++;
  }

  /** The night opens at `time`, not at dusk: the timeline starts there. Call before any sample. */
  startAt(time: number): void {
    this.from = Math.max(0, time);
  }

  /** True when the next timeline sample is due (the caller then counts the dead on screen). */
  sampleDue(time: number): boolean {
    return time >= this.from + (this.samples + 1) * this.every;
  }

  sample(time: number, life01: number, deadOnScreen: number): void {
    if (this.samples >= TALLY.sampleCap) this.halve();
    if (!this.sampleDue(time)) return;
    const k = this.samples++;
    this.life[k] = Math.min(1, Math.max(0, life01));
    this.dead[k] = Math.min(65535, deadOnScreen);
    if (deadOnScreen > this.mostDead) {
      this.mostDead = deadOnScreen;
      this.mostDeadT = time;
    }
  }

  /** A full timeline keeps every second sample and takes them half as often from now on. */
  private halve(): void {
    const n = this.samples >> 1;
    for (let k = 0; k < n; k++) {
      // The lowest life and the most dead of each pair: a long night keeps its worst moments.
      this.life[k] = Math.min(this.life[2 * k]!, this.life[2 * k + 1]!);
      this.dead[k] = Math.max(this.dead[2 * k]!, this.dead[2 * k + 1]!);
    }
    this.samples = n;
    this.every *= 2;
  }

  /** The night in numbers. `chainCount` is the world's count per chain, in `CHAINS` order. */
  stats(shards: number, chainCount: ArrayLike<number>): RunStats {
    const skills: SkillStat[] = [];
    let damage = 0;
    for (let k = 0; k < this.damage.length; k++) damage += this.damage[k]!;
    for (let k = 0; k < TALLY_SKILLS.length; k++) {
      const s: SkillStat = {
        id: TALLY_SKILLS[k]!,
        damage: Math.round(this.damage[k + 1]!),
        kills: this.kills[k + 1]!,
        chainsStarted: this.started[k]!,
        chainsFinished: this.finished[k]!,
      };
      if (s.damage > 0 || s.kills > 0 || s.chainsStarted > 0 || s.chainsFinished > 0) {
        skills.push(s);
      }
    }
    skills.sort(
      (a, b) => b.damage - a.damage || TALLY_SKILLS.indexOf(a.id) - TALLY_SKILLS.indexOf(b.id),
    );

    const killsByKind = {} as Record<EnemyKind, number>;
    for (let k = 0; k < ENEMY_KINDS.length; k++) killsByKind[ENEMY_KINDS[k]!] = this.byKind[k]!;

    const chains: { id: string; count: number }[] = [];
    for (let k = 0; k < CHAINS.length; k++) {
      const count = chainCount[k] ?? 0;
      if (count > 0) chains.push({ id: CHAINS[k]!.id, count });
    }
    chains.sort((a, b) => b.count - a.count);

    const life: number[] = [];
    const dead: number[] = [];
    for (let k = 0; k < this.samples; k++) {
      life.push(Math.round(this.life[k]! * 1000) / 1000);
      dead.push(this.dead[k]!);
    }

    const marks: NightMark[] = [];
    for (let k = 0; k < this.marks; k++) {
      marks.push({ t: Math.round(this.markT[k]! * 100) / 100, kind: MARKS[this.markKind[k]!]! });
    }
    marks.sort((a, b) => a.t - b.t);

    return {
      skills,
      damage: Math.round(damage),
      damageOther: Math.round(this.damage[0]!),
      killsByKind,
      elitesKilled: this.elites,
      damageTaken: Math.round(this.taken),
      shards: Math.round(shards),
      ...(this.keeper > 0 ? { keeperChains: this.keeper } : {}),
      chains,
      chainBurst: { count: this.bestBurst, t: this.bestBurstT },
      bestMoment: { kills: this.bestKills, t: this.bestT, seconds: TALLY.momentSeconds },
      mostDead: { count: this.mostDead, t: Math.round(this.mostDeadT * 100) / 100 },
      timeline:
        this.from > 0
          ? { every: this.every, life, dead, from: this.from }
          : { every: this.every, life, dead },
      marks,
    };
  }

  /**
   * How the warden died, from the blows of the last `lookback` seconds: the fall runs from the
   * blow that found them with the most life (the latest such) to the end, and `sources` says
   * what dealt the blows.
   */
  deathDetail(
    time: number,
    where: { x: number; z: number; fence01: number; near: number; onScreen: number },
    lifeMax: number,
  ): DeathDetail {
    const n = Math.min(this.hurts, TALLY.hurtCap);
    let lifeFrom = 0;
    let fallStart = time;
    let elite = false;
    const lookback = Math.min(TALLY.lookback, time);
    const table = new Map<number, HurtSource>();
    for (let back = 0; back < n; back++) {
      const k = (this.hurts - 1 - back + TALLY.hurtCap * 2) % TALLY.hurtCap;
      const t = this.hurtT[k]!;
      const what = this.hurtWhat[k]!;
      if (back === 0) elite = (what & 1) === 1;
      if (time - t > lookback) break;
      if (this.hurtBefore[k]! > lifeFrom) {
        lifeFrom = this.hurtBefore[k]!;
        fallStart = t;
      }
      let s = table.get(what);
      if (!s) {
        s = {
          by: ENEMY_KINDS[what >> 4]!,
          attack: ATTACKS[(what >> 1) & 7]!,
          elite: (what & 1) === 1,
          hits: 0,
          amount: 0,
        };
        table.set(what, s);
      }
      s.hits++;
      s.amount += this.hurtAmount[k]!;
    }
    const sources = [...table.values()];
    for (const s of sources) s.amount = Math.round(s.amount);
    sources.sort((a, b) => b.amount - a.amount || b.hits - a.hits);
    return {
      elite,
      x: Math.round(where.x * 100) / 100,
      z: Math.round(where.z * 100) / 100,
      fence01: Math.round(where.fence01 * 1000) / 1000,
      near: where.near,
      nearReach: TALLY.nearReach,
      onScreen: where.onScreen,
      lifeFrom: Math.round(lifeFrom),
      lifeMax: Math.round(lifeMax),
      fallSeconds: Math.round((time - fallStart) * 10) / 10,
      lookback,
      sources,
    };
  }
}

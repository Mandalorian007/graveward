/**
 * Seeded nights for the pacing tests (pace*.test.ts), measured the way the camera sees them: the
 * dead on screen, the dead alive, the warden's lowest life, the levels and the lulls, per bucket
 * of the night. Shared so the curve, the danger and the still-standing tests can run in their own
 * files side by side. Test support only: nothing in the game imports it.
 */
import { NIGHT_STAGES } from '../content/night';
import { botChoice } from './bot';
import { NIGHT } from './director';
import { PHASE_DYING } from './enemies';
import { createSim } from './run';
import type { Choice, ClassId, Run, RunInput } from './types';
import { onScreen, VIEW } from './view';

export const DT = 1 / 60;
/** Bucket starts in seconds; the last bucket ends at dawn. */
export const BUCKETS = [0, 10, 30, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600];

export interface Paced {
  end: number;
  /** Per bucket: mean dead on screen, mean dead alive, most on screen, least life (0..1). */
  on: number[];
  alive: number[];
  peak: number[];
  low: number[];
  /** Level at 15 s, 90 s and dawn (0 when the night ended first). */
  lvl15: number;
  /** Level at 60 s (0 when the night ended first): one more than the hands dealt in minute one. */
  lvl60: number;
  lvl90: number;
  lvl600: number;
  firstKill: number;
  /** The skill the night began with. */
  starter: string;
  mostShards: number;
  /** The most of the dead alive at once (not counting the dying, as the director counts them). */
  mostAlive: number;
  /**
   * Per minute: the fewest dead in the camera's frame during that minute's lull (after 0:20),
   * or -1 when the night ended first. The frame leads the walk, as the camera does.
   */
  lull: number[];
  /** The mean in the camera's frame from 0:20 to 3:00. */
  early: number;
  /** Times life fell under half from 6:00 on (counted again only after it is back over 70%). */
  dips: number;
  /** Damage dealt per skill over the night (the tally's), unions and vows included. */
  damage: Record<string, number>;
  /** Cards the bot took per skill (new skill, rank, Oath, endless), and unions joined. */
  picks: Record<string, number>;
  /**
   * On a night that ended in death: seconds from the last time life fell under half (and stayed
   * under) to the fall. -1 on a night that reached dawn.
   */
  halfToDeath: number;
  /** The most life (0..1 of max) lost in any 3 s window of the night. */
  worst3s: number;
  /** On a night that ended in death, what dealt the last blow ("brute touch"); '' at dawn. */
  killer: string;
  /** The Rite of the Open Gate was sworn (twice the dead, by design). */
  openGate: boolean;
}

export function pace(
  seed: number,
  drive: (run: Run, out: RunInput) => RunInput,
  o: {
    yard?: number;
    until?: number;
    /** The Warden unless given. */
    classId?: ClassId;
    /** Who answers the panels: the bot unless given. */
    choose?: (run: Run) => Choice | null;
  } = {},
): Paced {
  const sim = createSim({ seed, classId: o.classId ?? 'warden' });
  const choose = o.choose ?? botChoice;
  if (o.yard) {
    // A far larger yard: the fence moves out and nothing else is told.
    sim.w.yardRadius = o.yard;
    sim.run.view.arenaRadius = o.yard;
  }
  const until = o.until ?? NIGHT.dawn - 0.5;
  let under = false;
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const n = BUCKETS.length - 1;
  const sum = { on: new Array<number>(n).fill(0), alive: new Array<number>(n).fill(0) };
  const count = new Array<number>(n).fill(0);
  const out: Paced = {
    end: 0,
    on: [],
    alive: [],
    peak: new Array<number>(n).fill(0),
    low: new Array<number>(n).fill(1),
    lvl15: 0,
    lvl60: 0,
    lvl90: 0,
    lvl600: 0,
    firstKill: -1,
    starter: '',
    mostShards: 0,
    mostAlive: 0,
    lull: new Array<number>(10).fill(-1),
    early: 0,
    dips: 0,
    damage: {},
    picks: {},
    halfToDeath: -1,
    worst3s: 0,
    killer: '',
    openGate: false,
  };
  let halfAt = -1;
  // Life at each tick of the last 3 s (a ring), for the worst 3 s loss.
  const ring = new Float32Array(Math.ceil(3 / DT));
  let ringN = 0;
  let next = 0.5;
  let b = 0;
  // The camera's lead, eased as the scene eases it.
  let leadX = 0;
  let leadZ = 0;
  let lastX = sim.w.hero.x;
  let lastZ = sim.w.hero.z;
  const ease = 1 - Math.exp(-VIEW.leadEase * DT);
  let nextQuarter = 20;
  let earlySum = 0;
  let earlyN = 0;
  while (sim.w.time < until) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      const c = choose(sim.run);
      if (!c) throw new Error('the bot has no answer');
      let took: string | undefined;
      if (c.kind === 'card' && p.kind === 'level-up') {
        took = p.cards.find((k) => k.id === c.cardId)?.skill;
      } else if (c.kind === 'union' && p.kind === 'reliquary') took = p.union ?? undefined;
      if (took) out.picks[took] = (out.picks[took] ?? 0) + 1;
      sim.run.choose(c);
      continue;
    }
    sim.run.step(drive(sim.run, input), DT);
    const t = sim.w.time;
    const hud = sim.run.hud();
    {
      const h = sim.run.view.hero;
      leadX += (((h.x - lastX) / DT) * VIEW.lead - leadX) * ease;
      leadZ += (((h.z - lastZ) / DT) * VIEW.lead - leadZ) * ease;
      lastX = h.x;
      lastZ = h.z;
      if (t >= nextQuarter && t < NIGHT.dawn) {
        nextQuarter += 0.25;
        const e = sim.run.view.enemies;
        let framed = 0;
        for (let i = 0; i < e.count; i++) {
          if (e.phase[i] === PHASE_DYING) continue;
          if (onScreen(e.x[i]! - h.x - leadX, e.z[i]! - h.z - leadZ)) framed++;
        }
        if (t < 180) {
          earlySum += framed;
          earlyN++;
        }
        const m = Math.floor(t / 60);
        if (60 - (t - m * 60) <= NIGHT_STAGES[m]!.lull) {
          out.lull[m] = out.lull[m]! < 0 ? framed : Math.min(out.lull[m]!, framed);
        }
      }
    }
    while (b + 1 < n && t >= BUCKETS[b + 1]!) b++;
    out.low[b] = Math.min(out.low[b]!, hud.hp01);
    if (hud.hp01 < 0.5) {
      if (halfAt < 0) halfAt = t;
    } else halfAt = -1;
    {
      // Life lost over the last 3 s: the highest life in the window less life now.
      ring[ringN % ring.length] = hud.hp01;
      ringN++;
      let hi = 0;
      const k = Math.min(ringN, ring.length);
      for (let j = 0; j < k; j++) hi = Math.max(hi, ring[j]!);
      out.worst3s = Math.max(out.worst3s, hi - hud.hp01);
    }
    if (t >= 360) {
      if (hud.hp01 < 0.5 && !under) {
        under = true;
        out.dips++;
      } else if (hud.hp01 > 0.7) under = false;
    }
    if (!out.starter) out.starter = hud.slots[0]?.id ?? '';
    if (out.firstKill < 0 && hud.kills > 0) out.firstKill = t;
    if (t <= 15) out.lvl15 = hud.level;
    if (t <= 60) out.lvl60 = hud.level;
    if (t <= 90) out.lvl90 = hud.level;
    if (t < next) continue;
    next += 1;
    const v = sim.run.view;
    const e = v.enemies;
    let alive = 0;
    let on = 0;
    for (let i = 0; i < e.count; i++) {
      if (e.phase[i] === PHASE_DYING) continue;
      alive++;
      if (onScreen(e.x[i]! - v.hero.x, e.z[i]! - v.hero.z)) on++;
    }
    sum.on[b]! += on;
    sum.alive[b]! += alive;
    count[b]!++;
    out.peak[b] = Math.max(out.peak[b]!, on);
    out.mostShards = Math.max(out.mostShards, v.shards.count);
    out.mostAlive = Math.max(out.mostAlive, alive);
  }
  out.end = sim.w.time;
  out.openGate = sim.w.flags.openGate;
  if (sim.w.hero.hp <= 0) {
    if (halfAt >= 0) out.halfToDeath = out.end - halfAt;
    out.killer = `${sim.w.lastHurtBy} ${sim.w.lastHurtAttack}`;
  }
  for (const k of sim.w.tally.stats(0, sim.w.chainCount).skills) out.damage[k.id] = k.damage;
  out.early = earlyN > 0 ? earlySum / earlyN : 0;
  // A minute the night ended in does not count.
  for (let m = 0; m < 10; m++) if (out.end < (m + 1) * 60 - 1) out.lull[m] = -1;
  if (out.end < 15) out.lvl15 = 0;
  if (out.end < 60) out.lvl60 = 0;
  if (out.end < 90) out.lvl90 = 0;
  if (out.end >= NIGHT.dawn - 1) out.lvl600 = sim.run.hud().level;
  for (let i = 0; i < n; i++) {
    out.on.push(count[i]! > 0 ? sum.on[i]! / count[i]! : -1);
    out.alive.push(count[i]! > 0 ? sum.alive[i]! / count[i]! : -1);
  }
  return out;
}

export const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
/** The median over the nights that played the whole bucket. */
export function mid(nights: Paced[], pick: (p: Paced) => number[], b: number): number {
  const got = nights.filter((p) => p.end >= BUCKETS[b + 1]! - 1).map((p) => pick(p)[b]!);
  return got.length > 0 ? median(got) : -1;
}

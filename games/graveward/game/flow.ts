/**
 * The flow: the one place that changes scenes and writes the save.
 *
 *   title → night(seed) → end(result) → night(new seed) | title
 *   night → pause (a transparent scene on top) → night | title
 *   title → codex → title
 *   title → practice yard setup → night(yard) → end → the same yard again | title
 *   title → daily setup → night(today's seed and rule) → end → the same night again | title
 *
 * Scenes never touch the scene stack or the save: they call a flow method. Every change clears
 * the stack, pushes the next scene, and latches every held input, so the key that ended one
 * scene (Enter on "Begin the night", a move key on the end panel) does nothing in the next.
 * Generic over the scene type so tests drive it against a fake stack with plain objects.
 */
import { dailyFor } from '../rules/daily';
import { afterNight, type RemembranceLine, unlocksFor } from '../rules/ossuary';
import type {
  ClassId,
  NightRuleId,
  RunMode,
  RunOptions,
  RunResult,
  RunUnlocks,
  YardSetup,
} from '../rules/types';
import { recordCodex } from './codex-save';
import { type BestNight, type DailyBest, recordDaily, recordNight, type SaveData } from './save';

/** What the night after the title (or "again") is: the plain night, the yard, or today's. */
export type NightPlan =
  { mode: 'night' } | { mode: 'practice'; yard: YardSetup } | { mode: 'daily'; date: string };

/** The daily night's lines for the end screen. */
export interface DailyEnd {
  date: string;
  rule: NightRuleId;
  /** The first daily night played on this date (nothing to beat). */
  first: boolean;
  /** It beat this date's earlier best. */
  beaten: boolean;
  /** This date's best, after this night. */
  best: DailyBest;
  /** Days in a row, this one included. */
  streak: number;
}

export type SceneName = 'title' | 'night' | 'end' | 'codex';

/** What the end scene shows. */
export interface EndInfo {
  result: RunResult;
  /** The bests after this night was recorded. */
  best: BestNight;
  /** The bests as they stood before this night (absent from older callers). */
  prev?: BestNight;
  /** Which bests this night beat (empty on a first night). */
  newBests: ('time' | 'level' | 'kills')[];
  seed: number;
  /** The player gave the night up from the pause menu. */
  gaveUp: boolean;
  /** What the night paid into the Ossuary, and what is now in hand. */
  remembrance: { earned: number; total: number; lines: RemembranceLine[] };
  /** How many codex entries this night added (the end screen's quiet line). */
  codexNew: number;
  /** Which kind of night it was (left out: the plain night). Practice records nothing. */
  mode?: RunMode;
  /** The daily night's record, when `mode` is `'daily'`. */
  daily?: DailyEnd;
}

export interface FlowScenes<S> {
  /** `choose`: open straight on the class choice (from the end's "Choose class"). */
  title(opts?: { choose?: boolean }): S;
  /** `classId`: who walks it. `run`: the mode's extra options for `createRun` (left out on a plain night). */
  night(opts: {
    seed: number;
    classId: ClassId;
    unlocks: RunUnlocks;
    run?: Partial<RunOptions>;
  }): S;
  end(info: EndInfo): S;
  /** The codex, opened from the title. */
  codex(): S;
}

/** The slice of the engine's `SceneStack` the flow drives. */
export interface FlowStack<S> {
  clear(): void;
  push(scene: S): void;
}

/** The slice of the save store the flow writes. */
export interface FlowSave {
  get(): SaveData;
  update(fn: (draft: SaveData) => SaveData | undefined): boolean;
  flush(): boolean;
}

export interface FlowOptions {
  /** Make every held input read inactive until it is let go (`game/input.ts` `latchHeld`). */
  latch(): void;
  /** A fresh seed for a new night. Default: from the clock. */
  newSeed?(): number;
}

export class Flow<S> {
  private current: SceneName | null = null;
  private seedNow: number | null = null;
  private plan: NightPlan = { mode: 'night' };
  private readonly listeners = new Set<(state: SceneName) => void>();

  constructor(
    private readonly stack: FlowStack<S>,
    private readonly save: FlowSave,
    private readonly scenes: FlowScenes<S>,
    private readonly opts: FlowOptions,
  ) {}

  /** The scene the flow last opened (a pause on top does not change it). */
  get state(): SceneName | null {
    return this.current;
  }

  /** The seed of the night in play or just ended. */
  get seed(): number | null {
    return this.seedNow;
  }

  onChange(fn: (state: SceneName) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** The title. */
  toTitle(): void {
    this.go('title', this.scenes.title());
  }

  /** The class choice for the next night (the title, opened on it). */
  toClasses(): void {
    this.go('title', this.scenes.title({ choose: true }));
  }

  /** The codex, from the title (from pause it is a scene on top of the night: the shell's). */
  toCodex(): void {
    this.go('codex', this.scenes.codex());
  }

  /** The kind of night in play or just ended. */
  get mode(): RunMode {
    return this.plan.mode;
  }

  /** A new night. `seed` defaults to a fresh one. */
  begin(seed?: number): void {
    this.plan = { mode: 'night' };
    const s = seed ?? this.opts.newSeed?.() ?? freshSeed();
    this.seedNow = s;
    const data = this.save.get();
    const classId = data.settings.heroClass;
    // What the Ossuary holds goes with every night (an empty object when it holds nothing).
    const unlocks = unlocksFor(data.ossuary);
    this.go('night', this.scenes.night({ seed: s, classId, unlocks }));
  }

  /** The class choice was made: remember it, then begin the night as that class. */
  beginAs(classId: ClassId, seed?: number): void {
    this.save.update((d) => {
      d.settings.heroClass = classId;
      return d;
    });
    this.begin(seed);
  }

  /** The practice yard as set up: nothing the Ossuary holds goes with it, and nothing is kept. */
  practice(yard: YardSetup, seed?: number): void {
    this.plan = { mode: 'practice', yard };
    const s = seed ?? this.opts.newSeed?.() ?? freshSeed();
    this.seedNow = s;
    const classId = this.save.get().settings.heroClass;
    this.go(
      'night',
      this.scenes.night({ seed: s, classId, unlocks: {}, run: { mode: 'practice', yard } }),
    );
  }

  /**
   * The daily night for `date` (`YYYY-MM-DD`): its seed, starting skill and rule are the same for
   * everyone. The Ossuary sends nothing else, so every player starts alike.
   */
  daily(date: string): void {
    this.plan = { mode: 'daily', date };
    const d = dailyFor(date);
    this.seedNow = d.seed;
    this.go(
      'night',
      this.scenes.night({
        seed: d.seed,
        // The class picked last walks the daily night too: the seed, skill and rule are shared.
        classId: this.save.get().settings.heroClass,
        unlocks: { startSkill: d.skill },
        run: { mode: 'daily', rule: d.rule },
      }),
    );
  }

  /** Another night straight away: the same kind (a fresh seed, or the same daily night). */
  again(): void {
    const p = this.plan;
    if (p.mode === 'practice') this.practice(p.yard);
    else if (p.mode === 'daily') this.daily(p.date);
    else this.begin();
  }

  /** The night is over (death, or leaving at dawn): record it, then show the end. */
  end(result: RunResult, gaveUp = false): void {
    const before = this.save.get();
    const p = this.plan;
    if (p.mode === 'practice') {
      // The practice yard keeps nothing: no remembrance, no codex, no records.
      this.go(
        'end',
        this.scenes.end({
          result,
          best: before.best,
          prev: before.best,
          newBests: [],
          seed: this.seedNow ?? 0,
          gaveUp,
          remembrance: { earned: 0, total: before.ossuary.remembrance, lines: [] },
          codexNew: 0,
          mode: 'practice',
        }),
      );
      return;
    }
    const prev = before.best;
    const r = recordNight(prev, result);
    const paid = afterNight(before.ossuary, result);
    const c = recordCodex(before.codex, result, r.best.nights);
    const day = p.mode === 'daily' ? recordDaily(before.daily, p.date, result) : null;
    this.save.update((d) => {
      d.best = r.best;
      d.ossuary = paid.state;
      d.codex = c.codex;
      if (day) d.daily = day.daily;
      return d;
    });
    const info: EndInfo = {
      result,
      best: r.best,
      prev,
      newBests: r.newBests,
      seed: this.seedNow ?? 0,
      gaveUp,
      remembrance: {
        earned: paid.earned,
        total: paid.state.remembrance,
        lines: paid.lines,
      },
      codexNew: c.fresh.length,
    };
    if (p.mode === 'daily' && day) {
      info.mode = 'daily';
      info.daily = {
        date: p.date,
        rule: dailyFor(p.date).rule,
        first: day.first,
        beaten: day.beaten,
        best: day.best,
        streak: day.daily.streak,
      };
    }
    this.go('end', this.scenes.end(info));
  }

  /** Write anything pending now (tab hidden, page closing). */
  commit(): void {
    this.save.flush();
  }

  private go(name: SceneName, scene: S): void {
    this.stack.clear();
    this.current = name;
    this.opts.latch();
    this.stack.push(scene);
    this.save.flush();
    for (const fn of this.listeners) fn(name);
  }
}

/** A seed from the clock: a positive 31-bit integer. */
export function freshSeed(): number {
  return ((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0) % 0x7fffffff || 1;
}

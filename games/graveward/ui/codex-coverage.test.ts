/**
 * The book must keep up with the game. Every list here is read from the rules and content
 * themselves (the type unions from `rules/types.ts` as text), so a new kind of the dead, a new
 * blow, warning, shrine, skill, chain, keepsake, gear piece, rite, union, vow, class or daily rule
 * fails this file until it has its words in the codex and in the end report.
 */
import { describe, expect, it } from 'vitest';
import { CLASS_ORDER, CLASSES } from '../content/classes';
import {
  ATTACK_WORDS,
  attackWords,
  DEAD_ATTACKS,
  DEAD_LORE,
  GROUND_SIGNS,
  HAZARDS,
  PLACES,
  SIGN_NAME,
  STATE_LORE,
} from '../content/codex';
import { NIGHT_RULES, PLAIN_FIRST_KNIGHT } from '../content/daily';
import { GEAR, GEAR_IDS, pct } from '../content/gear';
import { KEEPSAKES } from '../content/keepsakes';
import { RITES } from '../content/rites';
import { CHAINS, SKILLS } from '../content/skills';
import { seededSave } from '../game/codex-seed';
import { NIGHT } from '../rules/director';
import { createRun, deathText } from '../rules/run';
import { SHRINE_PLACES } from '../rules/shrines';
import { ATTACKS } from '../rules/tally';
import {
  ENEMY_KINDS,
  type EnemyKind,
  type HurtAttack,
  type RunResult,
  type StateId,
} from '../rules/types';
import TYPES from '../rules/types.ts?raw';
import {
  attackDamage,
  classFacts,
  codexIndex,
  deadFacts,
  hazardFacts,
  MODE_IDS,
  modeFacts,
  PLACE_IDS,
  placeFacts,
  STATE_IDS,
  stateFacts,
} from './codex-model';
import { buildReport } from './report';

/** The string members of a union written in `rules/types.ts`, read as text. */
function union(pattern: RegExp): string[] {
  const m = TYPES.match(pattern);
  if (!m?.[1]) throw new Error(`union not found: ${pattern}`);
  return [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1]!);
}

const HURT = union(/export type HurtAttack =([^;]+);/) as HurtAttack[];
const SIGNS = union(/interface Telegraph \{[\s\S]*?kind:([^;]+);/);
const STATES = union(/export type StateId =([^;]+);/) as StateId[];
const CLASS_IDS = union(/export type ClassId =([^;]+);/);
const RULE_IDS = union(/export type NightRuleId =([^;]+);/);

/** Every entry key in every section of the book, with a full save. */
const BOOK = new Map(
  (['dead', 'skills', 'things', 'yard'] as const).flatMap((s) =>
    codexIndex(s, seededSave('all').codex).map((e) => [e.key, e] as const),
  ),
);
const inBook = (key: string) => expect(BOOK.has(key), `codex has no entry ${key}`).toBe(true);

const DIGIT = /\d/;
const words = (s: string | undefined, what: string) => {
  expect(s, what).toBeTruthy();
  expect(s!.trim().length, what).toBeGreaterThan(3);
};

describe('codex coverage: the dead and how they hurt you', () => {
  it('reads the unions it checks from the contract', () => {
    expect(HURT.length).toBeGreaterThan(5);
    expect(SIGNS).toContain('rise');
    expect(STATES).toHaveLength(4);
    expect(CLASS_IDS.length).toBeGreaterThan(1);
    expect(RULE_IDS.length).toBeGreaterThan(1);
  });

  it('has a page, lore, blows and a time of night for every kind of the dead', () => {
    for (const kind of ENEMY_KINDS) {
      inBook(`dead:${kind}`);
      const l = DEAD_LORE[kind];
      expect(l, kind).toBeTruthy();
      for (const line of [l.rank, l.lore, l.does, l.hurts, l.handle, ...Object.values(l.marks)]) {
        words(line, kind);
        expect(line, `${kind}: numbers come from the rules, not the lore`).not.toMatch(DIGIT);
      }
      const f = deadFacts(kind);
      expect(f.attacks.length, kind).toBeGreaterThan(0);
      expect(f.when, kind).not.toContain('does not know');
      expect(f.marks.length, kind).toBeGreaterThan(0);
    }
  });

  it('knows how hard every blow of every kind lands', () => {
    for (const kind of ENEMY_KINDS) {
      for (const a of DEAD_ATTACKS[kind]) {
        const d = attackDamage(kind, a.attack);
        expect(d, `${kind} ${a.attack} has no damage in the rules`).not.toBeNull();
        expect(d!).toBeGreaterThan(0);
        if (a.attack !== 'touch') words(a.warn, `${kind} ${a.attack} warning`);
      }
    }
  });

  it('names every blow in the book, the HUD, the death line and the report', () => {
    expect([...ATTACKS].sort()).toEqual([...HURT].sort());
    // The tally packs the blow into three bits.
    expect(ATTACKS.length).toBeLessThanOrEqual(8);
    for (const attack of HURT) {
      const w = ATTACK_WORDS[attack];
      expect(w, attack).toBeTruthy();
      words(w.one, attack);
      words(w.many, attack);
      if (attack !== 'touch') words(w.short, attack);
      const dealt =
        ENEMY_KINDS.some((k) => DEAD_ATTACKS[k].some((a) => a.attack === attack)) ||
        HAZARDS.some((h) => h.attack === attack);
      expect(dealt, `${attack} is in no page of the dead and no danger`).toBe(true);
    }
    for (const kind of ENEMY_KINDS) {
      for (const a of DEAD_ATTACKS[kind]) {
        const line = deathText(kind, a.attack);
        expect(line, `${kind} ${a.attack}`).not.toMatch(/undefined|\bnull\b/);
        expect(line.length).toBeGreaterThan(8);
        words(attackWords(kind, a.attack).one, `${kind} ${a.attack}`);
      }
    }
  });

  it('calls a lunge a lunge everywhere', () => {
    expect(deathText('wraith', 'charge')).toBe("A Wraith's lunge");
    expect(deathText('bell-eater', 'charge')).toBe("The Bell-Eater's charge");
    expect(attackWords('grave-knight', 'charge').short).toBe('Lunge');
  });

  it('draws every warning shape and names every danger', () => {
    for (const s of SIGNS) {
      words(GROUND_SIGNS[s as keyof typeof GROUND_SIGNS], `sign ${s}`);
      words(SIGN_NAME[s as keyof typeof SIGN_NAME], `sign name ${s}`);
    }
    expect(Object.keys(GROUND_SIGNS).sort()).toEqual([...SIGNS].sort());
    for (const h of HAZARDS) {
      inBook(`hazard:${h.id}`);
      const f = hazardFacts(h.id);
      expect(f.rows.map((r) => r.value).join(' '), h.id).not.toMatch(/NaN|undefined|Not tonight/);
    }
  });
});

describe('codex coverage: the build', () => {
  it('has a page for every skill, union and vow, with words for every state it uses', () => {
    for (const [id, s] of Object.entries(SKILLS)) {
      const key = s.special ? [`union:${id}`, `vow:${id}`].find((k) => BOOK.has(k)) : `skill:${id}`;
      expect(key && BOOK.has(key), `codex has no page for ${id}`).toBe(true);
      words(s.blurb, id);
      for (const st of s.uses) words(s.useText[st], `${id} using ${st}`);
    }
  });

  it('has a page for every chain, keepsake, gear piece and rite', () => {
    for (const c of CHAINS) inBook(`chain:${c.id}`);
    for (const [id, k] of Object.entries(KEEPSAKES)) {
      inBook(`keepsake:${id}`);
      words(k.blurb, id);
      for (const r of k.ranks) words(r, `${id} rank`);
    }
    for (const id of GEAR_IDS) {
      inBook(`gear:${id}`);
      words(GEAR[id].text, id);
    }
    for (const [id, r] of Object.entries(RITES)) {
      inBook(`rite:${id}`);
      words(r.rule, id);
      words(r.detail, id);
    }
  });
});

/** Every number a line of copy says, as a value: "35%" is 0.35, "twice" is 2, "a third" is 1/3. */
function saidNumbers(line: string): number[] {
  const WORD: Record<string, number> = {
    twice: 2,
    half: 0.5,
    fifth: 0.2,
    third: 1 / 3,
    quarter: 0.25,
    'three quarters': 0.75,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  const out: number[] = [];
  const re =
    /(\d+):(\d\d)|(\d+(?:\.\d+)?)(%?)|\b(three quarters|twice|half|third|quarter|fifth|two|three|four|five|six|seven|eight|nine|ten)\b/g;
  for (const m of line.matchAll(re)) {
    if (m[1]) out.push(Number(m[1]) * 60 + Number(m[2]));
    else if (m[3]) out.push(Number(m[3]) / (m[4] ? 100 : 1));
    else out.push(WORD[m[5]!]!);
  }
  return out;
}

describe('codex coverage: gear copy reads its own numbers', () => {
  it('says no number its params and mods do not hold', () => {
    for (const id of GEAR_IDS) {
      const g = GEAR[id];
      const v = [...Object.values(g.params), ...Object.values(g.mods)].filter(
        (x): x is number => typeof x === 'number',
      );
      const can = new Set<number>();
      for (const a of v) {
        for (const c of [a, a - 1, 1 - a]) can.add(c);
        for (const b of v) can.add(a * b);
      }
      for (const line of [g.text, g.cost ?? '']) {
        for (const n of saidNumbers(line)) {
          const ok = [...can].some((c) => Math.abs(c - n) <= 0.011 * Math.max(1, Math.abs(n)));
          expect(ok, `${id} says ${n} ("${line}") but its data does not hold it`).toBe(true);
        }
      }
    }
  });

  it('rewrites its words when the numbers change', () => {
    expect(GEAR['headsmans-axe'].cost).toBe(
      `Your skills come round ${pct(GEAR['headsmans-axe'].mods.cooldown! - 1)} slower.`,
    );
    expect(
      GEAR['mourning-plate'].text.startsWith(
        `${pct(GEAR['mourning-plate'].mods.maxLife! - 1)} more life.`,
      ),
    ).toBe(true);
    expect(saidNumbers('It swings 35% slower, twice, a third, three quarters')).toEqual([
      0.35,
      2,
      1 / 3,
      0.75,
    ]);
  });
});

describe('codex coverage: daily rules read their own numbers', () => {
  it('says no number its params do not hold', () => {
    for (const r of Object.values(NIGHT_RULES)) {
      const v = Object.values(r.params).filter((x): x is number => typeof x === 'number');
      const can = new Set<number>([PLAIN_FIRST_KNIGHT]);
      for (const a of v) for (const c of [a, a - 1, 1 - a]) can.add(c);
      for (const n of saidNumbers(r.text)) {
        const ok = [...can].some((c) => Math.abs(c - n) <= 0.011 * Math.max(1, Math.abs(n)));
        expect(ok, `${r.id} says ${n} ("${r.text}") but its data does not hold it`).toBe(true);
      }
    }
  });

  it('measures the early knight from the plain night', () => {
    expect(PLAIN_FIRST_KNIGHT).toBe(NIGHT.firstElite);
    expect(NIGHT_RULES['early-knight'].text).toBe(
      'The first Grave Knight rises at 1:30, not 2:30.',
    );
    expect(NIGHT_RULES['quick-dead'].text).toBe('The common dead walk a fifth faster all night.');
    expect(saidNumbers('rises at 1:30, a fifth')).toEqual([90, 0.2]);
  });
});

describe('codex coverage: the yard', () => {
  it('explains the four marks, each with who leaves and who uses it', () => {
    for (const st of STATES) {
      inBook(`state:${st}`);
      words(STATE_LORE[st], st);
      const f = stateFacts(st);
      expect(f.leftBy.length, `${st} is left by no skill`).toBeGreaterThan(0);
      for (const l of f.list) words(l.text, `${st} ${l.name}`);
    }
    expect([...STATE_IDS].sort()).toEqual([...STATES].sort());
  });

  it('has a place for every shrine in the yard, with its numbers', () => {
    for (const kind of new Set(SHRINE_PLACES.map((s) => s.kind))) {
      expect(PLACES[kind], `no place page for ${kind}`).toBeTruthy();
      inBook(`place:${kind}`);
    }
    for (const id of PLACE_IDS) {
      const f = placeFacts(id);
      expect(f.rows.length, id).toBeGreaterThan(0);
      for (const r of f.rows) expect(r.value, id).not.toMatch(/NaN|undefined/);
    }
  });

  it('has a page for every class and every daily rule', () => {
    expect([...CLASS_ORDER].sort()).toEqual([...CLASS_IDS].sort());
    for (const id of CLASS_ORDER) {
      inBook(`class:${id}`);
      const f = classFacts(id);
      words(CLASSES[id].passive.text, id);
      expect(f.rows.map((r) => r.value).join(' '), id).not.toMatch(/NaN|undefined/);
    }
    const daily = modeFacts('daily').list.map((l) => l.name);
    for (const id of RULE_IDS) {
      const r = NIGHT_RULES[id as keyof typeof NIGHT_RULES];
      expect(r, id).toBeTruthy();
      expect(daily).toContain(r.name);
    }
    for (const id of MODE_IDS) inBook(`mode:${id}`);
  });
});

describe('codex coverage: the end report', () => {
  // A few seconds of a night, then a death by each blow written onto its result.
  const run = createRun({ seed: 'coverage', classId: 'warden' });
  for (let i = 0; i < 120; i++) run.step({ moveX: 0, moveZ: 0 }, 1 / 60);
  const base = run.result!();

  function diedBy(by: EnemyKind, attack: HurtAttack, elite: boolean): RunResult {
    return {
      ...base,
      death: {
        by,
        attack,
        text: deathText(by, attack),
        detail: {
          elite,
          x: 0,
          z: 0,
          fence01: 0.5,
          near: 3,
          nearReach: 2,
          onScreen: 10,
          lifeFrom: 60,
          lifeMax: 100,
          fallSeconds: 2,
          lookback: 5,
          sources: [
            { by, attack, elite, hits: 2, amount: 40 },
            { by, attack, elite, hits: 1, amount: 20 },
          ],
        },
      },
    };
  }

  it('words every death by every blow of every kind, in the cause and the blows', () => {
    for (const kind of ENEMY_KINDS) {
      for (const a of DEAD_ATTACKS[kind]) {
        const w = attackWords(kind, a.attack);
        for (const elite of [false, true]) {
          const m = buildReport(diedBy(kind, a.attack, elite));
          const what = `${kind} ${a.attack}${elite ? ' elite' : ''}`;
          expect(m.cause, what).not.toMatch(/undefined|NaN|null/);
          // "Hands from the earth killed you": the earth is the yard's, said in the plural.
          const cause = m.cause.toLowerCase();
          expect(cause.includes(w.one) || cause.includes(w.many), `${what}: ${cause}`).toBe(true);
          expect(m.blows[0]!.what, what).toContain(w.many);
          expect(m.blows[1]!.what, what).toContain(w.one);
        }
      }
    }
  });
});

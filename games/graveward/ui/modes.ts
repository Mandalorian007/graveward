/**
 * The two setup screens beside "Begin the night": the practice yard (pick a build and a minute of
 * the night, learn a skill or a union, keep nothing) and the daily night (one night for everyone
 * on a date: its starting skill and its one rule). Both open over the title like the Ossuary.
 *
 * Every pick is a slider or a box from the settings sheet, so a pad's stick, the arrow keys and a
 * finger all work them the same way; the line under the picks says what the focused one does.
 * Gold means "yours" (today's best, the picks you have set), as everywhere. No state colour.
 */
import { CLASSES } from '../content/classes';
import { NIGHT_RULES } from '../content/daily';
import { GEAR, GEAR_SLOTS, SLOT_NAME } from '../content/gear';
import {
  DEALT_KEEPSAKES,
  KEEPSAKE_MAX_RANK,
  KEEPSAKE_SLOTS,
  KEEPSAKES,
} from '../content/keepsakes';
import { DEALT_RITES, RITES } from '../content/rites';
import { DEALT_SKILLS, maxRank, SKILLS, UNION_PARTS, VOWS } from '../content/skills';
import { SKILL_SLOTS } from '../rules/build';
import type { DailyNight } from '../rules/daily';
import type {
  ClassId,
  GearId,
  GearSlot,
  KeepsakeId,
  OwnedSkill,
  RiteId,
  SkillId,
  YardSetup,
} from '../rules/types';
import { gearLine } from './copy';
import { el } from './dom';
import { gearGlyph, gearItemGlyph, keepsakeGlyph, riteGlyph, skillGlyph } from './glyphs';
import { type PanelCtx, showPanel } from './index';
import type { PanelView } from './panels';
import { play } from './shared';
import { ensureUiStyles } from './style';

// ------------------------------------------------------------------ the yard's picks (pure) ----

/** What the practice yard's sheet holds. Skill level: 0 off, 1..5 ranks, 6 Oath, 7 Awakened. */
export interface YardPicks {
  skills: Partial<Record<SkillId, number>>;
  keepsakes: Partial<Record<KeepsakeId, number>>;
  gear: Partial<Record<GearSlot, GearId>>;
  rites: RiteId[];
  /** Minute of the night to start at, 0..9. */
  minute: number;
  cantDie: boolean;
  cards: boolean;
  /** The vow in its own slot (none when absent). */
  vow?: SkillId;
}

export const defaultYardPicks = (): YardPicks => ({
  skills: { [DEALT_SKILLS[0]!]: 1 },
  keepsakes: {},
  gear: {},
  rites: [],
  minute: 0,
  cantDie: true,
  cards: false,
});

/** The highest level a skill's slider goes to: its ranks, then its Oath and Awakened Oath. */
export function skillTop(id: SkillId): number {
  const top = maxRank(id);
  return top === 6 && SKILLS[id].awakened ? 7 : top;
}

const skillsOn = (p: YardPicks) => DEALT_SKILLS.filter((id) => (p.skills[id] ?? 0) > 0);
const keepsakesOn = (p: YardPicks) => DEALT_KEEPSAKES.filter((id) => (p.keepsakes[id] ?? 0) > 0);

/**
 * Sets one pick and keeps the sheet true to the rules: at most six skills and four keepsakes; an
 * Awakened Oath brings the keepsake it needs. Returns false when the pick does not fit.
 */
export function setYardPick(
  p: YardPicks,
  kind: 'skill' | 'keepsake',
  id: SkillId | KeepsakeId,
  level: number,
): boolean {
  if (kind === 'skill') {
    const sid = id as SkillId;
    const was = p.skills[sid] ?? 0;
    if (level > 0 && was === 0 && skillsOn(p).length >= SKILL_SLOTS) return false;
    const v = Math.max(0, Math.min(skillTop(sid), Math.round(level)));
    if (v === 7) {
      const needs = SKILLS[sid].awakened!.needs;
      if ((p.keepsakes[needs] ?? 0) === 0) {
        if (keepsakesOn(p).length >= KEEPSAKE_SLOTS) return false;
        p.keepsakes[needs] = 1;
      }
    }
    if (v === 0) delete p.skills[sid];
    else p.skills[sid] = v;
    return true;
  }
  const kid = id as KeepsakeId;
  const was = p.keepsakes[kid] ?? 0;
  if (level > 0 && was === 0 && keepsakesOn(p).length >= KEEPSAKE_SLOTS) return false;
  const v = Math.max(0, Math.min(KEEPSAKE_MAX_RANK, Math.round(level)));
  // An Awakened Oath keeps the keepsake it needs.
  if (v === 0) {
    for (const s of DEALT_SKILLS) {
      if ((p.skills[s] ?? 0) === 7 && SKILLS[s].awakened?.needs === kid) return false;
    }
    delete p.keepsakes[kid];
  } else p.keepsakes[kid] = v;
  return true;
}

/** The yard the rules play (`RunOptions.yard`). */
export function yardFrom(p: YardPicks): YardSetup {
  const skills: OwnedSkill[] = [];
  for (const id of skillsOn(p).slice(0, SKILL_SLOTS)) {
    const v = Math.min(skillTop(id), p.skills[id]!);
    const oath = v >= 7 ? 'awakened' : v === 6 ? 'oath' : null;
    skills.push({ id, rank: Math.min(v, 6) as OwnedSkill['rank'], oath, endless: 0 });
  }
  // The vow sits in its own slot, kept last.
  if (p.vow) skills.push({ id: p.vow, rank: 1, oath: null, endless: 0 });
  return {
    build: {
      skills,
      keepsakes: keepsakesOn(p)
        .slice(0, KEEPSAKE_SLOTS)
        .map((id) => ({ id, rank: p.keepsakes[id]! as 1 | 2 | 3 })),
      gear: { ...p.gear },
      rites: DEALT_RITES.filter((r) => p.rites.includes(r)),
    },
    startAt: Math.max(0, Math.min(9, Math.round(p.minute))) * 60,
    cantDie: p.cantDie,
    cards: p.cards,
  };
}

/** What a skill at a slider level is, in a few words. */
export function skillLevelName(id: SkillId, v: number): string {
  if (v <= 0) return 'Off';
  if (v === 6) return `Oath: ${SKILLS[id].oath?.name ?? 'Rank 6'}`;
  if (v >= 7) return `Awakened: ${SKILLS[id].awakened?.name ?? ''}`;
  return `Rank ${v}`;
}

/** What a skill at a slider level does (the sheet's detail line). */
export function skillLevelText(id: SkillId, v: number): string {
  const s = SKILLS[id];
  if (v <= 0) return `${s.blurb} Not taken.`;
  if (v === 1) return s.blurb;
  if (v <= 5) return s.ranks[v - 2] ?? s.blurb;
  if (v === 6) return s.oath ? `${s.oath.name}: ${s.oath.text}` : s.blurb;
  const a = s.awakened;
  return a
    ? `${a.name}: ${a.text} Needs ${KEEPSAKES[a.needs].name}, which comes with it.`
    : s.blurb;
}

/** The unions whose halves both hold their Oaths: each comes to you as the night opens. */
export function yardUnions(p: YardPicks): SkillId[] {
  const out: SkillId[] = [];
  for (const [u, parts] of Object.entries(UNION_PARTS)) {
    if (parts && (p.skills[parts[0]] ?? 0) >= 6 && (p.skills[parts[1]] ?? 0) >= 6) {
      out.push(u as SkillId);
    }
  }
  return out;
}

/** True when some union's halves both hold their Oaths. */
export function yardHasUnion(p: YardPicks): boolean {
  return yardUnions(p).length > 0;
}

/** The yard sheet's line about the unions on their way, or nothing. */
export function yardUnionNote(p: YardPicks): string {
  return yardUnions(p)
    .map((u) => {
      const [a, b] = UNION_PARTS[u]!;
      return `${SKILLS[a].name} and ${SKILLS[b].name} hold their Oaths: their union, ${SKILLS[u].name}, comes to you as the night opens.`;
    })
    .join(' ');
}

// ---------------------------------------------------------------------------- the look ----

const STYLE_ID = 'gw-modes-style';

/** The two sheets' own rules, beside the UI's shared sheet. */
const CSS = `
.tc-panel.gw-stack-panel:has(.gw-panel[data-panel="yard"]),
.tc-panel.gw-stack-panel:has(.gw-panel[data-panel="daily"]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%; }
.gw-panel[data-panel="yard"], .gw-panel[data-panel="daily"] { width: 100%; height: 100%; padding: 0; gap: 0; align-items: stretch;
  background: radial-gradient(120% 70% at 50% -10%, #23262d 0%, #0d0f13 55%, #050608 100%), #07080a; }
.gw-mode { display: flex; flex-direction: column; gap: calc(10 * var(--gw-u)); width: 100%; height: 100%; min-height: 0;
  max-width: calc(1240 * var(--gw-u)); margin: 0 auto; box-sizing: border-box; padding: calc(18 * var(--gw-u)) calc(22 * var(--gw-u)) calc(12 * var(--gw-u)); }
.gw-mode-head { display: flex; flex-direction: column; gap: calc(4 * var(--gw-u)); border-bottom: 1px solid var(--gw-line); padding-bottom: calc(10 * var(--gw-u)); }
.gw-mode-head .gw-dusk-kicker { justify-content: flex-start; text-indent: 0; }
.gw-mode-head .gw-dusk-kicker::before { display: none; }
.gw-mode-head .gw-banner { color: var(--gw-bone); margin: 0; font-size: max(24px, calc(44 * var(--gw-u))); letter-spacing: .2em; text-align: left; animation: none; }
.gw-mode-keep { margin: 0; font: 600 var(--gw-t-m) var(--gw-body); color: var(--gw-bone); }
.gw-mode-body { flex: 1; min-height: 0; overflow-y: auto; display: grid; gap: calc(18 * var(--gw-u)); padding: 3px calc(6 * var(--gw-u)) 3px 3px;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) minmax(0, 1fr); align-content: start; }
.gw-mode-col { display: flex; flex-direction: column; gap: calc(4 * var(--gw-u)); min-width: 0; }
.gw-mode-col .gw-section { text-align: left; margin: calc(6 * var(--gw-u)) 0 calc(2 * var(--gw-u)); }
.gw-mode .gw-field { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: calc(8 * var(--gw-u));
  padding: 2px calc(6 * var(--gw-u)); border-radius: 5px; min-height: max(34px, calc(36 * var(--gw-u))); }
.gw-mode .gw-field > i { display: grid; place-items: center; width: max(18px, calc(24 * var(--gw-u))); height: max(18px, calc(24 * var(--gw-u))); color: #8d8a82; }
.gw-mode .gw-field > i svg { width: 100%; height: 100%; }
.gw-mode .gw-field label { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-parch); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-mode .gw-field output { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-muted); min-width: 0; text-align: right; white-space: nowrap; }
.gw-mode .gw-field input[type="range"] { width: max(90px, calc(130 * var(--gw-u))); margin: 0; }
.gw-mode .gw-field .gw-pick { display: flex; align-items: center; gap: calc(8 * var(--gw-u)); justify-content: flex-end; grid-column: 3; grid-row: 1; }
.gw-mode .gw-field > i { grid-column: 1; grid-row: 1; }
.gw-mode .gw-field > label { grid-column: 2; grid-row: 1; }
.gw-mode .gw-field[data-on] > i { color: var(--gw-gold); }
.gw-mode .gw-field[data-on] label, .gw-mode .gw-field[data-on] output { color: var(--gw-bone); }
.gw-mode .gw-field:focus-within { background: #ffffff0b; }
.gw-mode-detail { border: 1px solid var(--gw-bronze-dim); border-radius: 6px; background: linear-gradient(180deg, #161a21f2, #0c0e12f5);
  padding: calc(10 * var(--gw-u)) calc(14 * var(--gw-u)); display: flex; flex-direction: column; gap: calc(4 * var(--gw-u)); min-height: calc(58 * var(--gw-u)); flex: none; }
.gw-mode-detail b { font: 700 var(--gw-t-m) var(--gw-display); letter-spacing: .05em; color: var(--gw-bone); }
.gw-mode-detail p { margin: 0; font-size: var(--gw-t-s); color: var(--gw-parch); line-height: 1.3; }
.gw-mode-detail p[data-note] { color: var(--gw-gold); }
.gw-mode-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: calc(10 * var(--gw-u));
  border-top: 1px solid var(--gw-line); padding-top: calc(10 * var(--gw-u)); }
.gw-mode-foot .gw-hint { text-align: left; margin: 0; }
.gw-mode-foot .gw-actions { margin: 0; }
/* The daily night has little to say: one centred block, not a sheet stretched to the corners. */
.gw-panel[data-panel="daily"] { justify-content: center; }
.gw-panel[data-panel="daily"] .gw-mode { height: auto; max-height: 100%; max-width: max(320px, calc(860 * var(--gw-u)));
  gap: calc(16 * var(--gw-u)); padding-top: calc(24 * var(--gw-u)); padding-bottom: calc(24 * var(--gw-u)); }
.gw-panel[data-panel="daily"] .gw-mode-body { flex: 0 1 auto; gap: calc(14 * var(--gw-u)); }
.gw-panel[data-panel="daily"] .gw-mode-head { align-items: center; text-align: center; }
.gw-panel[data-panel="daily"] .gw-mode-head .gw-dusk-kicker { justify-content: center; text-indent: .42em; }
.gw-panel[data-panel="daily"] .gw-mode-head .gw-dusk-kicker::before { display: block; }
.gw-panel[data-panel="daily"] .gw-mode-head .gw-banner { text-align: center; text-indent: .2em; }
.gw-panel[data-panel="daily"] .gw-mode-foot .gw-actions { margin-left: auto; }
.gw-panel[data-panel="daily"] .gw-daily-best, .gw-panel[data-panel="daily"] .gw-daily-note { justify-content: center; text-align: center; }
.gw-daily-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(16 * var(--gw-u)); align-content: start; }
.gw-daily-card { border: 1px solid var(--gw-bronze-dim); border-radius: 6px; background: linear-gradient(180deg, #161a21f2, #0c0e12f5);
  padding: calc(16 * var(--gw-u)) calc(18 * var(--gw-u)); display: flex; flex-direction: column; gap: calc(6 * var(--gw-u)); }
.gw-daily-card small { font: 700 var(--gw-t-xs) var(--gw-body); letter-spacing: .14em; text-transform: uppercase; color: var(--gw-muted); }
.gw-daily-card h3 { margin: 0; display: flex; align-items: center; gap: calc(10 * var(--gw-u)); font: 700 var(--gw-t-l) var(--gw-display); letter-spacing: .05em; color: var(--gw-bone); }
.gw-daily-card h3 svg { width: max(22px, calc(32 * var(--gw-u))); height: max(22px, calc(32 * var(--gw-u))); flex: none; }
.gw-daily-card p { margin: 0; font-size: var(--gw-t-m); color: var(--gw-parch); line-height: 1.35; }
.gw-daily-card .gw-daily-who { margin-top: auto; padding-top: calc(6 * var(--gw-u)); border-top: 1px solid var(--gw-line); font-size: var(--gw-t-s); color: var(--gw-bone); }
.gw-daily-note { grid-column: 1 / -1; margin: 0; font-size: var(--gw-t-s); color: var(--gw-muted); line-height: 1.35; }
.gw-daily-best { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: calc(8 * var(--gw-u)) calc(24 * var(--gw-u)); font: 600 var(--gw-t-m) var(--gw-body); color: var(--gw-parch); }
.gw-daily-best b { color: var(--gw-gold); font-weight: 700; }
@media (max-width: 1000px) { .gw-mode-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
@media (max-width: 760px), (max-height: 520px) {
  .gw-mode { padding: 8px 10px 6px; gap: 6px; }
  .gw-mode-head { padding-bottom: 4px; gap: 2px; }
  .gw-mode-head .gw-dusk-kicker { font-size: 11px; }
  .gw-mode-head .gw-banner { font-size: 22px; }
  .gw-mode-keep { font-size: 13px; }
  .gw-mode-detail { min-height: 0; padding: 6px 10px; }
  .gw-mode-foot { padding-top: 6px; }
  .gw-mode-foot .gw-hint { display: none; }
  .gw-daily-card { padding: 10px 12px; }
}
@media (max-width: 760px) {
  .gw-mode-body { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .gw-daily-cards { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .gw-mode .gw-field input[type="range"] { width: 120px; }
  .gw-mode-foot .gw-actions { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
}
`;

function ensureStyles(doc: Document): void {
  ensureUiStyles(doc);
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.append(style);
}

function btn(doc: Document, label: string, onClick: () => void, primary = false) {
  const b = el(doc, 'button', 'gw-btn', label);
  b.type = 'button';
  if (primary) b.dataset.primary = '';
  b.addEventListener('click', onClick);
  return b;
}

function head(doc: Document, kicker: string, title: string, keep: string): HTMLElement {
  const h = el(doc, 'div', 'gw-mode-head');
  h.append(el(doc, 'div', 'gw-dusk-kicker', kicker));
  h.append(el(doc, 'h2', 'gw-banner', title));
  const k = el(doc, 'p', 'gw-mode-keep', keep);
  k.dataset.keep = '';
  h.append(k);
  return h;
}

/** A hint in the three voices (keys, pad, finger), as the other sheets say it. */
function hint(doc: Document, keys: string, pad: string, touch: string): HTMLElement {
  const p = el(doc, 'p', 'gw-hint');
  p.append(
    el(doc, 'span', 'gw-for-keys', keys),
    el(doc, 'span', 'gw-for-pad', pad),
    el(doc, 'span', 'gw-for-touch', touch),
  );
  return p;
}

const clockMin = (m: number) => `${m}:00`;

// ---------------------------------------------------------------------- the practice yard ----

export interface YardPanelOptions {
  picks: YardPicks;
  onBegin(picks: YardPicks): void;
  onBack(): void;
  doc?: Document;
}

export function yardPanel(o: YardPanelOptions): PanelView {
  const doc = o.doc ?? document;
  ensureStyles(doc);
  const p = o.picks;
  const root = el(doc, 'div', 'gw-root gw-panel');
  root.dataset.panel = 'yard';
  const page = el(doc, 'div', 'gw-mode');
  root.append(page);
  page.append(
    head(
      doc,
      'Learn a skill or a union',
      'Practice yard',
      'Nothing is kept here: no remembrance, no codex, no records.',
    ),
  );
  const body = el(doc, 'div', 'gw-mode-body');
  page.append(body);
  const col = (title: string) => {
    const c = el(doc, 'div', 'gw-mode-col');
    c.append(el(doc, 'div', 'gw-section', title));
    body.append(c);
    return c;
  };

  // The line under the picks: what the focused one does.
  const detail = el(doc, 'div', 'gw-mode-detail');
  detail.setAttribute('aria-live', 'polite');
  const dName = el(doc, 'b');
  const dText = el(doc, 'p');
  const dNote = el(doc, 'p');
  dNote.dataset.note = '';
  detail.append(dName, dText, dNote);
  const say = (name: string, text: string) => {
    dName.textContent = name;
    dText.textContent = text;
  };
  const sayNote = (text: string) => {
    dNote.textContent = text;
    dNote.hidden = text === '';
  };

  /** Refreshers for every row, so a change in one (an Awakened Oath's keepsake) shows in all. */
  const rows: (() => void)[] = [];
  const refresh = () => {
    for (const r of rows) r();
    sayNote(yardUnionNote(p));
  };

  /** One row: glyph, name, a slider and what it is set to. */
  const slider = (
    parent: HTMLElement,
    key: string,
    glyph: SVGSVGElement | null,
    label: string,
    max: number,
    read: () => number,
    write: (v: number) => boolean,
    show: (v: number) => string,
    tell: (v: number) => [string, string],
  ) => {
    const row = el(doc, 'div', 'gw-field');
    row.dataset.pick = key;
    const id = `gw-yard-${key}`;
    const g = el(doc, 'i');
    if (glyph) g.append(glyph);
    const lab = el(doc, 'label', '', label);
    lab.htmlFor = id;
    const input = el(doc, 'input');
    input.type = 'range';
    input.id = id;
    input.min = '0';
    input.max = String(max);
    input.step = '1';
    const out = el(doc, 'output');
    out.htmlFor.add(id);
    const sync = () => {
      const v = read();
      input.value = String(v);
      input.style.setProperty('--p', `${(v / max) * 100}%`);
      out.textContent = show(v);
      input.setAttribute('aria-valuetext', show(v));
      if (v > 0) row.dataset.on = '';
      else delete row.dataset.on;
    };
    input.addEventListener('input', () => {
      const ok = write(Number(input.value));
      if (!ok) {
        sync();
        say(
          label,
          `No room: ${key.startsWith('skill') ? 'six skills' : 'four keepsakes'} at most. Turn one off first.`,
        );
        return;
      }
      refresh();
      const [n, t] = tell(read());
      say(n, t);
    });
    input.addEventListener('focus', () => {
      const [n, t] = tell(read());
      say(n, t);
    });
    const pick = el(doc, 'span', 'gw-pick');
    pick.append(out, input);
    row.append(g, lab, pick);
    parent.append(row);
    rows.push(sync);
    return input;
  };

  /** One box: glyph, name, on or off. */
  const box = (
    parent: HTMLElement,
    key: string,
    glyph: SVGSVGElement | null,
    label: string,
    read: () => boolean,
    write: (v: boolean) => void,
    tell: () => [string, string],
  ) => {
    const row = el(doc, 'div', 'gw-field');
    row.dataset.pick = key;
    const id = `gw-yard-${key}`;
    const g = el(doc, 'i');
    if (glyph) g.append(glyph);
    const lab = el(doc, 'label', '', label);
    lab.htmlFor = id;
    const input = el(doc, 'input');
    input.type = 'checkbox';
    input.id = id;
    const sync = () => {
      input.checked = read();
      if (input.checked) row.dataset.on = '';
      else delete row.dataset.on;
    };
    input.addEventListener('change', () => {
      write(input.checked);
      refresh();
      const [n, t] = tell();
      say(n, t);
    });
    input.addEventListener('focus', () => {
      const [n, t] = tell();
      say(n, t);
    });
    const pick = el(doc, 'span', 'gw-pick');
    pick.append(input);
    row.append(g, lab, pick);
    parent.append(row);
    rows.push(sync);
    return input;
  };

  // The night first: when it opens and how it treats you.
  const night = col('The night');
  const first = slider(
    night,
    'minute',
    null,
    'Start at',
    9,
    () => p.minute,
    (v) => {
      p.minute = v;
      return true;
    },
    clockMin,
    (v) => [
      `Start at ${clockMin(v)}`,
      v === 0
        ? 'The whole night from dusk. The Bell-Eater rises at 10:00.'
        : `The night as it is at ${clockMin(v)}: its crowd, its knights and its open graves. The Bell-Eater rises at 10:00.`,
    ],
  );
  box(
    night,
    'cant-die',
    null,
    "Can't die",
    () => p.cantDie,
    (v) => {
      p.cantDie = v;
    },
    () => [
      "Can't die",
      p.cantDie
        ? 'A blow that would end you leaves you standing, whole. The night goes on.'
        : 'Off: you fall as in a real night.',
    ],
  );
  box(
    night,
    'cards',
    null,
    'Level-up cards',
    () => p.cards,
    (v) => {
      p.cards = v;
    },
    () => [
      'Level-up cards',
      p.cards
        ? 'Shards level you up and deal cards, as in a real night.'
        : 'Off: shards do nothing and your build stays as you set it.',
    ],
  );
  for (const r of DEALT_RITES) {
    box(
      night,
      `rite-${r}`,
      riteGlyph(doc, r),
      RITES[r].name,
      () => p.rites.includes(r),
      (v) => {
        p.rites = v ? [...p.rites, r] : p.rites.filter((x) => x !== r);
      },
      () => [RITES[r].name, RITES[r].rule],
    );
  }

  // Skills.
  const skills = col('Skills (six at most)');
  for (const id of DEALT_SKILLS) {
    slider(
      skills,
      `skill-${id}`,
      skillGlyph(doc, id),
      SKILLS[id].name,
      skillTop(id),
      () => p.skills[id] ?? 0,
      (v) => setYardPick(p, 'skill', id, v),
      (v) => skillLevelName(id, v),
      (v) => [`${SKILLS[id].name}: ${skillLevelName(id, v)}`, skillLevelText(id, v)],
    );
  }

  // Keepsakes and gear.
  const carry = col('Keepsakes');
  for (const id of DEALT_KEEPSAKES) {
    slider(
      carry,
      `keepsake-${id}`,
      keepsakeGlyph(doc, id),
      KEEPSAKES[id].name,
      KEEPSAKE_MAX_RANK,
      () => p.keepsakes[id] ?? 0,
      (v) => setYardPick(p, 'keepsake', id, v),
      (v) => (v === 0 ? 'Off' : `Rank ${v}`),
      (v) => [
        KEEPSAKES[id].name,
        v === 0 ? `${KEEPSAKES[id].blurb} Not taken.` : KEEPSAKES[id].ranks[v - 1]!,
      ],
    );
  }
  carry.append(el(doc, 'div', 'gw-section', 'Vow'));
  slider(
    carry,
    'vow',
    skillGlyph(doc, p.vow ?? VOWS[0]!),
    'Vow',
    VOWS.length,
    () => (p.vow ? VOWS.indexOf(p.vow) + 1 : 0),
    (v) => {
      if (v === 0) delete p.vow;
      else p.vow = VOWS[v - 1]!;
      return true;
    },
    (v) => (v === 0 ? 'None' : SKILLS[VOWS[v - 1]!].name),
    (v) =>
      v === 0
        ? ['Vow', 'None. A vow is earned in a night and sits in its own slot.']
        : [SKILLS[VOWS[v - 1]!].name, SKILLS[VOWS[v - 1]!].blurb],
  );
  carry.append(el(doc, 'div', 'gw-section', 'Gear'));
  for (const slot of GEAR_SLOTS) {
    const items = Object.values(GEAR).filter((g) => g.slot === slot);
    // The row wears the chosen piece's own glyph, or the slot's while nothing is worn.
    const worn = () => {
      const id = p.gear[slot];
      return id ? gearItemGlyph(doc, id, slot) : gearGlyph(doc, slot);
    };
    slider(
      carry,
      `gear-${slot}`,
      worn(),
      SLOT_NAME[slot],
      items.length,
      () => {
        const at = items.findIndex((g) => g.id === p.gear[slot]);
        return at + 1;
      },
      (v) => {
        if (v === 0) delete p.gear[slot];
        else p.gear[slot] = items[v - 1]!.id;
        carry.querySelector(`[data-pick="gear-${slot}"] > i`)?.replaceChildren(worn());
        return true;
      },
      (v) => (v === 0 ? 'None' : items[v - 1]!.name),
      (v) =>
        v === 0
          ? [SLOT_NAME[slot], 'Nothing worn.']
          : [items[v - 1]!.name, gearLine(items[v - 1]!.id)],
    );
  }

  page.append(detail);
  const foot = el(doc, 'div', 'gw-mode-foot');
  foot.append(
    hint(
      doc,
      'Up and down pick a row, left and right set it. Enter begins, Esc goes back.',
      'The stick picks a row and sets it. A begins.',
      'Slide to set. Tap a box to turn it on.',
    ),
  );
  const actions = el(doc, 'div', 'gw-actions');
  const back = btn(doc, 'Back', () => o.onBack());
  back.dataset.action = 'back';
  const begin = btn(doc, 'Begin practice', () => o.onBegin(p), true);
  begin.dataset.action = 'begin';
  actions.append(back, begin);
  foot.append(actions);
  page.append(foot);

  refresh();
  say(
    'Practice yard',
    'Set your skills, keepsakes, gear and rites, then pick the minute to start at.',
  );
  return {
    element: root,
    focus: first,
    key(code) {
      if (code === 'Escape' || code === 'PadY') {
        o.onBack();
        return true;
      }
      // Enter on a slider or box begins (on a button it presses that button, as anywhere).
      if ((code === 'Enter' || code === 'NumpadEnter') && doc.activeElement?.tagName === 'INPUT') {
        o.onBegin(p);
        return true;
      }
      return false;
    },
  };
}

// --------------------------------------------------------------------------- the daily night ----

export interface DailyPanelOptions {
  night: DailyNight;
  /** "Monday, 14 December": the date as the player reads it. */
  dateText: string;
  /** Today's best so far, or null before the first try. */
  best: { time: number; level: number; kills: number; won: boolean } | null;
  /** Days in a row, as it stands today (0: none going). */
  streak: number;
  /** Who walks it: the class chosen last (the seed, skill and rule are everyone's). */
  heroClass?: ClassId;
  onBegin(): void;
  onBack(): void;
  doc?: Document;
}

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

export function dailyPanel(o: DailyPanelOptions): PanelView {
  const doc = o.doc ?? document;
  ensureStyles(doc);
  const root = el(doc, 'div', 'gw-root gw-panel');
  root.dataset.panel = 'daily';
  const page = el(doc, 'div', 'gw-mode');
  root.append(page);
  page.append(
    head(
      doc,
      o.dateText,
      'Daily night',
      'One night, the same for everyone today. It pays remembrance.',
    ),
  );
  const body = el(doc, 'div', 'gw-mode-body gw-daily-cards');
  page.append(body);

  const skill = SKILLS[o.night.skill];
  const sk = el(doc, 'div', 'gw-daily-card');
  sk.dataset.daily = 'skill';
  const skH = el(doc, 'h3');
  skH.append(skillGlyph(doc, o.night.skill), doc.createTextNode(skill.name));
  // Who walks tonight: the class chosen last, with the day's skill on top of its own.
  const who = o.heroClass ? CLASSES[o.heroClass] : null;
  sk.append(
    el(doc, 'small', '', who ? `${who.name} starts with` : 'You start with'),
    skH,
    el(doc, 'p', '', skill.blurb),
  );
  if (who) {
    sk.dataset.class = who.id;
    sk.append(
      el(
        doc,
        'p',
        'gw-daily-who',
        `You walk as ${who.name.replace(/^The /, 'the ')}, the class you chose last.`,
      ),
    );
  }
  const rule = NIGHT_RULES[o.night.rule];
  const ru = el(doc, 'div', 'gw-daily-card');
  ru.dataset.daily = 'rule';
  ru.append(
    el(doc, 'small', '', "Tonight's rule"),
    el(doc, 'h3', '', rule.name),
    el(doc, 'p', '', rule.text),
  );
  body.append(sk, ru);

  const best = el(doc, 'div', 'gw-daily-best');
  best.dataset.daily = 'best';
  if (o.best) {
    const b = el(doc, 'span');
    b.append(
      doc.createTextNode("Today's best: "),
      el(
        doc,
        'b',
        '',
        `${o.best.won ? 'saw the dawn' : `fell at ${clock(o.best.time)}`}, level ${o.best.level}, ${o.best.kills} slain`,
      ),
    );
    best.append(b);
  } else best.append(el(doc, 'span', '', 'No try yet today.'));
  if (o.streak > 0) {
    const s = el(doc, 'span');
    s.append(
      doc.createTextNode('Streak: '),
      el(doc, 'b', '', `${o.streak} ${o.streak === 1 ? 'day' : 'days in a row'}`),
    );
    best.append(s);
  }
  body.append(best);
  body.append(
    el(
      doc,
      'p',
      'gw-daily-note',
      'What you keep in the Ossuary stays home tonight, so everyone starts alike. A new night comes at midnight.',
    ),
  );

  const foot = el(doc, 'div', 'gw-mode-foot');
  foot.append(hint(doc, 'Enter begins, Esc goes back.', 'A begins.', ''));
  const actions = el(doc, 'div', 'gw-actions');
  const back = btn(doc, 'Back', () => o.onBack());
  back.dataset.action = 'back';
  const begin = btn(doc, o.best ? 'Try again' : "Begin today's night", () => o.onBegin(), true);
  begin.dataset.action = 'begin';
  actions.append(back, begin);
  foot.append(actions);
  page.append(foot);
  return {
    element: root,
    focus: begin,
    key(code) {
      if (code === 'Escape' || code === 'PadY') {
        o.onBack();
        return true;
      }
      return false;
    },
  };
}

// ----------------------------------------------------------------------------- opening them ----

function opener(ctx: PanelCtx, label: string, build: (shut: () => void) => PanelView) {
  let close: (() => void) | null = null;
  const shut = () => {
    const c = close;
    close = null;
    if (!c) return;
    play(ctx, 'close');
    c();
  };
  close = showPanel(ctx, build(shut), { label });
  return shut;
}

/** The practice yard's setup over the title. `onBegin` gets the yard; the sheet closes first. */
export function openYard(
  ctx: PanelCtx,
  picks: YardPicks,
  onBegin: (yard: YardSetup) => void,
): () => void {
  const shut = opener(ctx, 'Practice yard', (close) =>
    yardPanel({
      picks,
      onBegin: (pk) => {
        close();
        onBegin(yardFrom(pk));
      },
      onBack: close,
      doc: ctx.ui.layers.panels.ownerDocument,
    }),
  );
  return shut;
}

/** The daily night's setup over the title. */
export function openDaily(ctx: PanelCtx, o: Omit<DailyPanelOptions, 'onBack' | 'doc'>): () => void {
  return opener(ctx, 'Daily night', (close) =>
    dailyPanel({
      ...o,
      onBegin: () => {
        close();
        o.onBegin();
      },
      onBack: close,
      doc: ctx.ui.layers.panels.ownerDocument,
    }),
  );
}

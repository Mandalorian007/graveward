/**
 * The class choice: the step between "Begin the night" and the night. One card for each class (who, what they
 * begin with, their passive, their life and pace, one line of how they play) on one side of the
 * screen; the yard behind shows the selected class's body turning (scenes/title.ts drives that
 * through `onSelect`).
 *
 * Choosing a class and beginning are two steps (the user, w13): a click, a tap, a card's number or
 * the arrows only select a class (its card is marked, the figure turns to it). The gold "Begin the
 * night" button starts the night as the selected class; Enter presses it from anywhere but Back,
 * and so does a pad's A, and a double click on a card. A tap never begins. The choice opens on the
 * class picked last, already selected, so one Enter begins. Escape and Back go to the title.
 *
 * Its own small stylesheet (`gw-class-style`), on top of the shared panel look in style.ts.
 */
import { CLASS_ORDER, CLASSES, type ClassData } from '../content/classes';
import { startSkillSuits } from '../rules/ossuary';
import type { ClassId, School, SkillId } from '../rules/types';
import { skillName } from './copy';
import { el } from './dom';
import { skillGlyph } from './glyphs';
import { digitIndex, type PanelView } from './panels';
import { ensureUiStyles } from './style';

export interface ClassPanelOptions {
  /** The class the choice opens on (the one picked last). */
  initial: ClassId;
  /** Each class's cloth colour, for the thin band on its card (the art's palette). */
  accent: Readonly<Record<ClassId, string>>;
  /** A class was selected: show it. */
  onSelect(id: ClassId): void;
  /** "Begin the night" as this class. */
  onPick(id: ClassId): void;
  onBack(): void;
  /** The first skill chosen in the Ossuary, if any: a card says whether it walks with her. */
  ossuarySkill?: SkillId | null;
  doc?: Document;
}

const SCHOOL_NAME: Record<School, string> = { iron: 'Iron', candle: 'Candle', bone: 'Bone' };

/** "Life 80" and a word for the pace, against the Warden's. */
export function classStats(c: ClassData): { life: string; pace: string } {
  const base = CLASSES.warden.speed;
  const pace = c.speed > base * 1.03 ? 'Quick' : c.speed < base * 0.97 ? 'Slow' : 'Steady';
  return { life: `Life ${c.life}`, pace };
}

/**
 * Where a class stands among the three, 0..1, for the short bars under "Life 80" and "Quick": the
 * least of the three is a quarter of the bar and the most is all of it, so the gap between them
 * reads at a glance (critic w13: a number with nothing to compare it with says little). `rank` is
 * "least", "most" or "" (between), for readers.
 */
export function classBars(c: ClassData): {
  life: number;
  pace: number;
  lifeRank: string;
  paceRank: string;
} {
  const lives = CLASS_ORDER.map((id) => CLASSES[id].life);
  const speeds = CLASS_ORDER.map((id) => CLASSES[id].speed);
  const at = (v: number, all: number[]) => {
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    return hi > lo ? 0.25 + (0.75 * (v - lo)) / (hi - lo) : 1;
  };
  const rank = (v: number, all: number[]) =>
    v >= Math.max(...all) ? 'most' : v <= Math.min(...all) ? 'least' : '';
  return {
    life: at(c.life, lives),
    pace: at(c.speed, speeds),
    lifeRank: rank(c.life, lives),
    paceRank: rank(c.speed, speeds),
  };
}

/** "Life 80, the least of the three", "quick, the quickest of the three": for readers. */
function said(stat: string, rank: string, most: string, least: string): string {
  return rank === 'most' ? `${stat}, ${most}` : rank === 'least' ? `${stat}, ${least}` : stat;
}

/** "Gravedigger's Arc, Coffin Nails or Hearse Wheel". */
function orNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/** "the Warden and the Ossuarist": the classes an Ossuary first skill walks with. */
function ownerName(skill: SkillId): string {
  const names = CLASS_ORDER.filter((id) => startSkillSuits(id, skill)).map((id) =>
    CLASSES[id].name.replace(/^The /, 'the '),
  );
  return names.join(' and ');
}

export function classPanel(o: ClassPanelOptions): PanelView {
  const doc = o.doc ?? document;
  ensureUiStyles(doc);
  ensureClassStyles(doc);
  const root = el(doc, 'div', 'gw-root gw-panel');
  root.dataset.panel = 'class';
  const col = el(doc, 'div', 'gw-class-col');
  const head = el(doc, 'div', 'gw-class-head');
  head.append(el(doc, 'div', 'gw-dusk-kicker', 'Before the night'));
  head.append(el(doc, 'h2', 'gw-heading', 'Who walks tonight'));
  const low = el(doc, 'div', 'gw-class-low');
  col.append(head, low);
  const row = el(doc, 'div', 'gw-class-cards');
  const faces: HTMLButtonElement[] = [];
  let focusEl: HTMLButtonElement | null = null;
  let selected: ClassId = o.initial;
  /** What the last press on a card was made with: only a mouse double click begins. */
  let lastPointer = '';
  const begin = el(doc, 'button', 'gw-btn gw-class-begin', 'Begin the night');
  begin.type = 'button';
  begin.dataset.primary = '';
  begin.dataset.action = 'begin';
  // Enter presses it (a pad's A): its key cap says so; caps hide on a touch screen.
  const cap = el(doc, 'span', 'gw-key', 'Enter');
  cap.setAttribute('aria-hidden', 'true');
  cap.dataset.pad = 'A';
  begin.append(' ', cap);
  const select = (id: ClassId) => {
    if (id === selected && faces.some((f) => f.dataset.selected !== undefined)) return;
    selected = id;
    for (const f of faces) {
      const on = f.dataset.class === id;
      if (on) f.dataset.selected = '';
      else delete f.dataset.selected;
      f.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    begin.setAttribute(
      'aria-label',
      `Begin the night as ${CLASSES[id].name.replace(/^The /, 'the ')}`,
    );
    o.onSelect(id);
  };

  CLASS_ORDER.forEach((id, i) => {
    const c = CLASSES[id];
    const b = el(doc, 'button', 'gw-card gw-class-card');
    b.type = 'button';
    b.dataset.class = id;
    b.style.setProperty('--gw-class', o.accent[id]);
    const key = el(doc, 'span', 'gw-key', String(i + 1));
    key.setAttribute('aria-hidden', 'true');
    key.dataset.pad = 'A';
    b.append(key, el(doc, 'span', 'gw-kicker', `${SCHOOL_NAME[c.school]} school`));
    b.append(el(doc, 'span', 'gw-title', c.name.replace(/^The /, '')));
    b.append(el(doc, 'span', 'gw-class-feel', c.feel));

    const stats = classStats(c);
    const bars = classBars(c);
    const statRow = el(doc, 'span', 'gw-class-stats');
    for (const [text, v] of [
      [stats.life, bars.life],
      [stats.pace, bars.pace],
    ] as const) {
      const chip = el(doc, 'b', '', text);
      // A short bar under the words: where this class stands among the three.
      const bar = el(doc, 'i', 'gw-class-bar');
      bar.style.setProperty('--v', String(Math.round(v * 100) / 100));
      chip.append(bar);
      statRow.append(chip);
    }
    b.append(statRow);

    const starts = el(doc, 'span', 'gw-class-starts');
    const chosen = o.ossuarySkill ?? null;
    const suits = chosen !== null && startSkillSuits(id, chosen);
    starts.append(
      el(
        doc,
        'span',
        'gw-class-label',
        suits ? 'Begins with, from the Ossuary' : 'Begins with one of',
      ),
    );
    const skills = el(doc, 'span', 'gw-class-skills');
    for (const s of suits && chosen ? [chosen] : c.starters) {
      const chip = el(doc, 'span', 'gw-class-skill');
      const g = el(doc, 'i');
      g.append(skillGlyph(doc, s));
      chip.append(g, el(doc, 'span', '', skillName(s)));
      skills.append(chip);
    }
    starts.append(skills);
    if (chosen && !suits) {
      starts.append(
        el(
          doc,
          'span',
          'gw-class-note',
          `${skillName(chosen)}, chosen in the Ossuary, walks with ${ownerName(chosen)} only.`,
        ),
      );
    }
    b.append(starts);

    const passive = el(doc, 'span', 'gw-class-passive');
    passive.append(el(doc, 'b', '', `${c.passive.name}.`), ` ${c.passive.text}`);
    b.append(passive);

    b.setAttribute(
      'aria-label',
      `${i + 1}: ${c.name}. ${c.feel} ${said(stats.life, bars.lifeRank, 'the most of the three', 'the least of the three')}, ${said(stats.pace.toLowerCase(), bars.paceRank, 'the quickest of the three', 'the slowest of the three')}. Begins with ${orNames(c.starters.map(skillName))}. ${c.passive.name}: ${c.passive.text}`,
    );
    b.addEventListener('pointerdown', (e) => {
      lastPointer = e.pointerType;
    });
    b.addEventListener('click', (e) => {
      // A pad's A clicks the lit card (no pointer, the pad in hand): that is the confirm.
      const pad = e.detail === 0 && doc.documentElement.dataset.gwInput === 'pad';
      select(id);
      if (pad) o.onPick(id);
    });
    b.addEventListener('dblclick', () => {
      if (lastPointer === 'mouse') o.onPick(id);
    });
    // The arrows, Tab or a pad's stick walk the cards: the card walked to is selected.
    b.addEventListener('focus', () => select(id));
    // A mouse passing over a card neither selects it nor takes the focus (the panels' rule that
    // the card under the mouse takes the focus is not for these): only a click chooses.
    b.addEventListener('pointermove', (e) => e.stopPropagation());
    faces.push(b);
    row.append(b);
    if (id === o.initial) focusEl = b;
  });
  low.append(row);
  begin.addEventListener('click', () => o.onPick(selected));

  const back = el(doc, 'button', 'gw-btn', 'Back');
  back.type = 'button';
  back.dataset.action = 'back';
  back.addEventListener('click', () => o.onBack());
  const foot = el(doc, 'div', 'gw-class-foot');
  foot.append(back, begin);
  low.append(foot);
  root.append(col);
  select(o.initial);

  return {
    element: root,
    focus: focusEl ?? faces[0] ?? null,
    key(code) {
      const i = digitIndex(code);
      const id = CLASS_ORDER[i];
      if (id) {
        select(id);
        faces[i]?.focus({ preventScroll: true });
        return true;
      }
      if (code === 'Enter' || code === 'NumpadEnter') {
        // Enter is "Begin the night" from anywhere but Back.
        if (doc.activeElement === back) return false;
        o.onPick(selected);
        return true;
      }
      if (code === 'Escape') {
        o.onBack();
        return true;
      }
      return false;
    },
  };
}

const STYLE_ID = 'gw-class-style';

/*
 * Wide screens: the cards stand in a column on the right, the figure turns on the left. Tall
 * screens: the figure turns in the upper part, the cards sit side by side below it.
 */
const CSS = `
.tc-panel.gw-stack-panel:has(.gw-panel[data-panel="class"]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%;
  background: none; }
.gw-panel[data-panel="class"] { width: 100%; height: 100%; padding: 0; align-items: flex-end; justify-content: center;
  background: linear-gradient(90deg, transparent 30%, #05060acc 62%, #05060af0); }
.gw-class-col { display: flex; flex-direction: column; align-items: center; gap: calc(12 * var(--gw-u));
  width: min(100%, calc(560 * var(--gw-u))); margin-right: calc(56 * var(--gw-u)); max-height: 100%; overflow-y: auto;
  padding: calc(14 * var(--gw-u)) calc(8 * var(--gw-u)); }
.gw-class-head, .gw-class-low { display: flex; flex-direction: column; align-items: center; gap: calc(12 * var(--gw-u)); width: 100%; }
.gw-class-cards { display: flex; flex-direction: column; gap: calc(12 * var(--gw-u)); width: 100%; }
.gw-card.gw-class-card { width: 100%; min-height: 0; gap: calc(6 * var(--gw-u)); border-left: 4px solid var(--gw-class); }
.gw-class-card:hover, .gw-class-card:focus-visible { transform: translateX(calc(-6 * var(--gw-u))); }
.gw-class-card .gw-kicker { color: var(--gw-parch); }
.gw-class-card .gw-title { font-size: max(19px, calc(28 * var(--gw-u))); text-transform: uppercase; letter-spacing: .08em; }
.gw-class-feel { font-size: var(--gw-t-m); line-height: 1.3; color: var(--gw-bone); }
.gw-class-stats { display: flex; gap: calc(8 * var(--gw-u)); }
.gw-class-stats b { position: relative; font-size: var(--gw-t-s); font-weight: 700; color: var(--gw-bone); padding: 1px 9px 4px;
  border-radius: 999px; border: 1px solid var(--gw-bronze-dim); background: #07080b; white-space: nowrap; }
/* Where the class stands among the three: a short bone bar on a dark track, inside the chip. */
.gw-class-bar { position: absolute; left: 9px; right: 9px; bottom: 2px; height: 2px; border-radius: 1px; background: #ffffff1f; }
.gw-class-bar::after { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: calc(var(--v, 1) * 100%);
  border-radius: 1px; background: var(--gw-bone); opacity: .85; }
.gw-class-starts { display: flex; flex-direction: column; gap: calc(4 * var(--gw-u)); border-top: 1px solid var(--gw-line);
  padding-top: calc(7 * var(--gw-u)); }
.gw-class-label { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .12em; text-transform: uppercase; color: var(--gw-parch); }
.gw-class-skills { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.gw-class-skill { display: inline-flex; align-items: center; gap: 5px; font-size: var(--gw-t-s); font-weight: 600; color: var(--gw-bone); }
.gw-class-skill > i { display: block; width: max(16px, calc(22 * var(--gw-u))); height: max(16px, calc(22 * var(--gw-u))); }
.gw-class-skill svg { width: 100%; height: 100%; }
.gw-class-note { font-size: var(--gw-t-xs); line-height: 1.3; color: var(--gw-parch); font-style: italic; }
.gw-class-passive { font-size: var(--gw-t-s); line-height: 1.35; color: var(--gw-parch); border-top: 1px solid var(--gw-line);
  padding-top: calc(7 * var(--gw-u)); }
.gw-class-passive b { color: var(--gw-bone); }
.gw-class-foot { display: flex; align-items: center; justify-content: center; gap: calc(16 * var(--gw-u)); width: 100%; }
/* The selected class is yours: a gold frame; the others step back. One at a time. */
.gw-card.gw-class-card[data-selected] { border-color: var(--gw-gold);
  box-shadow: 0 0 0 1px var(--gw-gold), 0 0 22px color-mix(in srgb, var(--gw-gold) 20%, transparent); }
.gw-card.gw-class-card:not([data-selected]) { filter: brightness(.78); }
.gw-card.gw-class-card:not([data-selected]):hover { filter: brightness(.92); }
/* The one way into the night: gold, wider than Back. */
.gw-btn.gw-class-begin { border-color: var(--gw-gold); color: var(--gw-gold); padding-left: calc(30 * var(--gw-u));
  padding-right: calc(30 * var(--gw-u)); }
.gw-class-begin .gw-key { margin-left: 8px; }
@media (min-aspect-ratio: 1/1) {
  /* Three cards in a column: the life and pace beside the name, the starting skills on the line
     after their label, so all three fit a 768-high screen. */
  .gw-card.gw-class-card { display: grid; grid-template-columns: 1fr auto; align-items: center;
    column-gap: calc(10 * var(--gw-u)); padding-top: calc(12 * var(--gw-u)); padding-bottom: calc(12 * var(--gw-u)); }
  .gw-class-card > * { grid-column: 1 / -1; }
  .gw-class-card > .gw-kicker { grid-row: 1; }
  .gw-class-card > .gw-title { grid-row: 2; grid-column: 1; }
  .gw-class-card > .gw-class-stats { grid-row: 2; grid-column: 2; }
  .gw-class-card > .gw-class-feel { grid-row: 3; }
  .gw-class-card > .gw-class-starts { grid-row: 4; }
  .gw-class-card > .gw-class-passive { grid-row: 5; }
  .gw-class-card .gw-title { font-size: max(18px, calc(25 * var(--gw-u))); }
  .gw-class-starts { flex-direction: row; flex-wrap: wrap; align-items: center; column-gap: calc(12 * var(--gw-u)); }
  .gw-class-note { flex-basis: 100%; }
  .gw-class-col { width: min(100%, calc(600 * var(--gw-u))); }
}
@media (max-aspect-ratio: 1/1) {
  /* A tall screen: the heading above the figure, the cards below it. The picture fills the screen
     (game/shell.ts), so it is not scaled up here as it was when it was a band between two bars. */
  .gw-panel[data-panel="class"] { align-items: center; justify-content: stretch;
    background: linear-gradient(180deg, transparent 62%, #05060acc 70%); }
  .gw-class-col { width: 100%; height: 100%; margin: 0; padding: 18px 10px 12px; justify-content: space-between; }
  .gw-class-low { gap: 8px; }
  .gw-class-cards { flex-direction: row; gap: 8px; }
  .gw-card.gw-class-card { flex: 1 1 0; min-width: 0; padding: 9px 7px 8px; gap: 5px; border-left-width: 0;
    border-top: 4px solid var(--gw-class); }
  .gw-class-card:hover, .gw-class-card:focus-visible { transform: translateY(-4px); }
  /* The name fits its card at any width: the card is the measure, and the longest name
     (Lamplighter) sets the size. The name is in title case here, which is narrower than capitals. */
  .gw-card.gw-class-card { container-type: inline-size; }
  .gw-class-card .gw-title { font-size: min(17px, 13.5cqi); text-transform: none; letter-spacing: .02em; }
  .gw-class-feel, .gw-class-passive { font-size: 12px; line-height: 1.25; }
  .gw-class-skills { flex-direction: column; gap: 3px; }
  .gw-class-skill { font-size: 11.5px; }
  /* Back and Begin in the thumb's reach, under the cards; Begin takes the width. */
  .gw-class-foot { gap: 8px; }
  .gw-class-foot .gw-btn { min-height: 48px; }
  .gw-btn.gw-class-begin { flex: 1 1 auto; }
}
@media (max-height: 520px) and (min-aspect-ratio: 1/1) {
  .gw-class-col { gap: 5px; width: min(100%, 420px); margin-right: 16px; padding: 4px 6px; }
  .gw-class-col .gw-dusk-kicker, .gw-class-label, .gw-class-feel { display: none; }
  .gw-class-head, .gw-class-low, .gw-class-cards { gap: 5px; }
  .gw-class-col .gw-heading { font-size: 18px; margin: 0; line-height: 1.1; }
  .gw-class-stats b { padding: 0 8px; }
  .gw-class-foot .gw-btn { padding-top: 4px; padding-bottom: 4px; min-height: 0; }
  .gw-class-starts, .gw-class-passive { padding-top: 3px; }
  .gw-card.gw-class-card { padding: 5px 10px; gap: 2px; width: 100%; }
  .gw-class-card .gw-title { font-size: 16px; }
  .gw-class-feel, .gw-class-passive { font-size: 11.5px; line-height: 1.2; }
  .gw-class-skill { font-size: 11px; }
  /* Three cards fill the height: Back and Begin stand at the lower left, under the figure. */
  .gw-class-foot { position: fixed; left: 12px; bottom: 10px; width: auto; }
  .gw-class-card > .gw-class-stats { margin-right: 30px; }
}
`;

function ensureClassStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const s = doc.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  doc.head.append(s);
}

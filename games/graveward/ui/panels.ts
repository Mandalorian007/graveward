/**
 * The choice panels: level-up cards, the reliquary, the rite pick, dawn and the end of the night.
 *
 * Each builder returns a `PanelView`: the element and a key handler. Builders never call the
 * rules; they report the player's pick as a `Choice` through `pick`. `openChoice` (index.ts)
 * pushes the view on the engine panel stack, gates input for a moment after it opens, and
 * forwards keys while it is the top panel.
 */
import { SKILLS } from '../content/skills';
import type {
  BuildState,
  Card,
  Choice,
  GearId,
  GearSlot,
  RiteId,
  RunHud,
  RunResult,
  SkillId,
  StateId,
} from '../rules/types';
import { STATE_COLOR } from '../rules/types';
import {
  type CardView,
  cardView,
  clock,
  GEAR_SLOTS,
  gearCopy,
  gearName,
  humanize,
  KEEPSAKES,
  RITES,
  SLOT_NAME,
  STATE_NAME,
  skillName,
} from './copy';
import { el, flag } from './dom';
import { gearGlyph, keepsakeGlyph, riteGlyph, skillGlyph, stateMark } from './glyphs';

export interface PanelView {
  readonly element: HTMLElement;
  /** A key (`KeyboardEvent.code`). True when the panel used it. */
  key(code: string): boolean;
  /** The element to focus first. */
  readonly focus: HTMLElement | null;
}

/** "Digit2" / "Numpad2" → 1 (zero-based), else -1. */
export function digitIndex(code: string): number {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return m ? Number(m[1]) - 1 : -1;
}

function panel(doc: Document, kind: string): HTMLElement {
  const p = el(doc, 'div', 'gw-root gw-panel');
  p.dataset.panel = kind;
  return p;
}

function keyBadge(doc: Document, k: string): HTMLElement {
  const b = el(doc, 'span', 'gw-key', k);
  b.setAttribute('aria-hidden', 'true');
  return b;
}

function btn(
  doc: Document,
  label: string,
  onClick: () => void,
  opts: { key?: string; primary?: boolean; count?: number } = {},
): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-btn');
  b.type = 'button';
  if (opts.primary) b.dataset.primary = '';
  b.append(doc.createTextNode(label));
  if (opts.count !== undefined) b.append(el(doc, 'span', 'gw-count', String(opts.count)));
  if (opts.key) b.append(keyBadge(doc, opts.key));
  b.addEventListener('click', onClick);
  return b;
}

/** A state as a chip: its own mark and colour, then its name. */
export function stateChip(doc: Document, id: StateId): HTMLElement {
  const chip = el(doc, 'span', 'gw-state');
  chip.dataset.state = id;
  chip.style.setProperty('--c', STATE_COLOR[id]);
  const mark = el(doc, 'i');
  mark.append(stateMark(doc, id));
  chip.append(mark, doc.createTextNode(STATE_NAME[id]));
  return chip;
}

function stateLine(doc: Document, ids: readonly StateId[]): HTMLElement {
  const box = el(doc, 'span', 'gw-chips');
  if (ids.length === 0) box.append(el(doc, 'span', 'gw-none', 'nothing'));
  for (const id of ids) box.append(stateChip(doc, id));
  return box;
}

function bigGlyph(doc: Document, svg: SVGSVGElement): HTMLElement {
  const g = el(doc, 'span', 'gw-bigglyph');
  g.append(svg);
  return g;
}

function rankPips(doc: Document, rank: number, max: number): HTMLElement {
  const row = el(doc, 'span', 'gw-pips');
  row.setAttribute('aria-label', `Rank ${rank} of ${max}`);
  for (let i = 0; i < max; i++) {
    const p = el(doc, 'i', 'gw-pip');
    if (i < rank - 1) p.dataset.on = '';
    else if (i === rank - 1) p.dataset.next = '';
    if (i === max - 1 && max === 6) p.dataset.oath = '';
    row.append(p);
  }
  return row;
}

/** One level-up card's face (exported for the dev scene and tests). */
export function cardFace(doc: Document, view: CardView, index: number): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-card');
  b.type = 'button';
  b.dataset.kind =
    view.glyph?.kind === 'keepsake' ? 'keepsake' : view.kicker.includes('Oath') ? 'oath' : 'skill';
  if (view.chainLine) b.dataset.chain = '';
  b.append(keyBadge(doc, String(index + 1)));
  b.append(el(doc, 'span', 'gw-kicker', view.kicker));
  const head = el(doc, 'span', 'gw-head');
  if (view.glyph) {
    head.append(
      bigGlyph(
        doc,
        view.glyph.kind === 'skill'
          ? skillGlyph(doc, view.glyph.id)
          : keepsakeGlyph(doc, view.glyph.id),
      ),
    );
  }
  const titles = el(doc, 'span');
  titles.append(el(doc, 'span', 'gw-title', view.title));
  if (view.sub) titles.append(el(doc, 'span', 'gw-sub', view.sub));
  head.append(titles);
  b.append(head);
  if (view.rank !== null) b.append(rankPips(doc, view.rank, view.maxRank));
  if (view.body) b.append(el(doc, 'span', 'gw-body', view.body));
  if (view.showStates) {
    const grid = el(doc, 'span', 'gw-states');
    grid.append(el(doc, 'span', '', 'Leaves'), stateLine(doc, view.leaves));
    grid.append(el(doc, 'span', '', 'Uses'), stateLine(doc, view.uses));
    b.append(grid);
  }
  if (view.chainLine) b.append(el(doc, 'span', 'gw-chain', view.chainLine));
  if (view.note) b.append(el(doc, 'span', 'gw-note', view.note));
  b.append(el(doc, 'span', 'gw-banished', 'Banish'));
  const label = [view.kicker, view.title, view.sub, view.body, view.chainLine]
    .filter(Boolean)
    .join('. ');
  b.setAttribute('aria-label', `${index + 1}: ${label}`);
  return b;
}

// --------------------------------------------------------------------- level up

export interface LevelUpOptions {
  cards: readonly Card[];
  hud: RunHud | null;
  /** Rerolls and banishes left (default: from `hud`). */
  rerolls?: number;
  banishes?: number;
  /** Play the "Level up" banner and the deal (false after a reroll or banish). */
  intro: boolean;
  pick: (choice: Choice) => void;
  /** Called when banish mode turns on or off (for a sound). */
  onBanishMode?: (on: boolean) => void;
}

export function levelUpPanel(doc: Document, o: LevelUpOptions): PanelView {
  const p = panel(doc, 'level-up');
  if (o.intro) p.dataset.intro = '';
  const rerolls = o.rerolls ?? o.hud?.rerolls ?? 0;
  const banishes = o.banishes ?? o.hud?.banishes ?? 0;
  p.append(el(doc, 'div', 'gw-banner', 'Level up'));
  const lede = el(doc, 'p', 'gw-lede');
  lede.textContent = o.hud ? `Level ${o.hud.level}. Choose one.` : 'Choose one.';
  p.append(lede);

  let banishing = false;
  const row = el(doc, 'div', 'gw-cards');
  const faces: HTMLButtonElement[] = [];
  o.cards.forEach((card, i) => {
    const face = cardFace(doc, cardView(card, o.hud), i);
    face.dataset.cardId = card.id;
    face.addEventListener('click', () => choose(i));
    faces.push(face);
    row.append(face);
  });
  p.append(row);

  const actions = el(doc, 'div', 'gw-actions');
  const reroll = btn(doc, 'Reroll', () => doReroll(), { key: 'R', count: rerolls });
  reroll.disabled = rerolls <= 0;
  reroll.setAttribute('aria-label', `Reroll, ${rerolls} left`);
  const banish = btn(doc, 'Banish', () => setBanish(!banishing), { key: 'B', count: banishes });
  banish.disabled = banishes <= 0;
  banish.setAttribute('aria-label', `Banish a card for the rest of the night, ${banishes} left`);
  banish.setAttribute('aria-pressed', 'false');
  actions.append(reroll, banish);
  p.append(actions);
  const hint = el(doc, 'div', 'gw-hint', defaultHint(o.cards.length));
  p.append(hint);

  function defaultHint(n: number): string {
    return n > 1 ? `Press 1 to ${n}, or tap a card` : 'Press 1, or tap the card';
  }

  function setBanish(on: boolean): void {
    if (on && banishes <= 0) return;
    if (banishing === on) return;
    banishing = on;
    flag(p, 'banish', on);
    banish.setAttribute('aria-pressed', on ? 'true' : 'false');
    hint.textContent = on
      ? 'Pick a card to banish it for the rest of the night. Esc to cancel.'
      : defaultHint(o.cards.length);
    o.onBanishMode?.(on);
  }

  function choose(i: number): void {
    const card = o.cards[i];
    if (!card) return;
    if (banishing) o.pick({ kind: 'banish', cardId: card.id });
    else o.pick({ kind: 'card', cardId: card.id });
  }

  function doReroll(): void {
    if (rerolls > 0) o.pick({ kind: 'reroll' });
  }

  return {
    element: p,
    focus: faces[0] ?? null,
    key(code) {
      const i = digitIndex(code);
      if (i >= 0 && i < o.cards.length) {
        choose(i);
        return true;
      }
      if (code === 'KeyR') {
        doReroll();
        return rerolls > 0;
      }
      if (code === 'KeyB') {
        setBanish(!banishing);
        return banishes > 0;
      }
      if (code === 'Escape' && banishing) {
        setBanish(false);
        return true;
      }
      return false;
    },
  };
}

// -------------------------------------------------------------------- reliquary

export interface ReliquaryOptions {
  items: readonly GearId[];
  union: SkillId | null;
  hud: RunHud | null;
  pick: (choice: Choice) => void;
}

function slotOf(id: GearId): GearSlot | null {
  const c = gearCopy(id);
  if (c) return c.slot;
  for (const s of GEAR_SLOTS) if (id.includes(s)) return s;
  return null;
}

export function reliquaryPanel(doc: Document, o: ReliquaryOptions): PanelView {
  const p = panel(doc, 'reliquary');
  p.dataset.intro = '';
  p.append(el(doc, 'h2', 'gw-heading', 'Reliquary'));
  p.append(
    el(
      doc,
      'p',
      'gw-lede',
      o.union
        ? 'Take one, merge two skills into a union, or salvage everything for a reroll.'
        : 'Take one, or salvage both for a reroll.',
    ),
  );
  const row = el(doc, 'div', 'gw-cards');
  const faces: HTMLButtonElement[] = [];
  o.items.forEach((id, i) => {
    const copy = gearCopy(id);
    const slot = slotOf(id);
    const b = el(doc, 'button', 'gw-card gw-item');
    b.type = 'button';
    b.dataset.gearId = id;
    b.append(keyBadge(doc, String(i + 1)));
    const sl = el(doc, 'span', 'gw-slotline');
    if (slot) {
      const g = el(doc, 'span', 'gw-bigglyph');
      g.append(gearGlyph(doc, slot));
      sl.append(g, doc.createTextNode(SLOT_NAME[slot]));
    } else {
      sl.append(doc.createTextNode('Gear'));
    }
    b.append(sl);
    b.append(el(doc, 'span', 'gw-title', gearName(id)));
    b.append(el(doc, 'span', 'gw-body', copy?.text ?? 'Its use is not yet known.'));
    const current = slot ? (o.hud?.gear[slot] ?? null) : null;
    const cmp = el(doc, 'span', 'gw-compare');
    if (slot && current) {
      cmp.append(doc.createTextNode('Replaces your '), el(doc, 'b', '', gearName(current)));
      const cur = gearCopy(current);
      if (cur) cmp.append(doc.createTextNode(`: ${cur.text}`));
    } else if (slot) {
      cmp.dataset.empty = '';
      cmp.append(el(doc, 'b', '', `Fills your empty ${SLOT_NAME[slot].toLowerCase()} slot`));
    }
    b.append(cmp);
    b.setAttribute('aria-label', `${i + 1}: ${gearName(id)}. ${copy?.text ?? ''}`);
    b.addEventListener('click', () => o.pick({ kind: 'gear', gearId: id }));
    faces.push(b);
    row.append(b);
  });
  const unionIndex = o.items.length;
  if (o.union) {
    const s = SKILLS[o.union];
    const b = el(doc, 'button', 'gw-card gw-union');
    b.type = 'button';
    b.dataset.union = o.union;
    b.append(keyBadge(doc, String(unionIndex + 1)));
    b.append(el(doc, 'span', 'gw-kicker', 'Union'));
    const head = el(doc, 'span', 'gw-head');
    head.append(
      bigGlyph(doc, skillGlyph(doc, o.union)),
      el(doc, 'span', 'gw-title', skillName(o.union)),
    );
    b.append(head);
    b.append(el(doc, 'span', 'gw-body', s?.blurb ?? ''));
    b.append(
      el(doc, 'span', 'gw-chain', 'Merges two of your rank 6 skills into one and frees a slot'),
    );
    b.setAttribute(
      'aria-label',
      `${unionIndex + 1}: Union, ${skillName(o.union)}. ${s?.blurb ?? ''}`,
    );
    b.addEventListener('click', () => o.pick({ kind: 'union' }));
    faces.push(b);
    row.append(b);
  }
  p.append(row);
  const actions = el(doc, 'div', 'gw-actions');
  actions.append(btn(doc, 'Salvage for a reroll', () => o.pick({ kind: 'salvage' }), { key: 'S' }));
  p.append(actions);

  return {
    element: p,
    focus: faces[0] ?? null,
    key(code) {
      const i = digitIndex(code);
      if (i >= 0 && i < o.items.length) {
        o.pick({ kind: 'gear', gearId: o.items[i]! });
        return true;
      }
      if (o.union && i === unionIndex) {
        o.pick({ kind: 'union' });
        return true;
      }
      if (code === 'KeyS') {
        o.pick({ kind: 'salvage' });
        return true;
      }
      return false;
    },
  };
}

// ------------------------------------------------------------------------- rite

export function ritePanel(
  doc: Document,
  o: { rites: readonly RiteId[]; hud: RunHud | null; pick: (choice: Choice) => void },
): PanelView {
  const p = panel(doc, 'rite');
  p.dataset.intro = '';
  const second = (o.hud?.rites.length ?? 0) > 0;
  p.append(el(doc, 'h2', 'gw-heading', second ? 'Midnight rite' : 'Choose a rite'));
  p.append(
    el(doc, 'p', 'gw-lede', 'A rite changes one rule for the rest of the night. Choose one.'),
  );
  const row = el(doc, 'div', 'gw-cards');
  const faces: HTMLButtonElement[] = [];
  o.rites.forEach((id, i) => {
    const copy = RITES[id];
    const b = el(doc, 'button', 'gw-card');
    b.type = 'button';
    b.dataset.rite = id;
    b.append(keyBadge(doc, String(i + 1)), el(doc, 'span', 'gw-kicker', 'Rite'));
    const head = el(doc, 'span', 'gw-head');
    head.append(
      bigGlyph(doc, riteGlyph(doc, id)),
      el(doc, 'span', 'gw-title', copy?.name ?? humanize(id)),
    );
    b.append(head, el(doc, 'span', 'gw-body', copy?.text ?? ''));
    b.setAttribute('aria-label', `${i + 1}: ${copy?.name ?? id}. ${copy?.text ?? ''}`);
    b.addEventListener('click', () => o.pick({ kind: 'rite', rite: id }));
    faces.push(b);
    row.append(b);
  });
  p.append(row);
  return {
    element: p,
    focus: faces[0] ?? null,
    key(code) {
      const i = digitIndex(code);
      const rite = o.rites[i];
      if (rite) {
        o.pick({ kind: 'rite', rite });
        return true;
      }
      return false;
    },
  };
}

// ------------------------------------------------------------------------- dawn

export function dawnPanel(
  doc: Document,
  o: { nextExitAt: number | null; hud: RunHud | null; pick: (choice: Choice) => void },
): PanelView {
  const p = panel(doc, 'dawn');
  p.dataset.intro = '';
  const sheet = el(doc, 'div', 'gw-sheet gw-panel');
  const later = o.hud ? o.hud.time - o.hud.dawnAt > 60 : false;
  sheet.append(el(doc, 'div', 'gw-banner', later ? 'A way out' : 'Dawn'));
  sheet.append(
    el(
      doc,
      'p',
      'gw-lede',
      later
        ? 'The gate is open again. Leave with what you earned, or stay.'
        : 'The Bell-Eater is dead and the night is won. Leave with what you earned, or stay.',
    ),
  );
  const stayText =
    o.nextExitAt !== null
      ? `If you stay, the dead grow stronger. The next way out opens at ${clock(o.nextExitAt)}.`
      : 'There is no way out after this one.';
  sheet.append(el(doc, 'p', 'gw-lede', stayText));
  const actions = el(doc, 'div', 'gw-actions');
  const leave = btn(doc, 'Leave', () => o.pick({ kind: 'leave' }), { key: 'L', primary: true });
  actions.append(leave);
  if (o.nextExitAt !== null) {
    actions.append(btn(doc, 'Stay', () => o.pick({ kind: 'stay' }), { key: 'S' }));
  }
  sheet.append(actions);
  p.append(sheet);
  return {
    element: p,
    focus: leave,
    key(code) {
      if (code === 'KeyL' || code === 'Digit1') {
        o.pick({ kind: 'leave' });
        return true;
      }
      if ((code === 'KeyS' || code === 'Digit2') && o.nextExitAt !== null) {
        o.pick({ kind: 'stay' });
        return true;
      }
      return false;
    },
  };
}

// -------------------------------------------------------------------------- end

export interface EndPanelOptions {
  result: RunResult;
  /** chainId → name, from tonight's chain events. Missing names fall back to the id. */
  chainNames?: ReadonlyMap<string, string>;
  onAgain?: () => void;
  onTitle?: () => void;
}

function buildList(doc: Document, build: BuildState): HTMLElement {
  const list = el(doc, 'div', 'gw-build');
  const entry = (svg: SVGSVGElement, name: string, detail: string) => {
    const e = el(doc, 'div', 'gw-entry');
    const i = el(doc, 'i');
    i.append(svg);
    const t = el(doc, 'span');
    t.append(el(doc, 'b', '', name));
    if (detail) t.append(doc.createTextNode(` ${detail}`));
    e.append(i, t);
    list.append(e);
  };
  for (const s of build.skills) {
    const data = SKILLS[s.id];
    const oath =
      s.oath === 'awakened' ? data?.awakened?.name : s.oath === 'oath' ? data?.oath?.name : null;
    entry(skillGlyph(doc, s.id), skillName(s.id), oath ? `· ${oath}` : `· rank ${s.rank}`);
  }
  for (const k of build.keepsakes) {
    entry(keepsakeGlyph(doc, k.id), KEEPSAKES[k.id]?.name ?? humanize(k.id), `· rank ${k.rank}`);
  }
  for (const slot of GEAR_SLOTS) {
    const id = build.gear[slot];
    if (id) entry(gearGlyph(doc, slot), gearName(id), '');
  }
  for (const r of build.rites) entry(riteGlyph(doc, r), RITES[r]?.name ?? humanize(r), '');
  return list;
}

export function endPanel(doc: Document, o: EndPanelOptions): PanelView {
  const r = o.result;
  const p = panel(doc, 'end');
  p.dataset.intro = '';
  p.dataset.won = r.won ? 'true' : 'false';
  const sheet = el(doc, 'div', 'gw-sheet gw-panel');
  sheet.append(el(doc, 'div', 'gw-banner', r.won ? 'You saw the dawn' : 'You fell'));
  sheet.append(
    el(
      doc,
      'p',
      'gw-lede',
      r.won
        ? `You walked out of the graveyard at ${clock(r.time)}.`
        : `The dead took you at ${clock(r.time)}.`,
    ),
  );
  const stats = el(doc, 'div', 'gw-stats');
  const stat = (v: string, label: string) => {
    const s = el(doc, 'div', 'gw-stat');
    s.append(el(doc, 'b', '', v), el(doc, 'small', '', label));
    stats.append(s);
  };
  stat(clock(r.time), 'Time');
  stat(String(r.level), 'Level');
  stat(String(r.kills), 'Slain');
  stat(String(r.chainsSeen.length), 'Chains');
  sheet.append(stats);
  sheet.append(el(doc, 'div', 'gw-section', 'Your build'));
  sheet.append(buildList(doc, r.build));
  sheet.append(el(doc, 'div', 'gw-section', 'Chains discovered'));
  const chains = el(doc, 'div', 'gw-chainlist');
  if (r.chainsSeen.length === 0) {
    chains.append(
      el(
        doc,
        'p',
        'gw-lede',
        'None tonight. A skill that uses a state chains with one that leaves it.',
      ),
    );
  }
  for (const id of r.chainsSeen)
    chains.append(el(doc, 'span', '', o.chainNames?.get(id) ?? humanize(id)));
  sheet.append(chains);
  let focus: HTMLElement | null = null;
  if (o.onAgain || o.onTitle) {
    const actions = el(doc, 'div', 'gw-actions');
    if (o.onAgain) {
      const again = btn(doc, 'Another night', o.onAgain, { primary: true });
      actions.append(again);
      focus = again;
    }
    if (o.onTitle) actions.append(btn(doc, 'Title', o.onTitle, { key: 'Esc' }));
    sheet.append(actions);
  }
  p.append(sheet);
  return {
    element: p,
    focus,
    key(code) {
      if (code === 'Escape' && o.onTitle) {
        o.onTitle();
        return true;
      }
      return false;
    },
  };
}

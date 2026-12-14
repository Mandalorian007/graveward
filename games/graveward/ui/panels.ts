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
  buildOf,
  type CardText,
  canBanish,
  cardCopy,
  chainCopy,
  clock,
  endCopy,
  GEAR_SLOTS,
  gearCopy,
  gearName,
  humanize,
  isVow,
  joinNames,
  KEEPSAKE_MAX_RANK,
  keepsakeName,
  rerollBlock,
  riteCopy,
  SLOT_NAME,
  STATE_NAME,
  type StateLink,
  skillMaxRank,
  skillName,
  stateLinks,
  UNION_PARTS,
  unionCopy,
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

/** The pad button that does what a key does in a panel (the shell maps X to R and Y to B). */
const PAD_FOR_KEY: Readonly<Record<string, string>> = { R: 'X', B: 'Y' };

function keyBadge(doc: Document, k: string): HTMLElement {
  const b = el(doc, 'span', 'gw-key', k);
  b.setAttribute('aria-hidden', 'true');
  const pad = PAD_FOR_KEY[k];
  if (pad) b.dataset.pad = pad;
  return b;
}

function btn(
  doc: Document,
  label: string,
  onClick: () => void,
  opts: { key?: string; primary?: boolean; left?: number; note?: string } = {},
): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-btn');
  b.type = 'button';
  if (opts.primary) b.dataset.primary = '';
  b.append(doc.createTextNode(label));
  if (opts.note !== undefined) b.append(el(doc, 'span', 'gw-count', opts.note));
  else if (opts.left !== undefined) b.append(el(doc, 'span', 'gw-count', `${opts.left} left`));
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

/**
 * One "Leaves" or "Uses" line. A state that one of your skills meets is ringed in gold and says
 * whose it is, so the row reads as a sentence: "Uses [Pinned] from your Coffin Nails",
 * "Leaves [Candlelight] for your Passing Bell".
 */
function stateLine(doc: Document, links: readonly StateLink[], word: 'for' | 'from'): HTMLElement {
  const box = el(doc, 'span', 'gw-chips');
  if (links.length === 0) box.append(el(doc, 'span', 'gw-none', 'nothing'));
  for (const l of links) {
    const chip = stateChip(doc, l.state);
    if (l.partners.length === 0) {
      box.append(chip);
      continue;
    }
    chip.dataset.lit = '';
    const group = el(doc, 'span', 'gw-link');
    group.append(chip, el(doc, 'span', 'gw-with', `${word} your ${joinNames(l.partners)}`));
    box.append(group);
  }
  return box;
}

/** The same line in plain words, for screen readers. */
function stateWords(label: string, links: readonly StateLink[], word: 'for' | 'from'): string {
  if (links.length === 0) return `${label} nothing`;
  return `${label} ${links
    .map((l) =>
      l.partners.length > 0
        ? `${STATE_NAME[l.state]} ${word} your ${joinNames(l.partners)}`
        : STATE_NAME[l.state],
    )
    .join(', ')}`;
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

/** The rank a card brings its skill or keepsake to, for the pips. Null when it has no ranks. */
function cardRank(card: Card): { rank: number; max: number } | null {
  if (card.keepsake && (card.kind === 'keepsake' || card.kind === 'keepsake-rank')) {
    return { rank: card.kind === 'keepsake' ? 1 : (card.rank ?? 2), max: KEEPSAKE_MAX_RANK };
  }
  if (!card.skill || SKILLS[card.skill]?.special) return null;
  const max = skillMaxRank(card.skill);
  if (card.kind === 'skill') return { rank: 1, max };
  if (card.kind === 'rank') return { rank: Math.min(max, card.rank ?? 2), max };
  if (card.kind === 'oath') return { rank: max, max };
  return null;
}

interface FaceParts {
  text: CardText;
  glyph: SVGSVGElement | null;
  pips: { rank: number; max: number } | null;
  /** Null for a card with no skill (keepsakes): no Leaves / Uses lines at all. */
  links: { leaves: StateLink[]; uses: StateLink[] } | null;
}

/** Fills a card button, top to bottom, and returns its spoken label. */
function fillFace(doc: Document, b: HTMLElement, index: number, f: FaceParts): string {
  const { text, links } = f;
  if (text.chainLine) b.dataset.chain = '';
  b.append(keyBadge(doc, String(index + 1)));
  b.append(el(doc, 'span', 'gw-kicker', text.kicker));
  const head = el(doc, 'span', 'gw-head');
  if (f.glyph) head.append(bigGlyph(doc, f.glyph));
  const titles = el(doc, 'span', 'gw-titles');
  titles.append(el(doc, 'span', 'gw-title', text.title));
  if (f.pips) titles.append(rankPips(doc, f.pips.rank, f.pips.max));
  head.append(titles);
  b.append(head);
  if (text.body) b.append(el(doc, 'span', 'gw-body', text.body));
  const said = [text.kicker, text.title, text.body];
  if (links) {
    const grid = el(doc, 'span', 'gw-states');
    grid.append(el(doc, 'span', 'gw-states-label', 'Leaves'), stateLine(doc, links.leaves, 'for'));
    grid.append(el(doc, 'span', 'gw-states-label', 'Uses'), stateLine(doc, links.uses, 'from'));
    b.append(grid);
    said.push(stateWords('Leaves', links.leaves, 'for'), stateWords('Uses', links.uses, 'from'));
  }
  if (text.chainLine) {
    b.append(el(doc, 'span', 'gw-chain', text.chainLine));
    said.push(text.chainLine);
  }
  return `${index + 1}: ${said
    .filter(Boolean)
    .map((s) => s.replace(/[.!?]$/, ''))
    .join('. ')}`;
}

/**
 * One level-up card's face (exported for the dev scene and tests). `text` is `cardText`'s
 * output; the glyph, rank pips and the lit state chips come from the card and the build.
 */
export function cardFace(
  doc: Document,
  card: Card,
  text: CardText,
  index: number,
  build: BuildState,
): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-card');
  b.type = 'button';
  const keepsake = card.kind === 'keepsake' || card.kind === 'keepsake-rank';
  const vow = card.kind === 'skill' && card.skill !== undefined && isVow(card.skill);
  b.dataset.kind = keepsake
    ? 'keepsake'
    : vow
      ? 'vow'
      : card.kind === 'oath' || card.kind === 'endless'
        ? card.kind
        : 'skill';
  const glyph = keepsake
    ? card.keepsake
      ? keepsakeGlyph(doc, card.keepsake)
      : null
    : card.skill
      ? skillGlyph(doc, card.skill)
      : null;
  const links = !keepsake && card.skill ? stateLinks(card, text, build) : null;
  const label = fillFace(doc, b, index, { text, glyph, pips: cardRank(card), links });
  b.append(el(doc, 'span', 'gw-banished'));
  b.setAttribute('aria-label', label);
  return b;
}

// --------------------------------------------------------------------- level up

export interface LevelUpOptions {
  cards: readonly Card[];
  hud: RunHud | null;
  /** Rerolls and banishes left (default: from `hud`). */
  rerolls?: number;
  banishes?: number;
  /** False when a reroll could not change the hand. Defaults to the HUD model's `canReroll`. */
  canReroll?: boolean;
  /** Play the "Level up" banner and the deal (false after a reroll or banish). */
  intro: boolean;
  pick: (choice: Choice) => void;
  /** Called when banish mode turns on or off (for a sound). */
  onBanishMode?: (on: boolean) => void;
}

export function levelUpPanel(doc: Document, o: LevelUpOptions): PanelView {
  const p = panel(doc, 'level-up');
  if (o.intro) p.dataset.intro = '';
  const rerolls = Math.max(0, o.rerolls ?? o.hud?.rerolls ?? 0);
  const banishes = Math.max(0, o.banishes ?? o.hud?.banishes ?? 0);
  const build = buildOf(o.hud);
  p.append(el(doc, 'div', 'gw-banner', 'Level up'));
  const lede = el(doc, 'p', 'gw-lede');
  // A late build can leave one or two cards to deal: say so, so a short hand is not a surprise.
  const n = o.cards.length;
  const ask =
    n === 1
      ? 'One card is left to take.'
      : n === 2
        ? 'Two cards are left. Choose one.'
        : 'Choose one.';
  lede.textContent = o.hud ? `Level ${o.hud.level}. ${ask}` : ask;
  p.append(lede);

  let banishing = false;
  const row = el(doc, 'div', 'gw-cards');
  row.dataset.count = String(n);
  const faces: HTMLButtonElement[] = [];
  const banishable: boolean[] = [];
  let anyChain = false;
  o.cards.forEach((card, i) => {
    const text = cardCopy(card, build);
    if (text.chainLine) anyChain = true;
    const face = cardFace(doc, card, text, i, build);
    face.dataset.cardId = card.id;
    const can = canBanish(card);
    banishable.push(can);
    if (!can) face.dataset.nobanish = '';
    face.querySelector('.gw-banished')!.textContent = can ? 'Banish' : 'Cannot be banished';
    face.addEventListener('click', () => choose(i));
    faces.push(face);
    row.append(face);
  });
  p.append(row);
  // Say once, in gold, what gold means: the cards then teach chaining on their own.
  if (anyChain) {
    lede.append(' ', el(doc, 'span', 'gw-goldkey', 'Gold'), ' marks what works with your skills.');
  }

  const canBanishAny = banishes > 0 && banishable.includes(true);
  const actions = el(doc, 'div', 'gw-actions');
  // Reroll is grey when none are left, and when the dealer has nothing else to deal: a press
  // would hand back the same cards.
  const blocked = rerollBlock(rerolls, o.canReroll ?? o.hud?.canReroll ?? true);
  const reroll = btn(doc, 'Reroll', () => doReroll(), {
    key: 'R',
    left: rerolls,
    note: blocked && rerolls > 0 ? blocked : undefined,
  });
  reroll.disabled = blocked !== null;
  if (blocked) reroll.dataset.why = blocked;
  reroll.setAttribute(
    'aria-label',
    blocked && rerolls > 0
      ? `Reroll: ${blocked.toLowerCase()}. ${rerolls} left`
      : `Reroll: deal new cards. ${rerolls} left`,
  );
  const banish = btn(doc, 'Banish', () => setBanish(!banishing), { key: 'B', left: banishes });
  banish.disabled = !canBanishAny;
  banish.setAttribute(
    'aria-label',
    banishes > 0 && !canBanishAny
      ? `Banish: none of these cards can be banished. ${banishes} left`
      : `Banish: remove a card for the rest of the night. ${banishes} left`,
  );
  banish.setAttribute('aria-pressed', 'false');
  actions.append(reroll, banish);
  p.append(actions);
  const hint = el(doc, 'div', 'gw-hint', defaultHint());
  p.append(hint);

  function defaultHint(): string {
    const how = n > 1 ? `Press 1 to ${n}, or tap a card.` : 'Press 1, or tap the card.';
    const re =
      blocked && rerolls > 0
        ? n === 1
          ? 'This is the only card left, so Reroll is off.'
          : 'These are the only cards left, so Reroll is off.'
        : 'Reroll deals new cards.';
    return `${how} ${re} Banish removes one for the night.`;
  }

  function setBanish(on: boolean): void {
    if (on && !canBanishAny) return;
    if (banishing === on) return;
    banishing = on;
    flag(p, 'banish', on);
    banish.setAttribute('aria-pressed', on ? 'true' : 'false');
    hint.textContent = on
      ? `Pick a card to banish it for the rest of the night.${
          banishable.includes(false) ? ' Only new skills and keepsakes can be banished.' : ''
        } Esc to cancel.`
      : defaultHint();
    o.onBanishMode?.(on);
  }

  function choose(i: number): void {
    const card = o.cards[i];
    if (!card) return;
    if (!banishing) o.pick({ kind: 'card', cardId: card.id });
    else if (banishable[i]) o.pick({ kind: 'banish', cardId: card.id });
  }

  function doReroll(): void {
    if (!blocked) o.pick({ kind: 'reroll' });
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
      // R, B and Esc belong to this panel even when they do nothing, so they never fall through
      // to the night underneath.
      if (code === 'KeyR') {
        doReroll();
        return true;
      }
      if (code === 'KeyB') {
        setBanish(!banishing);
        return true;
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
  const build = buildOf(o.hud);
  p.append(el(doc, 'h2', 'gw-heading', 'Reliquary'));
  p.append(
    el(
      doc,
      'p',
      'gw-lede',
      o.union
        ? 'Take one thing. Or salvage it all for one more reroll.'
        : 'Take one. Or salvage both for one more reroll.',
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
    const union = o.union;
    const parts: readonly SkillId[] = UNION_PARTS[union] ?? [];
    const text = unionCopy(union, build);
    // The merged skills are gone after the union, so they light nothing on its card.
    const after: BuildState = {
      ...build,
      skills: build.skills.filter((s) => s.id !== union && !parts.includes(s.id)),
    };
    const b = el(doc, 'button', 'gw-card gw-union');
    b.type = 'button';
    b.dataset.union = union;
    const card: Card = { id: `skill:${union}`, kind: 'skill', skill: union, chainsWith: [] };
    const label = fillFace(doc, b, unionIndex, {
      text,
      glyph: SKILLS[union] ? skillGlyph(doc, union) : null,
      pips: null,
      links: SKILLS[union] ? stateLinks(card, text, after) : null,
    });
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => o.pick({ kind: 'union' }));
    faces.push(b);
    row.append(b);
  }
  p.append(row);
  const actions = el(doc, 'div', 'gw-actions');
  actions.append(btn(doc, 'Salvage: +1 reroll', () => o.pick({ kind: 'salvage' }), { key: 'S' }));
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
    const copy = riteCopy(id);
    const b = el(doc, 'button', 'gw-card');
    b.type = 'button';
    b.dataset.rite = id;
    b.append(keyBadge(doc, String(i + 1)), el(doc, 'span', 'gw-kicker', 'Rite'));
    const head = el(doc, 'span', 'gw-head');
    head.append(bigGlyph(doc, riteGlyph(doc, id)), el(doc, 'span', 'gw-title', copy.name));
    b.append(head, el(doc, 'span', 'gw-rule', copy.rule));
    if (copy.detail) b.append(el(doc, 'span', 'gw-detail', copy.detail));
    b.setAttribute('aria-label', `${i + 1}: ${copy.name}. ${copy.rule} ${copy.detail}`.trim());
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

export type EndBest = 'time' | 'level' | 'kills';

const BEST_WORDS: Record<EndBest, string> = {
  time: 'longest night',
  level: 'highest level',
  kills: 'most slain',
};

/** "New best: longest night, most slain." or null when the night beat none. */
export function bestLine(bests: readonly EndBest[] | undefined): string | null {
  if (!bests || bests.length === 0) return null;
  return `New best: ${bests.map((b) => BEST_WORDS[b]).join(', ')}.`;
}

export interface EndPanelOptions {
  result: RunResult;
  /** chainId → name, from tonight's chain events. Missing names fall back to the id. */
  chainNames?: ReadonlyMap<string, string>;
  /** The player ended the night from the pause menu. Defaults to a loss with no killer. */
  gaveUp?: boolean;
  /** Which of the player's bests this night beat (from the save), said in one gold line. */
  newBests?: readonly EndBest[];
  onAgain?: () => void;
  onTitle?: () => void;
}

/**
 * A build as a list: the six skills with rank or Oath (and endless ranks past it), the vow
 * marked as one, then keepsakes, gear and rites.
 */
export function buildList(doc: Document, build: BuildState): HTMLElement {
  const list = el(doc, 'div', 'gw-build');
  const entry = (svg: SVGSVGElement, name: string, detail: string) => {
    const e = el(doc, 'div', 'gw-entry');
    const i = el(doc, 'i');
    i.append(svg);
    const t = el(doc, 'span');
    t.append(el(doc, 'b', '', name));
    if (detail) t.append(doc.createTextNode(` ${detail}`));
    e.append(i, t);
    e.title = detail ? `${name} ${detail}` : name;
    list.append(e);
    return e;
  };
  for (const s of build.skills) {
    const data = SKILLS[s.id];
    const oath =
      s.oath === 'awakened' ? data?.awakened?.name : s.oath === 'oath' ? data?.oath?.name : null;
    const vow = isVow(s.id);
    let detail = oath ? `· ${oath}` : `· rank ${s.rank}`;
    // The vow sits outside the six; a union is one skill made of two.
    if (vow) detail = `· vow ${detail}`;
    else if (data?.special === 'union') detail = `· union ${detail}`;
    if (s.endless > 0) detail += ` · endless ${s.endless}`;
    const e = entry(skillGlyph(doc, s.id), skillName(s.id), detail);
    if (vow) e.dataset.vow = '';
  }
  for (const k of build.keepsakes) {
    entry(keepsakeGlyph(doc, k.id), keepsakeName(k.id), `· rank ${k.rank}`);
  }
  for (const slot of GEAR_SLOTS) {
    const id = build.gear[slot];
    if (id) entry(gearGlyph(doc, slot), gearName(id), '');
  }
  for (const r of build.rites) entry(riteGlyph(doc, r), riteCopy(r).name, '');
  return list;
}

export function endPanel(doc: Document, o: EndPanelOptions): PanelView {
  const r = o.result;
  const p = panel(doc, 'end');
  p.dataset.intro = '';
  p.dataset.won = r.won ? 'true' : 'false';
  p.dataset.gaveUp = (o.gaveUp ?? (!r.won && !r.death)) ? 'true' : 'false';
  const sheet = el(doc, 'div', 'gw-sheet gw-panel');
  const words = endCopy(r, o.gaveUp);
  sheet.append(el(doc, 'div', 'gw-banner', words.banner));
  // What ended the night, then when, measured against dawn.
  const lede = el(doc, 'p', 'gw-lede gw-cause');
  lede.append(el(doc, 'b', '', words.cause), ' ', doc.createTextNode(words.when));
  sheet.append(lede);
  if (words.tip) sheet.append(el(doc, 'p', 'gw-hint gw-tip', words.tip));
  const best = bestLine(o.newBests);
  if (best) sheet.append(el(doc, 'p', 'gw-best', best));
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
  for (const id of r.chainsSeen) {
    // The name from the chain table, behind the mark of the state the chain passes through.
    const c = chainCopy(id);
    const pill = el(doc, 'span');
    if (c) {
      const mark = el(doc, 'i');
      mark.append(stateMark(doc, c.state));
      pill.append(mark);
    }
    pill.append(doc.createTextNode(c?.name ?? o.chainNames?.get(id) ?? humanize(id)));
    chains.append(pill);
  }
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

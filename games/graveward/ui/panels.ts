/**
 * The choice panels: level-up cards, the reliquary, the rite pick, dawn and the end of the night.
 *
 * Each builder returns a `PanelView`: the element and a key handler. Builders never call the
 * rules; they report the player's pick as a `Choice` through `pick`. `openChoice` (index.ts)
 * pushes the view on the engine panel stack, gates input for a moment after it opens, and
 * forwards keys while it is the top panel.
 */
import { SKILLS } from '../content/skills';
import { SALVAGE_REROLLS } from '../rules/build';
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
  CHAIN_COUNT,
  canBanish,
  cardCopy,
  chainCopy,
  clock,
  endCopy,
  GEAR_SLOTS,
  gearCopy,
  gearLine,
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
import { gearItemGlyph, keepsakeGlyph, riteGlyph, skillGlyph, stateMark } from './glyphs';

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

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function orList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

function panel(doc: Document, kind: string): HTMLElement {
  const p = el(doc, 'div', 'gw-root gw-panel');
  p.dataset.panel = kind;
  return p;
}

/** The pad button that does what a key does in a panel (the shell maps X to R and Y to B). */
const PAD_FOR_KEY: Readonly<Record<string, string>> = { R: 'X', B: 'Y' };
/**
 * Pad X and Y as a panel hears them. The shell sends them as the keys R and B
 * (`game/pad-keys.ts`); `padCode` tells those from a real key press, so a letter on a keyboard
 * only does what its key cap says.
 */
export const PAD_X = 'PadX';
export const PAD_Y = 'PadY';

/** The code a panel gets for a key event: a key the shell sent for a pad button becomes that button. */
export function padCode(code: string, fromPlayer: boolean): string {
  if (fromPlayer) return code;
  if (code === 'KeyR') return PAD_X;
  if (code === 'KeyB') return PAD_Y;
  return code;
}

/**
 * A hint in three voices: keys, a pad, a finger. The stylesheet shows the one that fits what
 * the player last used (`.gw-for-keys`, `.gw-for-pad`, `.gw-for-touch`); `rest` is said to all.
 */
function setHint(
  doc: Document,
  hint: HTMLElement,
  keys: string,
  pad: string,
  touch: string,
  rest = '',
): void {
  hint.replaceChildren(
    el(doc, 'span', 'gw-for-keys', keys),
    el(doc, 'span', 'gw-for-pad', pad),
    el(doc, 'span', 'gw-for-touch', touch),
  );
  if (rest) hint.append(` ${rest}`);
}

/** A card's number cap. On a pad the focused card shows A in its place. */
function cardKey(doc: Document, index: number): HTMLElement {
  const b = keyBadge(doc, String(index + 1));
  b.dataset.pad = 'A';
  return b;
}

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
  opts: { key?: string; pad?: string; primary?: boolean; left?: number; note?: string } = {},
): HTMLButtonElement {
  const b = el(doc, 'button', 'gw-btn');
  b.type = 'button';
  if (opts.primary) b.dataset.primary = '';
  b.append(doc.createTextNode(label));
  if (opts.note !== undefined) b.append(el(doc, 'span', 'gw-count', opts.note));
  else if (opts.left !== undefined) b.append(el(doc, 'span', 'gw-count', `${opts.left} left`));
  if (opts.key) {
    const badge = keyBadge(doc, opts.key);
    if (opts.pad) badge.dataset.pad = opts.pad;
    b.append(badge);
  }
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
    // "for your [glyph] Passing Bell and [glyph] Pallbearers": the words are quiet, the skills
    // are yours, so they are the gold part, each with the glyph its slot wears.
    const group = el(doc, 'span', 'gw-link');
    const whose = el(doc, 'span', 'gw-with', `${word} your `);
    l.partners.forEach((name, i) => {
      if (i > 0) whose.append(i === l.partners.length - 1 ? ' and ' : ', ');
      const mine = el(doc, 'b', 'gw-mine');
      const id = l.partnerIds[i];
      if (id) {
        const g = el(doc, 'i');
        g.append(skillGlyph(doc, id));
        mine.append(g);
      }
      mine.append(name);
      whose.append(mine);
    });
    group.append(chip, whose);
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
  /** This card is the hand's best fit: the only one in gold (`bestMatch`). */
  best: boolean;
  /** Said first on the best card's gold line. */
  why?: string;
}

/** Your skills' names, as the card lines print them. */
function ownedNames(build: BuildState): string[] {
  return build.skills.map((s) => skillName(s.id));
}

/**
 * How many of your skills a card's line names: the count its "why" says. Falls back to the
 * rules' own list when the line names none (a keepsake, a vow), and is 0 with no line at all.
 */
export function fitCount(card: Card, text: CardText, owned: readonly string[] = []): number {
  if (!text.chainLine) return 0;
  let named = 0;
  for (const name of owned) if (text.chainLine.includes(name)) named++;
  return named > 0 ? named : Math.max(1, card.chainsWith.length);
}

/**
 * The skill the night began with (the first slot: the class's starter, or the Ossuary's first
 * skill), or null. Its school is the class's own.
 */
export function startOf(build: BuildState): SkillId | null {
  return build.skills[0]?.id ?? null;
}

/** What a card does for the skill you began with: grows it, works with it, or neither. */
export function startTie(card: Card, text: CardText, start: SkillId | null): 'own' | 'with' | '' {
  if (start === null) return '';
  if (card.skill === start) return card.kind === 'rank' || card.kind === 'oath' ? 'own' : '';
  if (card.chainsWith.includes(start)) return 'with';
  return text.chainLine?.includes(skillName(start)) ? 'with' : '';
}

/** Score added when a card grows the skill you began with, works with it, or is of its school. */
export const FIT_OWN = 6;
export const FIT_WITH_START = 3;
export const FIT_SCHOOL = 1;

/**
 * How strongly a card works with what you hold: 0 for not at all. More of your skills counts
 * most; on a tie a new skill (a chain you do not have yet) beats a rank, and a rank a keepsake.
 * `owned`: the names of your skills, as the card lines print them. `start`: the skill the night
 * began with. Gold leans to the class (critic w13: the Warden's first skill was left at 3% of
 * his damage): a rank of it, a card that works with it, and a skill of its school score more.
 */
export function matchScore(
  card: Card,
  text: CardText,
  owned: readonly string[] = [],
  start: SkillId | null = null,
): number {
  const n = fitCount(card, text, owned);
  const tie = startTie(card, text, start);
  if (n === 0 && tie !== 'own') return 0;
  const fresh = card.kind === 'skill' ? 2 : card.kind === 'oath' || card.kind === 'rank' ? 1 : 0;
  let s = n * 4 + fresh;
  if (tie === 'own') s += FIT_OWN;
  else if (tie === 'with') s += FIT_WITH_START;
  const school = start ? SKILLS[start]?.school : undefined;
  if (school && card.skill && card.skill !== start && SKILLS[card.skill]?.school === school) {
    s += FIT_SCHOOL;
  }
  return s;
}

/**
 * The one card of a hand that gold points at, or -1. Gold on every card says nothing, so it goes
 * to the strongest fit only (the first of equals); the others keep their line in plain words.
 */
export function bestMatch(
  cards: readonly Card[],
  texts: readonly CardText[],
  owned: readonly string[] = [],
  start: SkillId | null = null,
): number {
  let best = -1;
  let top = 0;
  cards.forEach((c, i) => {
    const s = texts[i] ? matchScore(c, texts[i]!, owned, start) : 0;
    if (s > top) {
      top = s;
      best = i;
    }
  });
  return best;
}

/** "Best fit: works with 3 of your skills.": why the gold card is gold, in plain words. */
export function bestWhy(n: number): string {
  return n > 1 ? `Best fit: works with ${n} of your skills.` : 'Best fit for your skills.';
}

/**
 * Why the gold card is gold, saying the class's pull when that is what won it: "Best fit: grows
 * Hearse Wheel, the skill you began with." Each line is true of the card.
 */
export function bestReason(
  card: Card,
  text: CardText,
  owned: readonly string[],
  start: SkillId | null,
): string {
  const tie = startTie(card, text, start);
  const n = fitCount(card, text, owned);
  if (tie === 'own' && start) {
    return `Best fit: grows ${skillName(start)}, the skill you began with.`;
  }
  if (tie === 'with' && start) {
    const more = n - 1;
    return more > 0
      ? `Best fit: works with ${skillName(start)}, your first skill, and ${more} more.`
      : `Best fit: works with ${skillName(start)}, your first skill.`;
  }
  return bestWhy(n);
}

/** Fills a card button, top to bottom, and returns its spoken label. */
function fillFace(doc: Document, b: HTMLElement, index: number, f: FaceParts): string {
  const { text, links } = f;
  if (text.chainLine) {
    if (f.best) b.dataset.chain = '';
    else b.dataset.match = '';
  } else if (f.best && f.why) {
    // Gold for a rank of the skill you began with, which may name no other skill.
    b.dataset.chain = '';
  }
  b.append(cardKey(doc, index));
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
  if (text.chainLine || (f.best && f.why)) {
    const foot = el(doc, 'span', 'gw-chain');
    // One column beside the diamond: why it is the best fit (gold card only), then the line.
    const words = el(doc, 'span', 'gw-chain-body');
    if (f.best && f.why) {
      words.append(el(doc, 'b', 'gw-why', f.why));
      said.push(f.why);
    }
    if (text.chainLine) {
      words.append(el(doc, 'span', 'gw-chain-text', text.chainLine));
      said.push(text.chainLine);
    }
    foot.append(words);
    b.append(foot);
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
  /** Gold for this card: true for the hand's best fit, false for a plain line. */
  best = true,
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
  const label = fillFace(doc, b, index, {
    text,
    glyph,
    pips: cardRank(card),
    links,
    best,
    why: best ? bestReason(card, text, ownedNames(build), startOf(build)) : undefined,
  });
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
  const texts = o.cards.map((card) => cardCopy(card, build));
  const best = bestMatch(o.cards, texts, ownedNames(build), startOf(build));
  o.cards.forEach((card, i) => {
    const text = texts[i]!;
    const face = cardFace(doc, card, text, i, build, i === best);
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
  // Say once, in gold, what gold means: the one card that fits your skills best. The others
  // still say what they work with, in plain words.
  if (best >= 0) {
    lede.append(' ', el(doc, 'span', 'gw-goldkey', 'Gold'), ' marks the best fit for your skills.');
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
  // Greyed with banishes left: say why, as Reroll does (only new skills and keepsakes can go).
  const banishWhy = banishes > 0 && !canBanishAny ? 'Only new skills and keepsakes' : null;
  const banish = btn(doc, 'Banish', () => setBanish(!banishing), {
    key: 'B',
    left: banishes,
    note: banishWhy ?? undefined,
  });
  banish.disabled = !canBanishAny;
  if (banishWhy) banish.dataset.why = banishWhy;
  banish.setAttribute(
    'aria-label',
    banishes > 0 && !canBanishAny
      ? `Banish: none of these cards can be banished. ${banishes} left`
      : `Banish: remove a card for the rest of the night. ${banishes} left`,
  );
  banish.setAttribute('aria-pressed', 'false');
  actions.append(reroll, banish);
  p.append(actions);
  const hint = el(doc, 'div', 'gw-hint');
  defaultHint();
  p.append(hint);

  function defaultHint(): void {
    const re =
      blocked && rerolls > 0
        ? n === 1
          ? 'This is the only card left, so Reroll is off.'
          : 'These are the only cards left, so Reroll is off.'
        : 'Reroll deals new cards.';
    setHint(
      doc,
      hint,
      n > 1 ? `Press 1 to ${n}, or tap a card.` : 'Press 1, or tap the card.',
      n > 1 ? 'Stick to look, A to take.' : 'A to take it.',
      n > 1 ? 'Tap a card to take it.' : 'Tap the card to take it.',
      `${re} Banish removes one for the night.`,
    );
  }

  function setBanish(on: boolean): void {
    if (on && !canBanishAny) return;
    if (banishing === on) return;
    banishing = on;
    flag(p, 'banish', on);
    banish.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) {
      setHint(
        doc,
        hint,
        'Esc to cancel.',
        'Y to cancel.',
        'Tap Banish again to cancel.',
        `Pick a card to banish it for the rest of the night.${
          banishable.includes(false) ? ' Only new skills and keepsakes can be banished.' : ''
        }`,
      );
    } else defaultHint();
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
      if (code === 'KeyR' || code === PAD_X) {
        doReroll();
        return true;
      }
      if (code === 'KeyB' || code === PAD_Y) {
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

/**
 * The reliquary's first line. Salvage is only said when a piece on offer would push off one you
 * wear: with every slot it touches empty, there is nothing to salvage (critic w13).
 */
export function reliquaryLede(
  items: readonly GearId[],
  worn: Partial<Record<GearSlot, GearId>>,
  union: boolean,
): string {
  const ask = union ? 'Choose one.' : 'Choose one to wear.';
  const swaps = items.some((id) => {
    const slot = slotOf(id);
    const cur = slot ? worn[slot] : undefined;
    return cur !== undefined && cur !== id;
  });
  return swaps ? `${ask} A piece you take off is salvaged for a reroll.` : ask;
}

export function reliquaryPanel(doc: Document, o: ReliquaryOptions): PanelView {
  const p = panel(doc, 'reliquary');
  p.dataset.intro = '';
  const build = buildOf(o.hud);
  p.append(el(doc, 'h2', 'gw-heading', 'Reliquary'));
  p.append(el(doc, 'p', 'gw-lede', reliquaryLede(o.items, o.hud?.gear ?? {}, o.union !== null)));
  const row = el(doc, 'div', 'gw-cards');
  const faces: HTMLButtonElement[] = [];
  o.items.forEach((id, i) => {
    const copy = gearCopy(id);
    const slot = slotOf(id);
    const b = el(doc, 'button', 'gw-card gw-item');
    b.type = 'button';
    b.dataset.gearId = id;
    b.append(cardKey(doc, i));
    const sl = el(doc, 'span', 'gw-slotline');
    if (slot) {
      const g = el(doc, 'span', 'gw-bigglyph');
      g.append(gearItemGlyph(doc, id, slot));
      sl.append(g, doc.createTextNode(SLOT_NAME[slot]));
    } else {
      sl.append(doc.createTextNode('Gear'));
    }
    b.append(sl);
    b.append(el(doc, 'span', 'gw-title', gearName(id)));
    // A reliquary cannot be turned down, so every piece says the whole trade: what you gain,
    // what you give up for it, and what the old piece pays.
    const gain = el(doc, 'span', 'gw-trade');
    gain.dataset.trade = 'gain';
    gain.append(
      el(doc, 'i', 'gw-trade-k', 'You gain'),
      el(doc, 'span', 'gw-body', copy?.text ?? 'Its use is not yet known.'),
    );
    const needs = copy?.requires ?? [];
    const idle = needs.length > 0 && !build.skills.some((s) => needs.includes(s.id));
    if (idle) {
      gain.append(
        el(
          doc,
          'span',
          'gw-trade-warn',
          `Does nothing until you own ${orList(needs.map(skillName))}.`,
        ),
      );
    }
    // Gold: the skills you own that this piece works with (only once it can work at all).
    const yours = idle
      ? []
      : (copy?.touches ?? []).filter((t) => build.skills.some((s) => s.id === t));
    let withSaid = '';
    if (yours.length > 0) {
      const line = el(doc, 'span', 'gw-trade-with', 'Works with your ');
      yours.forEach((sid, k) => {
        if (k > 0) line.append(k === yours.length - 1 ? ' and ' : ', ');
        const mine = el(doc, 'b', 'gw-mine');
        const g = el(doc, 'i');
        g.append(skillGlyph(doc, sid));
        mine.append(g, skillName(sid));
        line.append(mine);
      });
      gain.append(line);
      b.dataset.matches = '';
      withSaid = ` Works with your ${joinNames(yours.map(skillName))}.`;
    }
    b.append(gain);
    const current = slot ? (o.hud?.gear[slot] ?? null) : null;
    const lose = el(doc, 'span', 'gw-trade');
    const cost = copy?.cost ?? '';
    let said = '';
    if (cost) said += ` You give up: ${cost}`;
    if (slot && current && current !== id) {
      lose.dataset.trade = 'lose';
      const cur = gearCopy(current);
      lose.append(el(doc, 'i', 'gw-trade-k', 'You give up'));
      // The piece's own price first, then the piece it pushes off.
      if (cost) lose.append(el(doc, 'span', 'gw-trade-cost', cost));
      lose.append(el(doc, 'b', 'gw-trade-name', gearName(current)));
      if (cur) lose.append(el(doc, 'span', 'gw-body', gearLine(current)));
      lose.append(
        el(doc, 'span', 'gw-trade-pay', `Salvaged: +${plural(SALVAGE_REROLLS, 'reroll')}`),
      );
      said += ` You give up ${gearName(current)}: ${cur ? gearLine(current) : ''} Salvaged for ${plural(SALVAGE_REROLLS, 'reroll')}.`;
    } else if (slot && cost) {
      lose.dataset.trade = 'lose';
      lose.append(
        el(doc, 'i', 'gw-trade-k', 'You give up'),
        el(doc, 'span', 'gw-trade-cost', cost),
        el(doc, 'span', 'gw-trade-pay', `Your ${SLOT_NAME[slot].toLowerCase()} slot is empty.`),
      );
    } else if (slot) {
      lose.dataset.trade = 'free';
      lose.append(
        el(doc, 'i', 'gw-trade-k', 'You give up'),
        el(
          doc,
          'b',
          'gw-trade-name',
          `Nothing: your ${SLOT_NAME[slot].toLowerCase()} slot is empty`,
        ),
      );
      said = ' You give up nothing.';
    }
    b.append(lose);
    b.setAttribute(
      'aria-label',
      `${i + 1}: ${gearName(id)}. ${copy?.text ?? ''}${withSaid}${said}`,
    );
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
      best: true,
    });
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => o.pick({ kind: 'union' }));
    faces.push(b);
    row.append(b);
  }
  p.append(row);
  // No way out but a pick: no Salvage, no skip, no close. The panel is modal and Esc is not read.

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
  // The first rite is chosen at dusk, before the night: its own step, with the yard still.
  if (!second) {
    p.dataset.dusk = '';
    p.append(el(doc, 'div', 'gw-dusk-kicker', 'Dusk'));
  } else p.dataset.midnight = '';
  p.append(el(doc, 'h2', 'gw-heading', second ? 'Midnight rite' : 'Choose a rite'));
  p.append(
    el(
      doc,
      'p',
      'gw-lede',
      second
        ? 'It is midnight. A second rite joins your first for the rest of the night.'
        : 'One rule of tonight is yours to change. Then the night begins.',
    ),
  );
  const row = el(doc, 'div', 'gw-cards');
  const faces: HTMLButtonElement[] = [];
  o.rites.forEach((id, i) => {
    const copy = riteCopy(id);
    const b = el(doc, 'button', 'gw-card');
    b.type = 'button';
    b.dataset.rite = id;
    b.append(cardKey(doc, i), el(doc, 'span', 'gw-kicker', 'Rite'));
    const head = el(doc, 'span', 'gw-head');
    head.append(bigGlyph(doc, riteGlyph(doc, id)), el(doc, 'span', 'gw-title', copy.name));
    b.append(head, el(doc, 'span', 'gw-rule', copy.rule));
    if (copy.detail) b.append(el(doc, 'span', 'gw-detail', copy.detail));
    if (copy.feel) b.append(el(doc, 'span', 'gw-feel', copy.feel));
    b.setAttribute(
      'aria-label',
      `${i + 1}: ${copy.name}. ${copy.rule} ${copy.detail} ${copy.feel}`.trim(),
    );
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
  const leave = btn(doc, 'Leave', () => o.pick({ kind: 'leave' }), {
    key: '1',
    pad: 'A',
    primary: true,
  });
  actions.append(leave);
  if (o.nextExitAt !== null) {
    actions.append(btn(doc, 'Stay', () => o.pick({ kind: 'stay' }), { key: '2', pad: 'Y' }));
  }
  sheet.append(actions);
  p.append(sheet);
  return {
    element: p,
    focus: leave,
    key(code) {
      // 1 and 2 (or Enter on the lit button): never a letter that also moves the Warden.
      const i = digitIndex(code);
      if (i === 0) {
        o.pick({ kind: 'leave' });
        return true;
      }
      // Y on a pad (sent as B). Leave is the lit button, so A leaves.
      if ((i === 1 || code === PAD_Y) && o.nextExitAt !== null) {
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
  /** One more plain line under the bests (the Ossuary's remembrance). */
  note?: string;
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
    if (id) entry(gearItemGlyph(doc, id, slot), gearName(id), '');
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
  if (o.note) sheet.append(el(doc, 'p', 'gw-lede gw-end-note', o.note));
  const stats = el(doc, 'div', 'gw-stats');
  const stat = (v: string, label: string) => {
    const s = el(doc, 'div', 'gw-stat');
    s.append(el(doc, 'b', '', v), el(doc, 'small', '', label));
    stats.append(s);
  };
  stat(clock(r.time), 'Time');
  stat(String(r.level), 'Level');
  stat(String(r.kills), 'Slain');
  // Two different counts, so each is named: how many fired, and how many kinds were found.
  stat(String(r.chainsFired), 'Chains fired');
  stat(`${r.chainsSeen.length} of ${CHAIN_COUNT}`, 'Kinds found');
  sheet.append(stats);
  sheet.append(el(doc, 'div', 'gw-section', 'Your build'));
  sheet.append(buildList(doc, r.build));
  sheet.append(el(doc, 'div', 'gw-section', 'Kinds of chain you found'));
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

/**
 * The in-night HUD: life and Guard, level and XP, six skill slots (glyph, rank pips, a cooldown
 * shade that drains, a flash when the skill casts, a gold link when it takes part in a chain),
 * the dawn clock, kills, what you carry (named, and explained once when you gain it), the
 * elite/boss plate, damage numbers, hurt numbers, the one-off lines (a first chain, an elite
 * rising) and the first night's prompts (`teach.ts`).
 *
 * The HUD owns reserved bands of the screen (`bands.ts`): its own lines sit in the banner band,
 * and a damage number that would start or end in a band is not spawned.
 *
 * Every DOM write is cached: `update` compares against the last value written and quantizes
 * fractions to a fixed string table, so a steady frame writes nothing and allocates nothing.
 * Movement is transforms and opacity only (CSS variables on transforms, Web Animations for the
 * one-shot flashes); nothing here reads layout.
 */

import {
  type AnchorCamera,
  type Anchors,
  createFloats,
  type Floats,
} from '@thunderclap-engine/engine/ui';
import { attackWords } from '../content/codex';
import { SKILLS } from '../content/skills';
import type {
  EnemyKind,
  GearId,
  GearSlot,
  HurtAttack,
  KeepsakeId,
  RiteId,
  RunEvent,
  RunHud,
  SkillId,
  StateId,
} from '../rules/types';
import { STATE_COLOR } from '../rules/types';
import { HERO } from '../rules/world';
import { bandsFor, type HudBands } from './bands';
import {
  CHAIN_COUNT,
  chainCopy,
  chainHalvesLine,
  clock,
  eliteName,
  GEAR_SLOTS,
  gearLine,
  gearName,
  isVow,
  keepsakeName,
  keepsakeText,
  riteCopy,
  SKILL_SLOTS,
  SLOT_NAME,
  skillMaxRank,
  skillName,
} from './copy';
import { el, flag, fractionTable, numStr, quantize } from './dom';
import {
  emptyGlyph,
  gearGlyph,
  gearItemGlyph,
  keepsakeGlyph,
  riteGlyph,
  skillGlyph,
  stateMark,
} from './glyphs';
import { KEEP_PAD_X, KEEP_PAD_Y } from './keepout';
import { createPointer, type PointerBox, type PointerView } from './pointer';
import { shared, type UiShared } from './shared';
import { ensureUiStyles } from './style';
import { buildTeach } from './teach';

/** What `createHud` needs from the game context (the engine overlay). */
export interface HudCtx {
  ui: {
    layers: { hud: HTMLElement };
    floats(camera?: () => AnchorCamera, opts?: { max?: number; life?: number }): Floats;
    /**
     * The overlay's anchors. Given, the numbers float in their own layer, clipped round the HUD
     * and the hero (see `NUMBER_PAD`); without it (a test), they go on `floats`.
     */
    anchors?(camera?: () => AnchorCamera): Anchors;
  };
}

const BAR_STEPS = 200;
const BAR = fractionTable(BAR_STEPS);
/** Seconds between two chain-payoff numbers: a payoff due sooner waits (and keeps counting). */
const PAY_GAP = 0.3;
const HIDE_STEPS = 40;
const HIDE = fractionTable(HIDE_STEPS);
/** Under this share of life the screen's edge and the life orb throb (and faster under `DIRE_LIFE`). */
export const LOW_LIFE = 0.3;
export const DIRE_LIFE = 0.15;
/** How long "Hide closed" stays up after the hide last turned a blow. */
const HIDE_TOLD_SECONDS = 1.2;
const CD_STEPS = 60;
const CD = fractionTable(CD_STEPS);
const SLOT_COUNT = SKILL_SLOTS;
const KEEP_COUNT = 4;
const MAX_PIPS = 6;
/**
 * Damage numbers, so a crowd never becomes a wall of them: hits on one of the dead inside
 * `MERGE_FIRST` seconds are one number, the same target speaks again only after `MERGE_NEXT`,
 * at most `FLOATS_PER_SECOND` are born (a crit or a chain's payoff may jump the queue), and at
 * most `FLOATS_LIVE_MAX` are up at once (small chip numbers stop at `FLOATS_CHIP_MAX`).
 */
const MERGE_SLOTS = 32;
const MERGE_FIRST = 0.1;
const MERGE_NEXT = 0.45;
const FLOATS_PER_SECOND = 11;
const FLOAT_BURST = 4;
const FLOATS_LIVE_MAX = 14;
const FLOATS_CHIP_MAX = 7;
/** A merged number under this share of the running average is a chip: small and dim. */
const CHIP_SHARE = 0.7;
/**
 * A chain's payoff: every hit by the chain's second skill this near where it fired, this soon,
 * is summed into one number for the chain, said when the mark runs out.
 */
const CHAIN_MARKS = 6;
const CHAIN_MARK_R2 = 3.5 * 3.5;
const CHAIN_MARK_SECONDS = 0.45;
/**
 * Numbers keep off the hero, so you can always see yourself: nothing is born where it would sit
 * or rise over the hero's pocket, the hero and `POCKET_M` metres round, `POCKET_H` tall. Until
 * the hero's place is known, the middle of the frame stands in for it.
 */
const POCKET_M = 1;
const POCKET_H = 2.3;
const HERO_BOX_X = 0.045;
const HERO_BOX_TOP = 0.36;
const HERO_BOX_BOTTOM = 0.57;
/**
 * The one-off line and the chain name have two homes: the banner band under the top band, and
 * just over the bottom band (`HOME_LOW_GAP` above it). Neither may cover the hero or the lunge
 * that starts at his feet (critic w13: "Crushed in place" across the lane that killed him), so
 * each takes the home clear of his pocket, padded as the labels' keep-out (`keepout.ts`). The
 * chain name, short and frequent, prefers the low home over the skill bar its chain lit; the line
 * prefers the banner band, and never goes low while a first-night prompt stands there.
 */
const HOME_LOW_GAP = 0.015;
const TAG_TOP = 0.015;
/** A chain's payoff born in the pocket is moved out to this far from the hero, not dropped. */
const PAY_NUDGE_M = 2.4;
/**
 * The number layer is clipped round every HUD piece (life orb, Guard, skill bar, the top row,
 * notes and marks) and the pocket, padded by this many px, so a number that drifts with the
 * camera after it is born still never crosses them. The clip is re-measured every `CLIP_EVERY`
 * seconds, and redrawn only when a hole moved.
 */
const NUMBER_PAD = 8;
const CLIP_EVERY = 0.2;
const HOLE_MAX = 16;
const LINE_SECONDS = 3.2;
/** The first time a chain fires it is named big and stays; after that, small and brief. */
const FIRST_CHAIN_SECONDS = 4.5;
const TAG_SECONDS = 1.3;
/** A storm of chains shows at most one small name every `TAG_GAP`, each chain once a `TAG_REPEAT`. */
const TAG_GAP = 2.5;
const TAG_REPEAT = 12;
/**
 * Damage numbers stay out of the colour language: no state hue, and not gold (gold means
 * "yours / this matches"). A hit is parchment; a crit is the same ink, whiter and bigger.
 */
const HIT_COLOR = '#d9cfb8';
const CRIT_COLOR = '#fffaf0';
/** Shared spawn options: the engine reads them and keeps nothing, so a hit allocates nothing. */
const HIT_FLOAT = { crit: false, color: HIT_COLOR, size: 1 } as const;
/** A crit is whiter and a touch bigger, never as big as a chain's payoff, and does not pop. */
const CRIT_FLOAT = { crit: false, color: CRIT_COLOR, size: 1.12 } as const;
const CHIP_FLOAT = { crit: false, color: '#c2bba8', size: 0.8, life: 0.6, rise: 30 } as const;
/**
 * A chain's payoff is the one number that wears a state's colour: it is that state being
 * spent, so the colour tells the truth (D-010: no other hue). It is the chain's whole damage in
 * one number, and its size grows a little with that sum against an ordinary hit
 * (`PAY_TIER_SHARE`), capped at `PAY_SIZE_MAX` times an ordinary hit (critic w11, problem 5:
 * big numbers hid the fight). Its colour and its longer life say it, not its size; no pop.
 */
const STATE_ORDER: readonly StateId[] = ['grave', 'pinned', 'candlelight', 'named'];
/** Upper bounds of the sum over the running average hit, for each size tier but the last. */
export const PAY_TIER_SHARE: readonly number[] = [1.5, 3, 6];
export const PAY_SIZE_MAX = 1.3;
const PAY_TIER_LOOK: readonly { size: number; life: number; rise: number }[] = [
  { size: 1.12, life: 0.9, rise: 40 },
  { size: 1.18, life: 1, rise: 44 },
  { size: 1.24, life: 1.1, rise: 48 },
  { size: PAY_SIZE_MAX, life: 1.2, rise: 52 },
];
/** `PAY_FLOAT[state][tier]`, made once: spawning one allocates nothing. */
const PAY_FLOAT = STATE_ORDER.map((id) =>
  PAY_TIER_LOOK.map((t) => ({ crit: false, color: STATE_COLOR[id], ...t })),
);
/**
 * While the Bell-Eater is up its warnings are the loudest thing on screen (D-020), so the numbers
 * step down: smaller, dimmer, without the crit's pop and glow, and fewer at once. A chain's
 * payoff keeps its state colour and its tiers, the one number still a little bigger than a hit,
 * but no payoff is bigger than an ordinary hit's size away from the boss.
 */
export const BOSS_FLOAT_LIVE_MAX = 8;
const BOSS_HIT_FLOAT = { crit: false, color: '#a39b88', size: 0.75 } as const;
const BOSS_CRIT_FLOAT = { crit: false, color: '#c9c0ab', size: 0.95 } as const;
const BOSS_CHIP_FLOAT = { crit: false, color: '#8a8476', size: 0.6, life: 0.5, rise: 24 } as const;
const BOSS_PAY_SIZE: readonly number[] = [0.9, 0.95, 1, 1];
const BOSS_PAY_FLOAT = STATE_ORDER.map((id) =>
  PAY_TIER_LOOK.map((t, i) => ({
    crit: false,
    color: STATE_COLOR[id],
    size: BOSS_PAY_SIZE[i] ?? 1,
    life: t.life * 0.85,
    rise: t.rise,
  })),
);
/** The size tier for a chain's sum, given the running average hit (0 before any). */
export function payTier(sum: number, avg: number): number {
  if (avg <= 0) return 1;
  const r = sum / avg;
  let t = 0;
  while (t < PAY_TIER_SHARE.length && r >= (PAY_TIER_SHARE[t] ?? 0)) t++;
  return t;
}
/** About half a big number's width and height, as fractions of the frame. */
const NUMBER_HALF_W = 0.035;
const NUMBER_HALF_H = 0.035;
/** How far a damage number rises over its life, as a fraction of the frame height. */
const FLOAT_RISE = 0.08;
/** Guard at its cap fills the meter. */
const GUARD_CAP = HERO.guardCapMax;
/** Guard is first drawn when it takes this many percent off a hit. */
const GUARD_SHOW = 5;
const GAIN_SECONDS = 5.5;
/** A slot flashes at most this often, and links at most this often (seconds). */
const FLASH_GAP = 0.2;
const LINK_GAP = 0.5;
/** A skill's name shows over its slot for its first casts, so the glyph gets a name. */
const NAMED_CASTS = 2;

// One-shot animations: shared keyframes and options, so a flash allocates only its Animation.
const FLASH_KEYS: Keyframe[] = [
  { opacity: 0.9, transform: 'scale(0.82)' },
  { opacity: 0, transform: 'scale(1.42)' },
];
const FLASH_OPTS: KeyframeAnimationOptions = { duration: 420, easing: 'ease-out' };
const POP_KEYS: Keyframe[] = [{ transform: 'scale(1.22)' }, { transform: 'scale(1)' }];
const POP_OPTS: KeyframeAnimationOptions = { duration: 260, easing: 'ease-out' };
const RING_KEYS: Keyframe[] = [
  { opacity: 0, transform: 'scale(1.3)' },
  { opacity: 1, transform: 'scale(1)', offset: 0.14 },
  { opacity: 1, transform: 'scale(1)', offset: 0.7 },
  { opacity: 0, transform: 'scale(1)' },
];
const RING_OPTS: KeyframeAnimationOptions = { duration: 1600, easing: 'ease-out' };
const NAME_KEYS: Keyframe[] = [
  { opacity: 0, transform: 'translate(-50%, 5px)' },
  { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.08 },
  { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.84 },
  { opacity: 0, transform: 'translate(-50%, -3px)' },
];
const NAME_LONG: KeyframeAnimationOptions = { duration: 4200, easing: 'linear' };
const NAME_SHORT: KeyframeAnimationOptions = { duration: 1700, easing: 'linear' };
const PULSE_KEYS: Keyframe[] = [
  { transform: 'scale(1.5)', textShadow: '0 0 16px currentColor' },
  { transform: 'scale(1)', textShadow: '0 0 0 transparent' },
];
const PULSE_OPTS: KeyframeAnimationOptions = { duration: 900, easing: 'ease-out' };
/** A shard mending you: a pale wash rises through the life orb, and the amount floats beside it. */
const MEND_WASH_KEYS: Keyframe[] = [
  { opacity: 0, transform: 'translateY(70%)' },
  { opacity: 0.9, transform: 'translateY(10%)', offset: 0.35 },
  { opacity: 0, transform: 'translateY(-45%)' },
];
const MEND_WASH_OPTS: KeyframeAnimationOptions = { duration: 750, easing: 'ease-out' };
const MEND_WASH_CALM: Keyframe[] = [{ opacity: 0.45 }, { opacity: 0 }];
const MEND_TAG_KEYS: Keyframe[] = [
  { opacity: 0, transform: 'translateY(6px)' },
  { opacity: 1, transform: 'translateY(0)', offset: 0.14 },
  { opacity: 1, transform: 'translateY(-5px)', offset: 0.72 },
  { opacity: 0, transform: 'translateY(-11px)' },
];
const MEND_TAG_OPTS: KeyframeAnimationOptions = { duration: 1400, easing: 'ease-out' };
/** The orb's rim lifts pale with it (the low-life throb is red; this is the shards' pale). */
const MEND_RIM_KEYS: Keyframe[] = [
  { boxShadow: '0 0 0 2px #0b0c10, 0 0 0 3px #e4eeff00, 0 0 0 #e4eeff00' },
  { boxShadow: '0 0 0 2px #0b0c10, 0 0 0 3px #e4eeffcc, 0 0 20px #e4eeff99', offset: 0.3 },
  { boxShadow: '0 0 0 2px #0b0c10, 0 0 0 3px #e4eeff00, 0 0 0 #e4eeff00' },
];
/**
 * Shard mending is shown once it adds up to `MEND_SHOW` life within `MEND_WINDOW` seconds (a
 * sweep of shards is one pulse), and no more often than every `MEND_GAP` seconds. Nearly whole,
 * shards mend almost nothing (D-018), so the pulse means you were badly hurt.
 */
const MEND_SHOW = 1;
const MEND_WINDOW = 1.2;
const MEND_GAP = 0.7;
/**
 * The "+N life" words by the orb are for a real mend only (critic w13: a "+1 life" that was up
 * almost all the time was noise): at least `MEND_TAG_MIN` life, or `MEND_TAG_SHARE` of full life
 * if that is more, and then not again for `MEND_TAG_GAP` seconds. Smaller mends still lift the
 * orb's pale wash, so a rise in life always has a mark.
 */
export const MEND_TAG_MIN = 3;
export const MEND_TAG_SHARE = 0.03;
export const MEND_TAG_GAP = 5;

function animate(e: HTMLElement, keys: Keyframe[], opts: KeyframeAnimationOptions): void {
  if (typeof e.animate === 'function') e.animate(keys, opts);
}

const PCT: string[] = [];
/** "27%", cached. */
function pctStr(n: number): string {
  const i = Math.max(0, Math.min(100, Math.round(n)));
  let v = PCT[i];
  if (v === undefined) {
    v = `${i}%`;
    PCT[i] = v;
  }
  return v;
}

interface SlotEls {
  root: HTMLElement;
  glyph: HTMLElement;
  cd: HTMLElement;
  flash: HTMLElement;
  ring: HTMLElement;
  mark: HTMLElement;
  markState: StateId | null;
  name: HTMLElement;
  /** Index among the six, or -1 for the vow. */
  index: number;
  casts: number;
  flashAt: number;
  linkAt: number;
  pips: HTMLElement[];
  id: SkillId | null;
  rank: number;
  oath: string | null;
  cdq: number;
}

interface ChipEls {
  root: HTMLElement;
  glyph: HTMLElement;
  name: HTMLElement;
  pips: HTMLElement[];
  id: string | null;
  rank: number;
}

/** The two fields of `RunView` the boss plate reads. */
export interface BossHideView extends PointerView {
  readonly bossHide01?: number;
  readonly bossAbsorbT?: number;
}

export interface HudView {
  readonly root: HTMLElement;
  /** Where the pointer to places stands (fractions of the frame), for the threat marks. */
  readonly pointerBox: PointerBox;
  /** `boss` is the run's view (or its two hide fields): the Bell-Eater's hide, shown on its plate. */
  update(hud: RunHud, camera: AnchorCamera, boss?: BossHideView): void;
  onEvents(events: readonly RunEvent[], count: number, camera: AnchorCamera): void;
  show(): void;
  hide(): void;
  dispose(): void;
  /** Re-reads the shared config (pause button, damage numbers). */
  refresh(): void;
  /**
   * A one-off line that explains something new (a class's passive), in the Guard line's place.
   * Waits for any first-night prompt and any line already up: false means try again later.
   */
  tell(small: string, big: string, sub?: string, seconds?: number): boolean;
}

function glyphBox(doc: Document, svg: SVGSVGElement): HTMLElement {
  const box = el(doc, 'span', 'gw-glyph');
  box.append(svg);
  return box;
}

function pipsRow(doc: Document, n: number): { row: HTMLElement; pips: HTMLElement[] } {
  const row = el(doc, 'span', 'gw-pips');
  const pips: HTMLElement[] = [];
  for (let i = 0; i < n; i++) {
    const p = el(doc, 'i', 'gw-pip');
    row.append(p);
    pips.push(p);
  }
  return { row, pips };
}

function setPips(pips: HTMLElement[], rank: number, max: number, oath: boolean): void {
  for (let i = 0; i < pips.length; i++) {
    const p = pips[i]!;
    const on = i < rank;
    p.hidden = i >= max;
    flag(p, 'on', on);
    flag(p, 'oath', oath && i === max - 1);
  }
}

function makeOrb(doc: Document, kind: 'life' | 'guard', label: string) {
  const wrap = el(doc, 'div', 'gw-orbwrap');
  wrap.dataset.kind = kind;
  const orb = el(doc, 'div', 'gw-orb');
  orb.setAttribute('role', 'meter');
  orb.setAttribute('aria-label', label);
  orb.setAttribute('aria-valuemin', '0');
  orb.setAttribute('aria-valuemax', '100');
  const trail = el(doc, 'i', 'gw-orb-trail');
  const fill = el(doc, 'i', 'gw-orb-fill');
  const gloss = el(doc, 'i', 'gw-orb-gloss');
  orb.append(trail, fill, gloss);
  // The figure sits over the fill: life as a whole number, with the most it can be under it.
  const num = el(doc, 'b', 'gw-orb-num');
  const max = el(doc, 'small', 'gw-orb-max');
  const figure = el(doc, 'span', 'gw-orb-figure');
  figure.append(num, max);
  figure.hidden = kind !== 'life';
  orb.append(figure);
  wrap.append(orb, el(doc, 'small', 'gw-orb-label', label));
  return { wrap, orb, trail, fill, num, max, figure, q: -1 };
}

export function buildHud(ctx: HudCtx): HudView {
  const host = ctx.ui.layers.hud;
  const doc = host.ownerDocument;
  ensureUiStyles(doc);
  const share: UiShared = shared(ctx);

  const root = el(doc, 'div', 'gw-root gw-hud');
  root.setAttribute('aria-hidden', 'false');

  // ----- top row
  const top = el(doc, 'div', 'gw-top');
  const carried = el(doc, 'div', 'gw-carried');
  // Only what you hold is drawn, each thing with its name under it: no rows of empty boxes.
  const keepRow = el(doc, 'div', 'gw-row');
  keepRow.dataset.row = 'keepsakes';
  keepRow.hidden = true;
  const keeps: ChipEls[] = [];
  for (let i = 0; i < KEEP_COUNT; i++) {
    const chip = el(doc, 'span', 'gw-chip');
    chip.dataset.empty = '';
    const box = el(doc, 'span', 'gw-chip-box');
    const glyph = glyphBox(doc, emptyGlyph(doc));
    const { row, pips } = pipsRow(doc, 3);
    box.append(glyph, row);
    const name = el(doc, 'small', 'gw-chip-name');
    chip.append(box, name);
    keepRow.append(chip);
    keeps.push({ root: chip, glyph, name, pips, id: null, rank: 0 });
  }
  const gearRow = el(doc, 'div', 'gw-row');
  gearRow.dataset.row = 'gear';
  gearRow.hidden = true;
  const gears = new Map<
    GearSlot,
    { root: HTMLElement; box: HTMLElement; name: HTMLElement; id: GearId | null }
  >();
  for (const slot of GEAR_SLOTS) {
    const chip = el(doc, 'span', 'gw-chip');
    chip.dataset.empty = '';
    chip.setAttribute('aria-label', `${SLOT_NAME[slot]}: empty`);
    const box = el(doc, 'span', 'gw-chip-box');
    box.append(glyphBox(doc, gearGlyph(doc, slot)));
    const name = el(doc, 'small', 'gw-chip-name');
    chip.append(box, name);
    gearRow.append(chip);
    gears.set(slot, { root: chip, box, name, id: null });
  }
  let keepCount = -1;
  let gearCount = -1;
  const riteLine = el(doc, 'div', 'gw-rite');
  riteLine.hidden = true;
  const riteIds: RiteId[] = [];
  // What you just gained, in words, once: the glyph in the row above then has a meaning.
  const gain = el(doc, 'div', 'gw-gain');
  gain.setAttribute('role', 'status');
  const gainKicker = el(doc, 'small');
  const gainTitle = el(doc, 'b');
  const gainText = el(doc, 'span');
  gain.append(gainKicker, gainTitle, gainText);
  let gainLeft = 0;
  /** False until the first model has been drawn: what a night starts with is not "gained". */
  let primed = false;
  carried.append(keepRow, gearRow, riteLine);

  const centre = el(doc, 'div', 'gw-centre');
  const clockEl = el(doc, 'div', 'gw-clock');
  const clockLabel = el(doc, 'small', '', 'Dawn in');
  const clockTime = el(doc, 'b', '', '00:00');
  clockEl.append(clockLabel, clockTime);
  const plate = el(doc, 'div', 'gw-plate');
  plate.hidden = true;
  // An elite gets a small plate; the Bell-Eater a wide one, with a notch at half life where it
  // enrages.
  const plateKicker = el(doc, 'small', 'gw-plate-kicker', 'Elite');
  const plateName = el(doc, 'span');
  const plateBar = el(doc, 'div', 'gw-bar');
  const plateTrail = el(doc, 'i', 'gw-trail');
  const plateFill = el(doc, 'i', 'gw-fill');
  plateBar.append(plateTrail, plateFill, el(doc, 'u', 'gw-notch'));
  // The Bell-Eater's hide: how much more it can lose right now. It drains as you hit and mends
  // by itself; when it is spent the life bar stops, and the line over its name says why.
  const hideBar = el(doc, 'div', 'gw-bar gw-hidebar');
  const hideFill = el(doc, 'i', 'gw-fill');
  hideBar.append(hideFill);
  plate.append(plateKicker, plateName, plateBar, hideBar);
  centre.append(clockEl, plate);

  const right = el(doc, 'div', 'gw-kills');
  const killsNum = el(doc, 'b', '', '0');
  right.append(killsNum, el(doc, 'small', '', 'Slain'));
  const pauseBtn = el(doc, 'button', 'gw-pause', 'Pause');
  pauseBtn.type = 'button';
  pauseBtn.hidden = true;
  pauseBtn.addEventListener('click', () => share.config.onPause?.());
  right.append(pauseBtn);
  top.append(carried, centre, right);

  // ----- the one-off line
  const line = el(doc, 'div', 'gw-line');
  line.setAttribute('role', 'status');
  const lineSmall = el(doc, 'small');
  const lineBig = el(doc, 'b');
  const lineMark = el(doc, 'i', 'gw-mark');
  const lineText = el(doc, 'span');
  lineMark.hidden = true;
  lineBig.append(lineMark, lineText);
  const lineSub = el(doc, 'span', 'gw-line-sub');
  line.append(lineSmall, lineBig, lineSub);
  let lineLeft = 0;
  let linePriority = 0;
  let lineState: StateId | null = null;

  // ----- a chain firing again: a small name in the same place, brief and rate-limited
  const tag = el(doc, 'div', 'gw-chaintag');
  const tagMark = el(doc, 'i', 'gw-mark');
  const tagText = el(doc, 'span');
  tag.append(tagMark, tagText);
  let tagLeft = 0;
  /** Which home each sits in now, and their sizes in px (read once each time one shows). */
  let lineLow = false;
  let tagLow = false;
  let lineW = 0;
  let lineH = 0;
  let tagW = 0;
  let tagH = 0;
  let homeMeasure = false;
  let tagState: StateId | null = null;
  let tagName = '';
  /** Seconds this HUD has run, and when each chain (last slot: an unknown one) may show next. */
  let ran = 0;
  let tagNextAt = 0;
  const chainNextAt = new Float64Array(CHAIN_COUNT + 1);
  // One mark per state per holder, built once: showing a chain only swaps a child.
  const marks = (): Record<StateId, SVGSVGElement> => ({
    grave: stateMark(doc, 'grave'),
    pinned: stateMark(doc, 'pinned'),
    candlelight: stateMark(doc, 'candlelight'),
    named: stateMark(doc, 'named'),
  });
  const lineMarks = marks();
  const tagMarks = marks();

  // ----- bottom bar
  const bottom = el(doc, 'div', 'gw-bottom');
  const life = makeOrb(doc, 'life', 'Life');
  const guard = makeOrb(doc, 'guard', 'Guard');
  const mendWash = el(doc, 'i', 'gw-orb-mend');
  life.orb.insertBefore(mendWash, life.orb.lastElementChild);
  const mendTag = el(doc, 'span', 'gw-mend-tag');
  mendTag.setAttribute('aria-hidden', 'true');
  life.wrap.append(mendTag);
  const mid = el(doc, 'div', 'gw-mid');
  const levelEl = el(doc, 'div', 'gw-level', 'Level 1');
  const slotsEl = el(doc, 'div', 'gw-slots');
  const slots: SlotEls[] = [];
  const makeSlot = (className: string, index: number): SlotEls => {
    const s = el(doc, 'div', className);
    const glyph = glyphBox(doc, emptyGlyph(doc));
    const cd = el(doc, 'i', 'gw-cd');
    const flash = el(doc, 'i', 'gw-slot-flash');
    const ring = el(doc, 'i', 'gw-slot-ring');
    const mark = el(doc, 'i', 'gw-slot-mark');
    const name = el(doc, 'span', 'gw-slot-name');
    const { row, pips } = pipsRow(doc, MAX_PIPS);
    s.append(glyph, cd, flash, ring, mark, row, name);
    setPips(pips, 0, MAX_PIPS, false);
    return {
      root: s,
      glyph,
      cd,
      flash,
      ring,
      mark,
      markState: null,
      name,
      index,
      casts: 0,
      flashAt: -1,
      linkAt: -1,
      pips,
      id: null,
      rank: -1,
      oath: null,
      cdq: -1,
    };
  };
  for (let i = 0; i < SLOT_COUNT; i++) {
    const s = makeSlot('gw-slot', i);
    slotsEl.append(s.root);
    slots.push(s);
  }
  // A chain joins two of the six: a gold bar from the slot that set it up to the one that used it.
  const linkBar = el(doc, 'i', 'gw-linkbar');
  slotsEl.append(linkBar);
  let linkA = -1;
  let linkB = -1;
  // The vow (Ossuary Choir) stands beside the six in a slot of its own, once it is earned.
  const vowSlot = makeSlot('gw-slot gw-vowslot', -1);
  const vowWrap = el(doc, 'div', 'gw-vow');
  vowWrap.append(vowSlot.root, el(doc, 'small', '', 'Vow'));
  vowWrap.hidden = true;
  let vowShown = false;
  const slotRow = el(doc, 'div', 'gw-slotrow');
  slotRow.append(slotsEl, vowWrap);
  const xp = el(doc, 'div', 'gw-xp');
  xp.setAttribute('role', 'meter');
  xp.setAttribute('aria-label', 'Experience');
  const xpFill = el(doc, 'i');
  xp.append(xpFill);
  mid.append(levelEl, slotRow, xp);
  bottom.append(life.wrap, mid, guard.wrap);

  // ----- hurt
  const hurt = el(doc, 'div', 'gw-hurt');
  /**
   * Low life: under `LOW_LIFE` the edge of the screen throbs blood-dark like a heartbeat, and
   * faster under `DIRE_LIFE`, with the life orb. Life's own red, never a state hue (D-010).
   */
  const lowEdge = el(doc, 'div', 'gw-lowedge');
  const hurtNums: HTMLElement[] = [];
  const hurtWords: HTMLElement[] = [];
  const hurtFigures: HTMLElement[] = [];
  for (let i = 0; i < 3; i++) {
    const n = el(doc, 'div', 'gw-hurtnum');
    const figure = el(doc, 'b');
    const word = el(doc, 'small');
    n.append(figure, word);
    hurtNums.push(n);
    hurtFigures.push(figure);
    hurtWords.push(word);
  }
  let hurtNext = 0;

  const teach = buildTeach(doc, share);
  const pointer = createPointer(doc, share.placesTold);
  root.append(lowEdge, hurt, top, line, tag, pointer.root, gain, teach.root, bottom, ...hurtNums);
  host.append(root);

  // ----- bands
  const win = doc.defaultView;
  let bands: HudBands = bandsFor(win?.innerHeight ?? 0);
  /**
   * The bands with the toast band where the gained-item note really is while it shows: on an
   * upright phone it is far wider than `toastWidth` (style.ts lets it take 72% of the width), so
   * numbers and the pointer keep out of the note itself, not out of a narrower band beside it.
   * One object, refilled when the note shows, hides or the window changes.
   */
  const live: { -readonly [K in keyof HudBands]: HudBands[K] } = { ...bands };
  const fitToast = () => {
    Object.assign(live, bands);
    if (gainLeft <= 0) return;
    const r = gain.getBoundingClientRect();
    const f = root.getBoundingClientRect();
    if (r.width <= 0 || f.width <= 0 || f.height <= 0) return;
    // Measured from its width, not its left: it slides in from the right as it shows.
    live.toastWidth = Math.max(bands.toastWidth, r.width / f.width);
    live.toastBottom = Math.max(bands.toastBottom, (r.bottom - f.top) / f.height);
  };
  const onResize = () => {
    bands = bandsFor(win?.innerHeight ?? 0);
    fitToast();
  };
  win?.addEventListener('resize', onResize);

  // ----- floats
  let cam: AnchorCamera | null = null;
  const camFn = () => cam as AnchorCamera;
  // The numbers' own layer, over the HUD and the same size, clipped round it (`NUMBER_PAD`).
  const numberLayer = el(doc, 'div', 'gw-numbers');
  numberLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  host.append(numberLayer);
  const anchorsOf = ctx.ui.anchors?.bind(ctx.ui);
  const floats = anchorsOf
    ? createFloats({ layers: { hud: numberLayer }, anchors: anchorsOf }, camFn, {
        max: 48,
        life: 0.8,
      })
    : ctx.ui.floats(camFn, { max: 48, life: 0.8 });
  /** Holes in the number layer, as fractions of the frame: left, top, right, bottom. */
  const holes = new Float32Array(HOLE_MAX * 4);
  let holeN = 0;
  /** The holes the clip was last drawn with, in whole px. */
  const drawn = new Int32Array(HOLE_MAX * 4);
  let drawnN = -1;
  let clipLeft = 0;
  /** The hero's pocket on screen, fractions of the frame (shown 0 until the hero is known). */
  const pocket = new Float32Array(4);
  let pocketShown = false;
  let heroX = 0;
  let heroZ = 0;
  let heroKnown = false;
  /** The last projection, as fractions of the frame (see `project`). */
  let px01 = 0;
  let py01 = 0;
  // The pieces a number must never cross. The edge mark keeps its own box (`pointer.box`).
  const HUD_PIECES: readonly HTMLElement[] = [
    carried,
    centre,
    right,
    life.wrap,
    mid,
    guard.wrap,
    gain,
    line,
    tag,
  ];
  const at = new Float32Array(3);
  // Merge table: one row per target being hit (see MERGE_SLOTS).
  const mId = new Int32Array(MERGE_SLOTS).fill(-1);
  const mSum = new Float32Array(MERGE_SLOTS);
  const mX = new Float32Array(MERGE_SLOTS);
  const mZ = new Float32Array(MERGE_SLOTS);
  const mHold = new Float32Array(MERGE_SLOTS);
  const mCrit = new Uint8Array(MERGE_SLOTS);
  const mSkill: (SkillId | null)[] = new Array(MERGE_SLOTS).fill(null);
  let mLive = 0;
  const cX = new Float32Array(CHAIN_MARKS);
  const cZ = new Float32Array(CHAIN_MARKS);
  const cLeft = new Float32Array(CHAIN_MARKS);
  const cPay = new Uint8Array(CHAIN_MARKS);
  /** What the chain has dealt so far, said as one number when its mark runs out. */
  const cSum = new Float32Array(CHAIN_MARKS);
  const cTo: (SkillId | null)[] = new Array(CHAIN_MARKS).fill(null);
  let cNext = 0;
  let floatTokens = FLOAT_BURST;
  /** Chain payoffs land together: one big number speaks for the burst, not a pile of them. */
  let payHold = 0;
  let hitAvg = 0;

  /** Projects a world point to fractions of the frame (`px01`, `py01`); false behind the eye. */
  function project(x: number, y: number, z: number): boolean {
    const m = cam?.viewProjection;
    if (!m) return false;
    const w = (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[11] ?? 0) * z + (m[15] ?? 0);
    if (w <= 1e-6) return false;
    const px = (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0);
    const py = (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0);
    px01 = (px / w) * 0.5 + 0.5;
    py01 = 0.5 - (py / w) * 0.5;
    return true;
  }

  /** Where the hero's pocket sits on screen this moment (`pocket`). Allocates nothing. */
  function measurePocket(): void {
    pocketShown = false;
    if (!heroKnown) return;
    let l = 2;
    let t = 2;
    let r = -1;
    let b = -1;
    for (let i = 0; i < 8; i++) {
      const x = heroX + (i & 1 ? POCKET_M : -POCKET_M);
      const z = heroZ + (i & 2 ? POCKET_M : -POCKET_M);
      const y = i & 4 ? POCKET_H : 0;
      if (!project(x, y, z)) return;
      if (px01 < l) l = px01;
      if (px01 > r) r = px01;
      if (py01 < t) t = py01;
      if (py01 > b) b = py01;
    }
    pocket[0] = l;
    pocket[1] = t;
    pocket[2] = r;
    pocket[3] = b;
    pocketShown = true;
  }

  /** True when a box centred across the frame, `w` wide, from `t` to `b`, meets the hero. */
  function homeHitsHero(w: number, t: number, b: number): boolean {
    let l0 = 0.5 - HERO_BOX_X;
    let r0 = 0.5 + HERO_BOX_X;
    let t0 = HERO_BOX_TOP;
    let b0 = HERO_BOX_BOTTOM;
    if (pocketShown) {
      l0 = pocket[0]! - KEEP_PAD_X;
      t0 = pocket[1]! - KEEP_PAD_Y;
      r0 = pocket[2]! + KEEP_PAD_X;
      b0 = pocket[3]! + KEEP_PAD_Y;
    }
    return 0.5 - w * 0.5 < r0 && 0.5 + w * 0.5 > l0 && t < b0 && b > t0;
  }

  /** Which home a label `w` by `h` (fractions) takes: true for the low one. Allocates nothing. */
  function homeLow(w: number, h: number, topY: number, preferLow: boolean, lowOk: boolean) {
    if (!lowOk) return false;
    const lowB = bands.bottom - HOME_LOW_GAP;
    const topHit = homeHitsHero(w, topY, topY + h);
    const lowHit = homeHitsHero(w, lowB - h, lowB);
    return preferLow ? !(lowHit && !topHit) : topHit && !lowHit;
  }

  /** Puts the line and the chain name in the home clear of the hero, while either shows. */
  function placeHomes(): void {
    if (lineLeft <= 0 && tagLeft <= 0) return;
    const vw = win?.innerWidth ?? 0;
    const vh = win?.innerHeight ?? 0;
    if (vw <= 0 || vh <= 0) return;
    if (homeMeasure) {
      homeMeasure = false;
      lineW = line.offsetWidth;
      lineH = line.offsetHeight;
      tagW = tag.offsetWidth;
      tagH = tag.offsetHeight;
    }
    if (lineLeft > 0) {
      const low = homeLow(lineW / vw, lineH / vh, bands.top, false, teach.showing === null);
      if (low !== lineLow) {
        lineLow = low;
        flag(line, 'low', low);
      }
    }
    if (tagLeft > 0) {
      const low = homeLow(tagW / vw, tagH / vh, bands.top + TAG_TOP, true, teach.showing === null);
      if (low !== tagLow) {
        tagLow = low;
        flag(tag, 'low', low);
      }
    }
  }

  /** True when a number's box (its start and its whole rise) meets this rectangle. */
  function meets(x01: number, y01: number, l: number, t: number, r: number, b: number): boolean {
    return (
      x01 + NUMBER_HALF_W > l &&
      x01 - NUMBER_HALF_W < r &&
      y01 + NUMBER_HALF_H > t &&
      y01 - FLOAT_RISE - NUMBER_HALF_H < b
    );
  }

  /** True when a number born at this world point would sit over the hero's pocket. */
  function inPocket(x: number, z: number): boolean {
    if (!project(x, 1.5, z)) return false;
    if (!pocketShown) {
      const off = px01 > 0.5 ? px01 - 0.5 : 0.5 - px01;
      return off < HERO_BOX_X && py01 > HERO_BOX_TOP && py01 < HERO_BOX_BOTTOM;
    }
    return meets(px01, py01, pocket[0]!, pocket[1]!, pocket[2]!, pocket[3]!);
  }

  /** True when a number born at this world point would sit in a band the HUD owns. */
  function numberBlocked(x: number, z: number): boolean {
    if (inPocket(x, z)) return true;
    if (!project(x, 1.5, z)) return false;
    const x01 = px01;
    const y01 = py01;
    // Where it starts and where it ends its rise: not in a band.
    if (y01 - FLOAT_RISE < bands.top) return true;
    const off = x01 > 0.5 ? x01 - 0.5 : 0.5 - x01;
    if (off < bands.centre) {
      if (y01 > bands.bottom) return true;
      if ((lineLeft > 0 || tagLeft > 0) && y01 - FLOAT_RISE < bands.bannerBottom) return true;
    }
    if (gainLeft > 0 && x01 > 1 - live.toastWidth && y01 - FLOAT_RISE < live.toastBottom)
      return true;
    // Every HUD piece as it is really laid out (the orbs, the skill bar, the top row).
    for (let i = 0; i < holeN; i++) {
      const o = i * 4;
      if (meets(x01, y01, holes[o]!, holes[o + 1]!, holes[o + 2]!, holes[o + 3]!)) return true;
    }
    // The edge mark ("Font 21 m"): a number never rises over its words.
    const pb = pointer.box;
    if (pb.shown && x01 > pb.left - NUMBER_HALF_W && x01 < pb.right + NUMBER_HALF_W) {
      if (y01 > pb.top - NUMBER_HALF_H && y01 - FLOAT_RISE < pb.bottom + NUMBER_HALF_H) return true;
    }
    return false;
  }

  /** The live chain mark this hit pays off, or -1. */
  function markOf(x: number, z: number, skill: SkillId | null): number {
    if (skill === null) return -1;
    for (let c = 0; c < CHAIN_MARKS; c++) {
      if ((cLeft[c] ?? 0) <= 0 || cTo[c] !== skill) continue;
      const dx = x - (cX[c] ?? 0);
      const dz = z - (cZ[c] ?? 0);
      if (dx * dx + dz * dz < CHAIN_MARK_R2) return c;
    }
    return -1;
  }

  /** Says a chain's summed payoff, in its state's colour, sized by what it dealt. */
  function sayChain(c: number): void {
    const sum = cSum[c] ?? 0;
    const pay = cPay[c] ?? 0;
    cSum[c] = 0;
    cLeft[c] = 0;
    if (sum <= 0 || pay === 0 || share.config.damageNumbers === false) return;
    if (floats.live >= (bossIsBoss ? BOSS_FLOAT_LIVE_MAX + 2 : FLOATS_LIVE_MAX + 4)) return;
    let x = cX[c] ?? 0;
    let z = cZ[c] ?? 0;
    // A payoff on top of the hero is moved out of the pocket, away from the hero, not lost.
    if (heroKnown && inPocket(x, z)) {
      let dx = x - heroX;
      let dz = z - heroZ;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) {
        dx = 1;
        dz = 0;
      } else {
        dx /= d;
        dz /= d;
      }
      x = heroX + dx * PAY_NUDGE_M;
      z = heroZ + dz * PAY_NUDGE_M;
      // Straight out may still rise over the hero (out toward the eye): go to the side.
      if (inPocket(x, z)) {
        x = heroX + (dz >= 0 ? 1 : -1) * PAY_NUDGE_M;
        z = heroZ;
      }
    }
    if (numberBlocked(x, z)) return;
    payHold = PAY_GAP;
    floatTokens -= 1;
    at[0] = x;
    at[1] = 1.5;
    at[2] = z;
    const tiers = (bossIsBoss ? BOSS_PAY_FLOAT : PAY_FLOAT)[pay - 1];
    const look = tiers?.[payTier(sum, hitAvg)];
    if (look) floats.spawn(numStr(Math.round(sum)), at, look);
  }

  function noteHit(e: Extract<RunEvent, { type: 'hit' }>): void {
    // A chain's hits are the chain's: they go into its one number, not the target's.
    const c = markOf(e.x, e.z, e.skill);
    if (c >= 0) {
      cSum[c] = (cSum[c] ?? 0) + e.amount;
      return;
    }
    let slot = -1;
    let free = -1;
    for (let k = 0; k < MERGE_SLOTS; k++) {
      const id = mId[k];
      if (id === e.enemyId) {
        slot = k;
        break;
      }
      if (id === -1 && free < 0) {
        free = k;
        if (mLive === 0) break;
      }
    }
    if (slot < 0) {
      // Every row busy: this target's hits go unsaid. That is the rate limit.
      if (free < 0) return;
      slot = free;
      mId[slot] = e.enemyId;
      mSum[slot] = 0;
      mCrit[slot] = 0;
      mHold[slot] = MERGE_FIRST;
      mLive++;
    }
    mSum[slot] = (mSum[slot] ?? 0) + e.amount;
    mX[slot] = e.x;
    mZ[slot] = e.z;
    mSkill[slot] = e.skill;
    if (e.crit) mCrit[slot] = 1;
  }

  function noteChain(x: number, z: number, to: SkillId, state: StateId | null): void {
    const pay = state ? STATE_ORDER.indexOf(state) + 1 : 0;
    if (pay === 0) return;
    // The same chain again, where one of its marks is still counting: it is one burst.
    let c = markOf(x, z, to);
    if (c >= 0 && cPay[c] === pay) {
      cLeft[c] = Math.max(cLeft[c] ?? 0, CHAIN_MARK_SECONDS);
    } else {
      c = cNext;
      cNext = (cNext + 1) % CHAIN_MARKS;
      // A mark still counting when its row is wanted says what it has first.
      if ((cLeft[c] ?? 0) > 0) sayChain(c);
      cX[c] = x;
      cZ[c] = z;
      cLeft[c] = CHAIN_MARK_SECONDS;
      cPay[c] = pay;
      cTo[c] = to;
      cSum[c] = 0;
    }
    // The blow may have landed before the chain was told: it joins the chain's number.
    for (let k = 0; k < MERGE_SLOTS && mLive > 0; k++) {
      if (mId[k] === -1 || mSkill[k] !== to || (mSum[k] ?? 0) <= 0) continue;
      const dx = (mX[k] ?? 0) - x;
      const dz = (mZ[k] ?? 0) - z;
      if (dx * dx + dz * dz >= CHAIN_MARK_R2) continue;
      cSum[c] = (cSum[c] ?? 0) + (mSum[k] ?? 0);
      mSum[k] = 0;
      mCrit[k] = 0;
    }
  }

  function flushNumbers(dt: number): void {
    floatTokens = Math.min(FLOAT_BURST, floatTokens + dt * FLOATS_PER_SECOND);
    if (payHold > 0) payHold -= dt;
    for (let c = 0; c < CHAIN_MARKS; c++) {
      const left = cLeft[c] ?? 0;
      if (left <= 0) continue;
      cLeft[c] = left - dt;
      if (left - dt > 0) continue;
      // One payoff at a time: one due inside the gap keeps counting until the gap is over.
      if (payHold > 0 && (cSum[c] ?? 0) > 0) cLeft[c] = payHold;
      else sayChain(c);
    }
    if (mLive === 0) return;
    for (let k = 0; k < MERGE_SLOTS; k++) {
      if (mId[k] === -1) continue;
      const hold = (mHold[k] ?? 0) - dt;
      mHold[k] = hold;
      if (hold > 0) continue;
      const sum = mSum[k] ?? 0;
      if (sum <= 0) {
        mId[k] = -1;
        mSkill[k] = null;
        mLive--;
        continue;
      }
      const big = mCrit[k] === 1;
      const chip = !big && hitAvg > 0 && sum < hitAvg * CHIP_SHARE;
      if (!big) hitAvg = hitAvg === 0 ? sum : hitAvg + (sum - hitAvg) * 0.08;
      const live = floats.live;
      const cap = bossIsBoss ? BOSS_FLOAT_LIVE_MAX : FLOATS_LIVE_MAX;
      const room = big
        ? live < cap + (bossIsBoss ? 1 : 4) && floatTokens > -2
        : floatTokens >= 1 && live < (chip ? Math.min(FLOATS_CHIP_MAX, cap >> 1) : cap);
      if (room && share.config.damageNumbers !== false && !numberBlocked(mX[k] ?? 0, mZ[k] ?? 0)) {
        floatTokens -= 1;
        at[0] = mX[k] ?? 0;
        at[1] = 1.5;
        at[2] = mZ[k] ?? 0;
        const opts = bossIsBoss
          ? mCrit[k] === 1
            ? BOSS_CRIT_FLOAT
            : chip
              ? BOSS_CHIP_FLOAT
              : BOSS_HIT_FLOAT
          : mCrit[k] === 1
            ? CRIT_FLOAT
            : chip
              ? CHIP_FLOAT
              : HIT_FLOAT;
        floats.spawn(numStr(Math.round(sum)), at, opts);
      }
      mSum[k] = 0;
      mCrit[k] = 0;
      mHold[k] = MERGE_NEXT;
    }
  }

  /**
   * Measures every HUD piece and the pocket into `holes` (merged where they meet, so the clip's
   * even-odd fill never turns an overlap back on), and redraws the number layer's clip when a
   * hole has moved. Runs every `CLIP_EVERY`, not every frame; reads layout, so never per hit.
   */
  function measureHoles(): void {
    const box = numberLayer.getBoundingClientRect();
    const fw = box.width;
    const fh = box.height;
    holeN = 0;
    if (fw > 1 && fh > 1) {
      for (const piece of HUD_PIECES) {
        if (holeN >= HOLE_MAX - 1) break;
        if (piece === gain && gainLeft <= 0) continue;
        if (piece === line && lineLeft <= 0) continue;
        if (piece === tag && tagLeft <= 0) continue;
        const r = piece.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const o = holeN * 4;
        holes[o] = (r.left - box.left - NUMBER_PAD) / fw;
        holes[o + 1] = (r.top - box.top - NUMBER_PAD) / fh;
        holes[o + 2] = (r.right - box.left + NUMBER_PAD) / fw;
        holes[o + 3] = (r.bottom - box.top + NUMBER_PAD) / fh;
        holeN++;
      }
    }
    measurePocket();
    if (pocketShown && holeN < HOLE_MAX) {
      const o = holeN * 4;
      for (let j = 0; j < 4; j++) holes[o + j] = pocket[j]!;
      holeN++;
    }
    // Merge any two holes that meet, until none do.
    for (let merged = true; merged; ) {
      merged = false;
      for (let i = 0; i < holeN && !merged; i++) {
        for (let j = i + 1; j < holeN && !merged; j++) {
          const a = i * 4;
          const b = j * 4;
          if (
            holes[a]! < holes[b + 2]! &&
            holes[b]! < holes[a + 2]! &&
            holes[a + 1]! < holes[b + 3]! &&
            holes[b + 1]! < holes[a + 3]!
          ) {
            holes[a] = Math.min(holes[a]!, holes[b]!);
            holes[a + 1] = Math.min(holes[a + 1]!, holes[b + 1]!);
            holes[a + 2] = Math.max(holes[a + 2]!, holes[b + 2]!);
            holes[a + 3] = Math.max(holes[a + 3]!, holes[b + 3]!);
            const last = (holeN - 1) * 4;
            for (let q = 0; q < 4; q++) holes[b + q] = holes[last + q]!;
            holeN--;
            merged = true;
          }
        }
      }
    }
    if (fw <= 1 || fh <= 1) return;
    // The layer's own px (it may be scaled to the design size).
    const lw = numberLayer.clientWidth || fw;
    const lh = numberLayer.clientHeight || fh;
    let same = drawnN === holeN;
    for (let i = 0; i < holeN * 4; i++) {
      const v = Math.round(holes[i]! * (i % 2 === 0 ? lw : lh));
      if (drawn[i] !== v) same = false;
      drawn[i] = v;
    }
    if (same) return;
    drawnN = holeN;
    let d = `M0 0H${lw}V${lh}H0Z`;
    for (let i = 0; i < holeN; i++) {
      const o = i * 4;
      d += `M${drawn[o]} ${drawn[o + 1]}H${drawn[o + 2]}V${drawn[o + 3]}H${drawn[o]}Z`;
    }
    numberLayer.style.clipPath = `path(evenodd, '${d}')`;
  }

  // ----- caches
  let lastNow = -1;
  let clockSec = -1;
  let clockLate = false;
  let level = -1;
  let xpq = -1;
  let kills = -1;
  let bossName: string | null = null;
  let bossIsBoss = false;
  let bossq = -1;
  let hideq = -1;
  let hideShut = false;
  let raged = false;
  let lowHp = false;
  let direHp = false;
  let lowCalm = false;
  /** Life shards have mended and not yet shown, how long it has been gathering, and the gap. */
  let mendSum = 0;
  let mendAge = 0;
  let mendGapLeft = 0;
  /** Seconds before the "+N life" words may show again. */
  let mendTagGapLeft = 0;
  let hpShown = -1;
  let hpMaxShown = -1;
  let guardShown = -1;
  let guardSeen = false;
  let lastTime = -1;
  let camX = Number.NaN;
  let camY = Number.NaN;
  /** The slot whose name is up, and until when: one name at a time. */
  let nameUntil = 0;
  guard.max.textContent = 'less hurt';

  function showGain(kicker: string, title: string, text: string): void {
    gainKicker.textContent = kicker;
    gainTitle.textContent = title;
    gainText.textContent = text;
    flag(gain, 'show', true);
    gainLeft = GAIN_SECONDS;
    fitToast();
  }

  function slotOf(id: SkillId): SlotEls | null {
    if (vowSlot.id === id) return vowSlot;
    for (let i = 0; i < SLOT_COUNT; i++) if (slots[i]!.id === id) return slots[i]!;
    return null;
  }

  function showName(s: SlotEls, long: boolean): void {
    if (ran < nameUntil) return;
    nameUntil = ran + (long ? 4.2 : 1.7);
    animate(s.name, NAME_KEYS, long ? NAME_LONG : NAME_SHORT);
  }

  /** The slot fires: a bone flash and a pop on the glyph. Its first casts also say its name. */
  function castFlash(id: SkillId): void {
    const s = slotOf(id);
    if (!s) return;
    if (s.casts < NAMED_CASTS) {
      s.casts++;
      showName(s, false);
    }
    if (ran - s.flashAt < FLASH_GAP) return;
    s.flashAt = ran;
    if (!share.config.reducedFlashes) animate(s.flash, FLASH_KEYS, FLASH_OPTS);
    animate(s.glyph, POP_KEYS, POP_OPTS);
  }

  function ringSlot(s: SlotEls, state: StateId | null): void {
    animate(s.ring, RING_KEYS, RING_OPTS);
    if (state === null) return;
    if (s.markState !== state) {
      s.markState = state;
      s.mark.replaceChildren(stateMark(doc, state));
    }
    animate(s.mark, RING_KEYS, RING_OPTS);
  }

  /** A chain fired: both slots ring gold, the user wears the state's mark, a bar joins them. */
  function linkSlots(from: SkillId, to: SkillId, state: StateId | null): void {
    const a = slotOf(from);
    const b = slotOf(to);
    const lead = b ?? a;
    if (!lead || ran - lead.linkAt < LINK_GAP) return;
    lead.linkAt = ran;
    if (b) ringSlot(b, state);
    if (!a || a === b) return;
    a.linkAt = ran;
    ringSlot(a, null);
    if (!b || a.index < 0 || b.index < 0) return;
    const lo = Math.min(a.index, b.index);
    const hi = Math.max(a.index, b.index);
    if (lo !== linkA || hi !== linkB) {
      linkA = lo;
      linkB = hi;
      linkBar.style.setProperty('--a', numStr(lo));
      linkBar.style.setProperty('--n', numStr(hi - lo));
    }
    animate(linkBar, RING_KEYS, RING_OPTS);
  }

  /** Shards mending you: the life orb pulses and says how much, so a rise in life has a reason. */
  function stepMend(dt: number): void {
    if (mendGapLeft > 0) mendGapLeft -= dt;
    if (mendTagGapLeft > 0) mendTagGapLeft -= dt;
    if (mendSum <= 0) return;
    mendAge += dt;
    if (mendSum >= MEND_SHOW && mendGapLeft <= 0) {
      const calmer = share.config.reducedFlashes === true;
      animate(mendWash, calmer ? MEND_WASH_CALM : MEND_WASH_KEYS, MEND_WASH_OPTS);
      if (!calmer) animate(life.orb, MEND_RIM_KEYS, MEND_WASH_OPTS);
      // Until the line has said why, the tag says it too: "+3 life from shards", never a bare "+3".
      const whole = Math.round(mendSum);
      const real = whole >= Math.max(MEND_TAG_MIN, Math.round(hpMaxShown * MEND_TAG_SHARE));
      if (real && mendTagGapLeft <= 0) {
        const n = numStr(whole);
        mendTag.textContent = share.mendTold ? `+${n} life` : `+${n} life from shards`;
        animate(mendTag, MEND_TAG_KEYS, MEND_TAG_OPTS);
        mendTagGapLeft = MEND_TAG_GAP;
      }
      if (!share.mendTold && primed && real && !teach.showing) {
        if (showLine('Shards', 'Shards mend you when you are badly hurt', 'bone', 1, 4)) {
          share.mendTold = true;
        }
      }
      mendSum = 0;
      mendGapLeft = MEND_GAP;
    } else if (mendAge > MEND_WINDOW && mendSum < MEND_SHOW) mendSum = 0;
  }

  function setOrb(o: ReturnType<typeof makeOrb>, v: number): void {
    const q = quantize(v, BAR_STEPS);
    if (q === o.q) return;
    o.q = q;
    o.fill.style.setProperty('--v', BAR[q]!);
    o.trail.style.setProperty('--v', BAR[q]!);
    o.orb.setAttribute('aria-valuenow', numStr((q * 100) / BAR_STEPS));
  }

  /** Returns false when a line that matters more is still up. */
  function showLine(
    small: string,
    big: string,
    tone: 'gold' | 'bone' | 'dread',
    pri: number,
    seconds: number = LINE_SECONDS,
    state: StateId | null = null,
    sub = '',
  ): boolean {
    if (lineLeft > 0 && pri < linePriority) return false;
    lineSmall.textContent = small;
    lineText.textContent = big;
    if (lineSub.textContent !== sub) lineSub.textContent = sub;
    if (state !== lineState) {
      lineState = state;
      lineMark.hidden = state === null;
      if (state) lineMark.replaceChildren(lineMarks[state]);
    }
    line.dataset.tone = tone;
    flag(line, 'show', true);
    homeMeasure = true;
    lineLeft = seconds;
    linePriority = pri;
    // The big line and the small chain name share a place: the line wins.
    hideTag();
    return true;
  }

  function hideTag(): void {
    if (tagLeft <= 0) return;
    tagLeft = 0;
    flag(tag, 'show', false);
  }

  /** A chain that has fired before: its name, small, if the HUD has been quiet long enough. */
  function showTag(index: number, name: string, state: StateId | null): void {
    if (lineLeft > 0 || ran < tagNextAt || ran < chainNextAt[index]!) return;
    tagNextAt = ran + TAG_GAP;
    chainNextAt[index] = ran + TAG_REPEAT;
    if (name !== tagName) {
      tagName = name;
      tagText.textContent = name;
    }
    if (state !== tagState) {
      tagState = state;
      tagMark.hidden = state === null;
      if (state) {
        tagMark.replaceChildren(tagMarks[state]);
        tag.style.setProperty('--c', STATE_COLOR[state]);
      }
    }
    flag(tag, 'show', true);
    homeMeasure = true;
    tagLeft = TAG_SECONDS;
  }

  function hurtFlash(amount: number, by: EnemyKind, attack: HurtAttack): void {
    const n = hurtNums[hurtNext]!;
    hurtFigures[hurtNext]!.textContent = minusStr(amount);
    // A blow that was drawn on the ground first is named, so you know which shape hit you.
    // "Lunge" for a wraith's or knight's run: the same words the death line and the report use.
    const word = attackWords(by, attack).short;
    const w = hurtWords[hurtNext]!;
    if (w.textContent !== word) w.textContent = word;
    hurtNext = (hurtNext + 1) % hurtNums.length;
    const dx = (hurtNext - 1) * 26;
    if (typeof n.animate === 'function') {
      n.animate(
        [
          { opacity: 1, transform: `translate(calc(-50% + ${dx}px), 0) scale(1.25)` },
          { opacity: 1, transform: `translate(calc(-50% + ${dx}px), -10px) scale(1)`, offset: 0.2 },
          { opacity: 0, transform: `translate(calc(-50% + ${dx}px), -42px) scale(1)` },
        ],
        { duration: 900, easing: 'ease-out' },
      );
      const strong = share.config.reducedFlashes ? 0.25 : 0.7;
      hurt.animate([{ opacity: strong }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    }
  }

  function setRage(on: boolean): void {
    if (raged === on) return;
    raged = on;
    flag(plate, 'rage', on);
    setKicker();
  }

  /** The small line over the plate's name: what it is, or why its life bar just stopped. */
  function setKicker(): void {
    plateKicker.textContent = !bossIsBoss
      ? 'Elite'
      : hideShut
        ? 'Its hide is closed. Blows glance off.'
        : raged
          ? 'Enraged'
          : 'Boss';
  }

  function setSlot(
    s: SlotEls,
    id: SkillId | null,
    rank: number,
    oath: string | null,
    cd01: number,
  ) {
    if (s.id !== id) {
      s.id = id;
      s.glyph.replaceChildren(id ? skillGlyph(doc, id) : emptyGlyph(doc));
      flag(s.root, 'filled', id !== null);
      const data = id ? SKILLS[id] : undefined;
      if (data) s.root.dataset.school = data.school;
      else delete s.root.dataset.school;
      const label = id ? skillName(id) : '';
      // A name for readers, not a tooltip: a browser tooltip stayed open over the fight while the
      // pointer rested on the bar (critic w13). The pause menu names the whole build.
      s.root.setAttribute('aria-label', id ? label : 'Empty slot');
      s.name.textContent = label;
      s.rank = -1;
      s.casts = 0;
      // A skill you just took: its name stands over its slot for a moment.
      if (id && primed) showName(s, true);
    }
    if (s.rank !== rank || s.oath !== oath) {
      s.rank = rank;
      s.oath = oath;
      setPips(s.pips, id ? rank : 0, id ? skillMaxRank(id) : MAX_PIPS, oath !== null);
      flag(s.root, 'oath', oath !== null);
    }
    const q = id ? quantize(cd01, CD_STEPS) : 0;
    if (q !== s.cdq) {
      s.cdq = q;
      s.cd.style.setProperty('--cd', CD[q]!);
    }
  }

  function setKeep(c: ChipEls, id: KeepsakeId | null, rank: number) {
    const fresh = c.id !== id;
    if (fresh) {
      c.id = id;
      c.glyph.replaceChildren(id ? keepsakeGlyph(doc, id) : emptyGlyph(doc));
      c.name.textContent = id ? keepsakeName(id) : '';
      flag(c.root, 'empty', id === null);
      flag(c.root, 'on', id !== null);
      c.rank = -1;
    }
    if (c.rank !== rank) {
      c.rank = rank;
      setPips(c.pips, id ? rank : 0, 3, false);
      c.root.setAttribute(
        'aria-label',
        id ? `${keepsakeName(id)}: ${keepsakeText(id, rank)}` : 'Empty keepsake slot',
      );
      if (id && primed) {
        showGain(
          fresh ? 'New keepsake' : `Keepsake rank ${numStr(rank)}`,
          keepsakeName(id),
          keepsakeText(id, rank),
        );
      }
    }
  }

  function setRites(rites: readonly RiteId[]) {
    // Compare ids, not just the count: a new night can carry a different rite in the same place.
    let same = rites.length === riteIds.length;
    for (let i = 0; same && i < rites.length; i++) same = rites[i] === riteIds[i];
    if (same) return;
    riteIds.length = 0;
    riteLine.replaceChildren();
    for (const r of rites) {
      riteIds.push(r);
      const entry = el(doc, 'span');
      const i = el(doc, 'i');
      i.append(riteGlyph(doc, r));
      entry.append(i, doc.createTextNode(riteCopy(r).name));
      entry.setAttribute('aria-label', riteCopy(r).rule);
      riteLine.append(entry);
    }
    riteLine.hidden = rites.length === 0;
    const last = rites[rites.length - 1];
    // The rite chosen at dusk was read a moment ago: only a rite gained in the night is news.
    if (last && primed && (share.hud?.time ?? 0) > 1)
      showGain('Rite', riteCopy(last).name, riteCopy(last).rule);
  }

  const view: HudView = {
    root,
    pointerBox: pointer.box,
    update(hud, camera, bossView) {
      cam = camera;
      share.hud = hud;
      share.counts = null;
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const dt = lastNow < 0 ? 0 : Math.max(0, Math.min(0.1, (now - lastNow) / 1000));
      lastNow = now;

      // Clock.
      const left = hud.dawnAt - hud.time;
      const late = left <= 0;
      const sec = late ? Math.floor(-left) : Math.ceil(left);
      if (late !== clockLate) {
        clockLate = late;
        clockLabel.textContent = late ? 'Past dawn' : 'Dawn in';
        flag(clockEl, 'late', late);
        clockSec = -1;
      }
      if (sec !== clockSec) {
        clockSec = sec;
        clockTime.textContent = late ? `+${clock(sec)}` : clock(sec);
      }

      if (hud.level !== level) {
        if (level > 0 && hud.level > level) animate(levelEl, PULSE_KEYS, PULSE_OPTS);
        level = hud.level;
        levelEl.textContent = `Level ${numStr(level)}`;
      }
      const xq = quantize(hud.xp01, BAR_STEPS);
      if (xq !== xpq) {
        xpq = xq;
        xpFill.style.setProperty('--v', BAR[xq]!);
      }
      if (hud.kills !== kills) {
        kills = hud.kills;
        killsNum.textContent = numStr(kills);
      }
      setOrb(life, hud.hp01);
      // Guard: how much less each hit hurts, as a figure. Not drawn until it first does anything.
      setOrb(guard, hud.guard01 / GUARD_CAP);
      const gp = Math.round(hud.guard01 * 100);
      if (gp !== guardShown) {
        guardShown = gp;
        guard.num.textContent = pctStr(gp);
        flag(guard.wrap, 'idle', gp === 0);
      }
      // It comes up the first time Guard is worth reading, and never while a first-night
      // prompt is talking: one new thing at a time.
      if (!guardSeen && gp >= GUARD_SHOW && !teach.showing) {
        guardSeen = true;
        guard.figure.hidden = false;
        flag(guard.wrap, 'on', true);
        if (!share.guardTold && primed) {
          share.guardTold = true;
          showLine('Guard', 'The dead close to you blunt each hit', 'bone', 1, 4.5);
        }
      }
      // Life as a figure: rounded up, so it never reads 0 while you still stand.
      // Both round the same way, or full life reads "111 of 110".
      const hpMax = Math.ceil(hud.hpMax);
      const hp = hud.hp > 0 ? Math.min(hpMax, Math.ceil(hud.hp)) : 0;
      if (hp !== hpShown) {
        hpShown = hp;
        life.num.textContent = numStr(hp);
      }
      if (hpMax !== hpMaxShown) {
        hpMaxShown = hpMax;
        life.max.textContent = `of ${numStr(hpMax)}`;
      }
      const low = hud.hp01 > 0 && hud.hp01 < LOW_LIFE;
      if (low !== lowHp) {
        lowHp = low;
        flag(life.wrap, 'low', low);
        flag(lowEdge, 'low', low);
        const calm = share.config.reducedFlashes === true;
        if (calm !== lowCalm) {
          lowCalm = calm;
          flag(lowEdge, 'calm', calm);
        }
      }
      const dire = hud.hp01 > 0 && hud.hp01 < DIRE_LIFE;
      if (dire !== direHp) {
        direHp = dire;
        flag(life.wrap, 'dire', dire);
        flag(lowEdge, 'dire', dire);
      }

      // The six in order; the vow is not one of them, wherever it sits in the list.
      let at = 0;
      let vow = false;
      for (let i = 0; i < hud.slots.length; i++) {
        const v = hud.slots[i]!;
        if (isVow(v.id)) {
          vow = true;
          setSlot(vowSlot, v.id, v.rank, v.oath, v.cooldown01);
        } else if (at < SLOT_COUNT) {
          setSlot(slots[at++]!, v.id, v.rank, v.oath, v.cooldown01);
        }
      }
      for (; at < SLOT_COUNT; at++) setSlot(slots[at]!, null, 0, null, 0);
      if (vow !== vowShown) {
        vowShown = vow;
        vowWrap.hidden = !vow;
        if (!vow) setSlot(vowSlot, null, 0, null, 0);
      }
      let held = 0;
      for (let i = 0; i < KEEP_COUNT; i++) {
        const k = hud.keepsakes[i];
        if (k) held++;
        setKeep(keeps[i]!, k ? k.id : null, k ? k.rank : 0);
      }
      if (held !== keepCount) {
        keepCount = held;
        keepRow.hidden = held === 0;
      }
      held = 0;
      for (let i = 0; i < GEAR_SLOTS.length; i++) {
        const slot = GEAR_SLOTS[i]!;
        const g = gears.get(slot)!;
        const id = hud.gear[slot] ?? null;
        if (id) held++;
        if (g.id !== id) {
          g.id = id;
          flag(g.root, 'empty', id === null);
          flag(g.root, 'on', id !== null);
          g.name.textContent = id ? gearName(id) : '';
          // The worn piece's own glyph (built once per change, not per frame).
          g.box.replaceChildren(
            glyphBox(doc, id ? gearItemGlyph(doc, id, slot) : gearGlyph(doc, slot)),
          );
          g.root.setAttribute('aria-label', `${SLOT_NAME[slot]}: ${id ? gearName(id) : 'empty'}`);
          if (id && primed) {
            showGain(`New ${SLOT_NAME[slot].toLowerCase()}`, gearName(id), gearLine(id));
          }
        }
      }
      if (held !== gearCount) {
        gearCount = held;
        gearRow.hidden = held === 0;
      }
      setRites(hud.rites);
      primed = true;

      // Plate.
      const boss = hud.boss;
      const name = boss ? boss.name : null;
      const isBoss = boss?.boss === true;
      if (name !== bossName || isBoss !== bossIsBoss) {
        bossName = name;
        bossIsBoss = isBoss;
        plate.hidden = name === null;
        flag(root, 'plate', name !== null);
        if (name !== null) plateName.textContent = name;
        flag(plate, 'boss', isBoss);
        if (!isBoss) setRage(false);
        setKicker();
        bossq = -1;
      }
      if (boss) {
        const q = quantize(boss.hp01, BAR_STEPS);
        if (q !== bossq) {
          bossq = q;
          plateFill.style.setProperty('--v', BAR[q]!);
          plateTrail.style.setProperty('--v', BAR[q]!);
        }
      }
      if (isBoss) {
        const hq = quantize(bossView?.bossHide01 ?? 1, HIDE_STEPS);
        if (hq !== hideq) {
          hideq = hq;
          hideFill.style.setProperty('--v', HIDE[hq]!);
        }
        const shut = (bossView?.bossAbsorbT ?? 99) < HIDE_TOLD_SECONDS;
        if (shut !== hideShut) {
          hideShut = shut;
          flag(plate, 'shut', shut);
          setKicker();
        }
      } else if (hideShut) {
        hideShut = false;
        flag(plate, 'shut', false);
      }

      ran += dt;
      if (gainLeft > 0) {
        gainLeft -= dt;
        if (gainLeft <= 0) {
          flag(gain, 'show', false);
          fitToast();
        }
      }
      // The first night's prompts run on the night's clock (they wait while a panel is open),
      // and "moved" is the view moving: the camera follows the Warden.
      const gdt = lastTime < 0 ? 0 : Math.max(0, Math.min(0.25, hud.time - lastTime));
      lastTime = hud.time;
      const vp = camera.viewProjection;
      pointer.update(dt, bossView, vp, live, teach.showing !== null);
      const cx = vp[12] ?? 0;
      const cy = vp[13] ?? 0;
      const moved = Math.abs(cx - camX) + Math.abs(cy - camY) > 1e-4;
      camX = cx;
      camY = cy;
      teach.update(gdt, hud, moved);
      if (lineLeft > 0) {
        lineLeft -= dt;
        if (lineLeft <= 0) {
          flag(line, 'show', false);
          linePriority = 0;
        }
      }
      if (tagLeft > 0) {
        tagLeft -= dt;
        if (tagLeft <= 0) flag(tag, 'show', false);
      }
      const hero = bossView?.hero;
      heroKnown = hero !== undefined;
      if (hero) {
        heroX = hero.x;
        heroZ = hero.z;
      }
      clipLeft -= dt;
      if (clipLeft <= 0) {
        clipLeft = CLIP_EVERY;
        measureHoles();
      } else if (heroKnown) {
        measurePocket();
      }
      placeHomes();
      flushNumbers(dt);
      floats.update(dt);
      stepMend(dt);
    },

    onEvents(events, count, camera) {
      cam = camera;
      const numbers = share.config.damageNumbers !== false;
      for (let i = 0; i < count; i++) {
        const e = events[i]!;
        switch (e.type) {
          case 'hit':
            if (numbers && e.amount > 0) noteHit(e);
            break;
          case 'cast':
            castFlash(e.skill);
            teach.cast();
            break;
          case 'hurt':
            if (e.amount > 0) hurtFlash(e.amount, e.by, e.attack);
            break;
          case 'shard':
            if (e.mend !== undefined && e.mend > 0) {
              if (mendSum <= 0) mendAge = 0;
              mendSum += e.mend;
            }
            break;
          case 'chain': {
            // The name and the state it passes through come from the chain table.
            const c = chainCopy(e.chainId);
            const chainName = c ? c.name : e.name;
            if (!share.chains.has(e.chainId)) share.chains.set(e.chainId, chainName);
            const index = c ? c.index : CHAIN_COUNT;
            linkSlots(e.from, e.to, c ? c.state : null);
            noteChain(e.x, e.z, e.to, c ? c.state : null);
            teach.chain();
            if (e.first) {
              const up = showLine(
                'New chain',
                chainName,
                'gold',
                2,
                FIRST_CHAIN_SECONDS,
                c ? c.state : null,
                chainHalvesLine(e.from, e.to),
              );
              if (up) chainNextAt[index] = ran + TAG_REPEAT;
            } else {
              showTag(index, chainName, c ? c.state : null);
            }
            break;
          }
          case 'elite-rise':
            showLine('An elite rises', eliteName(e.kind), 'dread', 1);
            break;
          case 'boss':
            if (e.phase === 'rise') {
              setRage(false);
              showLine('Dawn breaks', 'The Bell-Eater wakes', 'dread', 3, 4);
            } else if (e.phase === 'rage') {
              // Said once: the sim sends `rage` once, and a repeat is ignored here too.
              if (raged) break;
              setRage(true);
              showLine(
                'The Bell-Eater is enraged',
                'It strikes faster and slams three times',
                'dread',
                3,
                4.5,
              );
            } else {
              setRage(false);
              showLine('The Bell-Eater falls', 'The night is yours', 'gold', 3, 4);
            }
            break;
          case 'union':
            showLine('Union', skillName(e.skill), 'gold', 2);
            break;
          case 'vow':
            showLine('Vow taken', `${skillName(e.skill)} takes its own slot`, 'gold', 2);
            break;
          case 'vow-earned':
            showLine(
              'Vow earned',
              `${skillName(e.skill)} is offered when you next level up`,
              'gold',
              2,
            );
            break;
          default:
            break;
        }
      }
    },

    show() {
      root.hidden = false;
    },
    hide() {
      root.hidden = true;
    },
    dispose() {
      win?.removeEventListener('resize', onResize);
      floats.dispose();
      numberLayer.remove();
      root.remove();
    },
    refresh() {
      pauseBtn.hidden = !share.config.onPause;
      if (share.config.damageNumbers === false) floats.clear();
    },
    tell(small, big, sub = '', seconds = 6) {
      if (!primed || teach.showing || lineLeft > 0) return false;
      return showLine(small, big, 'bone', 1, seconds, null, sub);
    },
  };
  view.refresh();
  return view;
}

const MINUS: string[] = [];

/** "-23", cached for the usual range so a hurt allocates nothing. */
function minusStr(n: number): string {
  const i = Math.max(0, Math.round(n));
  if (i >= 1000) return `-${i}`;
  let v = MINUS[i];
  if (v === undefined) {
    v = `-${i}`;
    MINUS[i] = v;
  }
  return v;
}

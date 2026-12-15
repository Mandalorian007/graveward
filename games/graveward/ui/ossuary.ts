/**
 * The Ossuary: the vault under the chapel where remembrance is spent between nights
 * (docs/design/ossuary.md). A wall of niches on four shelves, what the niche you are on does,
 * and what you will carry into the next night. `ossuaryPanel` builds it; `openOssuary` shows it
 * over the title. The rules are `rules/ossuary.ts`; the catalogue is `content/ossuary.ts`.
 *
 * Gold here means "yours", as everywhere in the UI. No state colour is used.
 */
import { CLASSES, type ClassData } from '../content/classes';
import { KEEPSAKES } from '../content/keepsakes';
import {
  OSSUARY,
  type OssuaryEntry,
  type OssuaryTier,
  TIER_NAME,
  TIER_NEEDS,
} from '../content/ossuary';
import { DEALT_SKILLS, SKILLS } from '../content/skills';
import { BASE_PICKUP_RADIUS } from '../rules/build';
import {
  type BuyState,
  buy,
  buyState,
  emberLit,
  nightStart,
  type OssuaryState,
  ossuaryEntry,
  respec,
  setStartKeepsake,
  setStartSkill,
  startKeepsakeChoices,
  startSkillChoices,
  startSkillSuits,
  tierOpen,
  unlocksFor,
} from '../rules/ossuary';
import type { ClassId, KeepsakeId, SkillId } from '../rules/types';
import { el } from './dom';
import { keepsakeGlyph, skillGlyph } from './glyphs';
import { type PanelCtx, showPanel } from './index';
import type { PanelView } from './panels';
import { play, type UiSound } from './shared';
import { ensureUiStyles } from './style';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SCHOOL_WORD: Record<string, string> = { iron: 'Iron', candle: 'Candle', bone: 'Bone' };
const STYLE_ID = 'gw-ossuary-style';

/** The Ossuary's own rules, beside the UI lane's sheet (ui/style.ts is not this lane's). */
const CSS = `
.tc-panel.gw-stack-panel:has(.gw-panel[data-panel="ossuary"]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%; }
.gw-panel[data-panel="ossuary"] { width: 100%; height: 100%; padding: 0; gap: 0; align-items: stretch;
  background:
    radial-gradient(120% 70% at 50% -10%, #23262d 0%, #0d0f13 55%, #050608 100%),
    #07080a; }
.gw-oss { position: relative; display: flex; flex-direction: column; gap: calc(12 * var(--gw-u)); width: 100%; height: 100%;
  max-width: calc(1240 * var(--gw-u)); margin: 0 auto; padding: calc(18 * var(--gw-u)) calc(22 * var(--gw-u)) calc(12 * var(--gw-u)); box-sizing: border-box; min-height: 0; }
.gw-oss-head { display: flex; align-items: flex-end; justify-content: space-between; gap: calc(16 * var(--gw-u));
  border-bottom: 1px solid var(--gw-line); padding-bottom: calc(10 * var(--gw-u)); }
.gw-oss-head .gw-dusk-kicker { justify-content: flex-start; text-indent: 0; }
.gw-oss-head .gw-dusk-kicker::before { display: none; }
.gw-oss-head .gw-banner { color: var(--gw-bone); margin: 0; font-size: max(24px, calc(46 * var(--gw-u))); letter-spacing: .2em; text-align: left; animation: none; }
.gw-oss-purse { display: flex; align-items: center; gap: calc(10 * var(--gw-u)); color: var(--gw-bone); white-space: nowrap; }
.gw-oss-purse svg { width: max(22px, calc(34 * var(--gw-u))); height: max(22px, calc(34 * var(--gw-u))); }
.gw-oss-purse b { font: 800 max(22px, calc(40 * var(--gw-u)))/1 var(--gw-display); font-variant-numeric: tabular-nums lining-nums; }
.gw-oss-purse small { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-parch); letter-spacing: .08em; }
.gw-oss-purse[data-bump] b { animation: gw-oss-bump .35s ease-out; }
@keyframes gw-oss-bump { 0% { transform: translateY(-3px); color: #fff; } 100% { transform: none; } }
.gw-oss-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 2.1fr) minmax(0, 1fr); gap: calc(22 * var(--gw-u)); }
.gw-oss-wall { display: flex; flex-direction: column; gap: calc(10 * var(--gw-u)); overflow-y: auto; min-height: 0; padding: 3px calc(6 * var(--gw-u)) 3px 3px; }
.gw-oss-shelf { display: flex; flex-direction: column; gap: calc(6 * var(--gw-u)); padding-bottom: calc(10 * var(--gw-u));
  border-bottom: calc(5 * var(--gw-u)) solid #1a1c21; box-shadow: 0 1px 0 #2c2f36; }
.gw-oss-shelf-name { display: flex; align-items: baseline; gap: calc(12 * var(--gw-u)); font: 700 var(--gw-t-s) var(--gw-display);
  letter-spacing: .22em; text-transform: uppercase; color: var(--gw-parch); }
.gw-oss-shelf-name small { font: 600 var(--gw-t-s) var(--gw-body); letter-spacing: 0; text-transform: none; color: var(--gw-muted); }
.gw-oss-shelf:not([data-open]) .gw-oss-shelf-name { color: var(--gw-muted); }
.gw-oss-niches { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: calc(8 * var(--gw-u)); }
.gw-oss-niche { pointer-events: auto; position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
  gap: calc(3 * var(--gw-u)); min-height: max(84px, calc(112 * var(--gw-u))); padding: calc(12 * var(--gw-u)) calc(5 * var(--gw-u)) calc(7 * var(--gw-u));
  border: 1px solid #3a3d45; border-radius: 46% 46% 5px 5px / 34% 34% 5px 5px; cursor: pointer; color: var(--gw-parch);
  background: radial-gradient(90% 70% at 50% 28%, #1c1f26 0%, #0a0b0e 78%); box-shadow: inset 0 calc(10 * var(--gw-u)) calc(18 * var(--gw-u)) #000c;
  font: 600 var(--gw-t-xs)/1.15 var(--gw-body); text-align: center; }
.gw-oss-niche > i { display: grid; place-items: center; flex: none; width: max(24px, calc(34 * var(--gw-u))); height: max(24px, calc(34 * var(--gw-u))); color: #8d8a82; }
.gw-oss-niche > i svg { width: 100%; height: 100%; }
.gw-oss-niche > b { font: 700 var(--gw-t-xs)/1.15 var(--gw-body); color: inherit; }
.gw-oss-cost { margin-top: auto; display: inline-flex; align-items: center; gap: 4px; font: 700 var(--gw-t-s) var(--gw-body);
  font-variant-numeric: tabular-nums lining-nums; color: var(--gw-muted); }
.gw-oss-cost svg { width: max(11px, calc(15 * var(--gw-u))); height: max(11px, calc(15 * var(--gw-u))); }
.gw-oss-niche[data-state="ok"] { border-color: #8a8272; color: var(--gw-bone); }
.gw-oss-niche[data-state="ok"] > i { color: var(--gw-bone); }
.gw-oss-niche[data-state="ok"] .gw-oss-cost { color: var(--gw-bone); }
.gw-oss-niche[data-state="owned"] { border-color: var(--gw-gold); color: var(--gw-bone);
  background: radial-gradient(90% 70% at 50% 30%, #3a3223 0%, #14110b 80%); }
.gw-oss-niche[data-state="owned"] > i { color: var(--gw-gold); }
.gw-oss-niche[data-state="owned"] .gw-oss-cost { color: var(--gw-gold); letter-spacing: .06em; }
.gw-oss-niche[data-state="needs"], .gw-oss-niche[data-state="locked"] { color: #8f8b81; border-style: dashed; border-color: #34373f; }
.gw-oss-niche[data-state="locked"] > i, .gw-oss-niche[data-state="needs"] > i { color: #5d5b56; }
.gw-oss-niche:hover, .gw-oss-niche:focus-visible, .gw-oss-niche[data-selected] { outline: none; box-shadow: inset 0 calc(10 * var(--gw-u)) calc(18 * var(--gw-u)) #000c, 0 0 0 1px #000, 0 0 0 3px var(--gw-ring); }
.gw-oss-niche[data-just] { animation: gw-oss-place .5s ease-out; }
@keyframes gw-oss-place { 0% { filter: brightness(2.2); transform: scale(1.06); } 100% { filter: none; transform: none; } }
.gw-oss-side { display: flex; flex-direction: column; gap: calc(12 * var(--gw-u)); min-height: 0; overflow-y: auto; padding: 3px; }
.gw-oss-detail, .gw-oss-carry { border: 1px solid var(--gw-bronze-dim); border-radius: 6px; background: linear-gradient(180deg, #161a21f2, #0c0e12f5);
  padding: calc(14 * var(--gw-u)) calc(16 * var(--gw-u)); display: flex; flex-direction: column; gap: calc(7 * var(--gw-u)); }
.gw-oss-detail { min-height: calc(150 * var(--gw-u)); }
.gw-oss-detail h3 { margin: 0; font: 700 var(--gw-t-l) var(--gw-display); letter-spacing: .06em; color: var(--gw-bone); }
.gw-oss-detail p, .gw-oss-carry p { margin: 0; font-size: var(--gw-t-m); color: var(--gw-parch); line-height: 1.3; }
.gw-oss-detail .gw-oss-status { font-size: var(--gw-t-s); color: var(--gw-muted); }
.gw-oss-detail[data-state="ok"] .gw-oss-status { color: var(--gw-bone); }
.gw-oss-detail[data-state="owned"] .gw-oss-status { color: var(--gw-gold); }
.gw-oss-detail .gw-oss-change { font-size: var(--gw-t-s); color: var(--gw-bone); border-left: 2px solid var(--gw-bronze-dim); padding-left: calc(8 * var(--gw-u)); }
.gw-oss-carry .gw-section { text-align: left; margin: 0; }
.gw-oss-carry small { font: 700 var(--gw-t-xs) var(--gw-body); letter-spacing: .12em; text-transform: uppercase; color: var(--gw-muted); }
.gw-oss-chips { display: flex; flex-wrap: wrap; gap: calc(6 * var(--gw-u)); }
.gw-oss-chip { pointer-events: auto; display: inline-flex; align-items: center; gap: 6px; min-height: max(34px, calc(40 * var(--gw-u))); padding: 0 calc(10 * var(--gw-u));
  border: 1px solid #3a3d45; border-radius: 999px; background: #101216; color: var(--gw-parch); cursor: pointer; font: 600 var(--gw-t-s) var(--gw-body); }
.gw-oss-chip svg { width: max(16px, calc(20 * var(--gw-u))); height: max(16px, calc(20 * var(--gw-u))); }
.gw-oss-chip:hover, .gw-oss-chip:focus-visible { outline: none; box-shadow: 0 0 0 1px #000, 0 0 0 3px var(--gw-ring); }
.gw-oss-chip[aria-pressed="true"] { border-color: var(--gw-gold); color: var(--gw-gold); background: #1d1a12; }
.gw-oss-carry .gw-oss-next { color: var(--gw-bone); border-top: 1px solid var(--gw-line); padding-top: calc(8 * var(--gw-u)); }
.gw-oss-carry .gw-oss-next b { color: var(--gw-gold); font-weight: 700; }
.gw-oss-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: calc(10 * var(--gw-u)); }
.gw-oss-foot .gw-hint { text-align: left; }
@media (max-width: 760px), (max-height: 520px) {
  .gw-oss { padding: 8px 10px 6px; gap: 6px; }
  .gw-oss-head { padding-bottom: 4px; }
  .gw-oss-head .gw-dusk-kicker { display: none; }
  .gw-oss-head .gw-banner { font-size: 20px; }
  .gw-oss-niche { min-height: 74px; padding-top: 9px; }
  .gw-oss-niches { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
  .gw-oss-detail { min-height: 0; padding: 8px 10px; gap: 3px; }
  .gw-oss-carry { padding: 8px 10px; gap: 4px; }
  .gw-oss-foot .gw-hint { display: none; }
}
@media (max-width: 760px) {
  .gw-oss-body { display: flex; flex-direction: column; gap: 8px; }
  .gw-oss-side { display: contents; }
  .gw-oss-detail { order: -1; flex: none; }
  .gw-oss-wall { flex: 1 1 0; }
  .gw-oss-carry { order: 2; flex: none; }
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

function svg(doc: Document, body: string): SVGSVGElement {
  const s = doc.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.6');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = body;
  return s;
}

/** Remembrance's mark: a small skull, drawn in the text's colour. */
const SKULL =
  '<path d="M5 11a7 7 0 0 1 14 0c0 2.4-1 3.9-2.5 4.9V19h-9v-3.1C6 14.9 5 13.4 5 11z" fill="currentColor" fill-opacity=".18"/>' +
  '<circle cx="9.3" cy="11.5" r="1.6" fill="currentColor"/><circle cx="14.7" cy="11.5" r="1.6" fill="currentColor"/>' +
  '<path d="M10.5 19v-2M13.5 19v-2M12 14.200v1.3"/>';

/** Glyphs for the niches that are not a skill or a keepsake (24 × 24, stroked). */
const GLYPH = {
  // An open hand.
  hand:
    '<path d="M8 13V6.500a1.3 1.3 0 0 1 2.6 0V11M10.6 11V4.800a1.3 1.3 0 0 1 2.6 0V11M13.2 11V5.800a1.3 1.3 0 0 1 2.6 0V12"/>' +
    '<path d="M15.8 12V8.500a1.2 1.2 0 0 1 2.4 0V15c0 3.3-2.4 6-6 6-3 0-4.6-1.4-6-4l-2-3.800c-.5-1 .9-2 1.8-1L8 14.5" fill="currentColor" fill-opacity=".15"/>',
  // An eye: a second look.
  eye:
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="currentColor" fill-opacity=".12"/>' +
    '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  // A stone turned face down, with the turn's arrow.
  stone:
    '<path d="M4 20c0-5 2-9 8-9s8 4 8 9z" fill="currentColor" fill-opacity=".2"/><path d="M2.5 20h19"/>' +
    '<path d="M7 7a6 6 0 0 1 10 0M17 3.500V7h-3.5"/>',
  // A long coat.
  coat: '<path d="M9 3 5 6.5 7 21h10l2-14.500L15 3l-3 3z" fill="currentColor" fill-opacity=".18"/><path d="M12 6v15M9.5 12h1M9.5 15.500h1"/>',
  // Shards drawn toward an open palm.
  reach:
    '<path d="M12 21a4 4 0 0 1-4-4v-3h8v3a4 4 0 0 1-4 4z" fill="currentColor" fill-opacity=".2"/>' +
    '<path d="M12 3l1.5 2.500L12 8l-1.5-2.500zM4.5 6.500l2.4.7-.7 2.4-2.4-.7zM19.5 6.500l-2.4.7.7 2.4 2.4-.7z"/><path d="M12 10v2" stroke-dasharray="1 2"/>',
  // A banked coal with one curl of smoke (outlined: a flame's fill belongs to candlelight).
  ember:
    '<path d="M5 18c0-2.5 3-4.5 7-4.500s7 2 7 4.5-3 3-7 3-7-.5-7-3z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M9 17.500l1.5-1 1.5 1.2 1.5-1.2 1.5 1"/><path d="M12 10.500c-1.5-1.5 1.5-2.5 0-4.500s1-2.5.5-3.5" opacity=".8"/>',
  // A small casket.
  casket:
    '<path d="M4 10h16v9H4z" fill="currentColor" fill-opacity=".2"/><path d="M4 10l2-4h12l2 4M12 6v13M10 13.500h4"/>',
} as const;

function nicheGlyph(doc: Document, e: OssuaryEntry): SVGSVGElement {
  const g = e.grant;
  switch (g.kind) {
    case 'start-keepsake':
      return keepsakeGlyph(doc, g.id);
    case 'start-school':
      return g.school === 'iron'
        ? svg(doc, GLYPH.hand)
        : skillGlyph(doc, g.school === 'candle' ? 'vigil-candles' : 'last-words');
    case 'reroll':
      return svg(doc, GLYPH.eye);
    case 'banish':
      return svg(doc, GLYPH.stone);
    case 'life':
      return svg(doc, GLYPH.coat);
    case 'reach':
      return svg(doc, GLYPH.reach);
    case 'ember':
      return svg(doc, GLYPH.ember);
    case 'casket':
      return svg(doc, GLYPH.casket);
  }
}

const TIERS: readonly OssuaryTier[] = [1, 2, 3, 4];

/** The status line under a niche's effect: where it stands and what it would take. */
export function nicheStatus(state: OssuaryState, e: OssuaryEntry): string {
  const st = buyState(state, e.id);
  switch (st) {
    case 'owned':
      return 'Yours.';
    case 'ok':
      return `Costs ${e.cost} remembrance. You have ${state.remembrance}.`;
    case 'poor':
      return `Costs ${e.cost} remembrance. You need ${e.cost - state.remembrance} more.`;
    case 'needs':
      return `Costs ${e.cost}. Buy "${ossuaryEntry(e.needs ?? '')?.name ?? 'the one before it'}" first.`;
    case 'locked':
      return `Costs ${e.cost}. This shelf opens when you hold ${TIER_NEEDS[e.tier - 1]} niches. You hold ${state.owned.length}.`;
  }
}

/** What buying this niche changes, in numbers or names: the preview under its effect. */
export function nicheChange(state: OssuaryState, e: OssuaryEntry, cls?: ClassData): string {
  const n = nightStart(state, cls?.life);
  const g = e.grant;
  switch (g.kind) {
    case 'reroll':
      return `Rerolls each night: ${n.rerolls} now, ${n.rerolls + 1} with this.`;
    case 'banish':
      return `Banishes each night: ${n.banishes} now, ${n.banishes + 1} with this.`;
    case 'life':
      return `Life: ${n.life} now, ${n.life + g.points} with this.`;
    case 'reach': {
      const now = BASE_PICKUP_RADIUS + (unlocksFor(state).reach ?? 0);
      return `Reach: ${now} metres now, ${now + g.metres} with this.`;
    }
    case 'start-school': {
      const names = DEALT_SKILLS.filter((id) => SKILLS[id].school === g.school).map(
        (id) => SKILLS[id].name,
      );
      const keeps = cls && cls.id !== 'warden' && cls.school !== g.school;
      const tail = keeps
        ? ` For the Warden only: the ${cls.name.replace(/^The /, '')} keeps her own ${SCHOOL_WORD[cls.school]} skill.`
        : '';
      return `Choose from: ${names.join(', ')}.${tail}`;
    }
    case 'start-keepsake':
      return `${KEEPSAKES[g.id].name}: ${KEEPSAKES[g.id].ranks[0]}`;
    case 'ember':
      return 'You begin at level 2 and choose a card before the first of the dead arrive.';
    case 'casket':
      return 'One piece of gear, chosen from two, before the night begins.';
  }
}

/** One plain sentence: what the next night starts with. */
export function carryLine(state: OssuaryState, cls?: ClassData): string {
  const n = nightStart(state, cls?.life);
  const school = cls?.school === 'candle' ? 'a Candle' : 'an Iron';
  const suits = n.skill && (!cls || startSkillSuits(cls.id, n.skill));
  const parts = [
    n.skill && suits ? SKILLS[n.skill].name : `${school} skill the night chooses`,
    n.keepsake ? KEEPSAKES[n.keepsake].name : 'no keepsake',
    `${n.rerolls} rerolls`,
    n.banishes === 1 ? '1 banish' : `${n.banishes} banishes`,
    `${n.life} life`,
  ];
  let line = `${parts.join(', ')}.`;
  if (n.casket) line += ' A reliquary waits at dusk.';
  if (n.ember) line += ' The Ember is lit: a card waits at dusk.';
  return line;
}

export interface OssuaryPanelOptions {
  state: OssuaryState;
  /** Called with the new state after every purchase, choice and respec. Keep it. */
  onChange(next: OssuaryState): void;
  onBack(): void;
  sound?(kind: UiSound): void;
  doc?: Document;
  /** Who walks next (the class picked last): life and the starting school read from it. */
  heroClass?: ClassId;
}

export function ossuaryPanel(o: OssuaryPanelOptions): PanelView {
  const doc = o.doc ?? document;
  ensureStyles(doc);
  let state = o.state;
  const cls = o.heroClass ? CLASSES[o.heroClass] : undefined;
  let selected: string = OSSUARY.find((e) => buyState(state, e.id) === 'ok')?.id ?? OSSUARY[0]!.id;
  /** The niche a touch may buy: the one that was already selected when the finger came down. */
  let armedTap: string | null = null;
  let sureRespec = false;

  const root = el(doc, 'div', 'gw-root gw-panel');
  root.dataset.panel = 'ossuary';
  const frame = el(doc, 'div', 'gw-oss');
  root.append(frame);

  // ---- head: the name of the place and the purse
  const head = el(doc, 'header', 'gw-oss-head');
  const titles = el(doc, 'div');
  titles.append(
    el(doc, 'div', 'gw-dusk-kicker', 'Under the chapel'),
    el(doc, 'h2', 'gw-banner', 'The Ossuary'),
  );
  const purse = el(doc, 'div', 'gw-oss-purse');
  purse.dataset.ossuaryPurse = '';
  purse.setAttribute('aria-live', 'polite');
  const purseN = el(doc, 'b');
  purse.append(svg(doc, SKULL), purseN, el(doc, 'small', '', 'remembrance'));
  head.append(titles, purse);

  const body = el(doc, 'div', 'gw-oss-body');
  const wall = el(doc, 'div', 'gw-oss-wall');
  const side = el(doc, 'aside', 'gw-oss-side');
  const detail = el(doc, 'div', 'gw-oss-detail');
  detail.setAttribute('aria-live', 'polite');
  const carry = el(doc, 'div', 'gw-oss-carry');
  side.append(detail, carry);
  body.append(wall, side);

  const foot = el(doc, 'footer', 'gw-oss-foot');
  const hint = el(doc, 'p', 'gw-hint');
  hint.append(
    el(doc, 'span', 'gw-for-keys', 'Arrows move. Enter buys the niche you are on.'),
    el(doc, 'span', 'gw-for-pad', 'The stick moves. A buys the niche you are on.'),
    el(doc, 'span', 'gw-for-touch', 'Tap a niche to read it. Tap it again to buy it.'),
  );
  const actions = el(doc, 'div', 'gw-actions');
  const respecBtn = el(doc, 'button', 'gw-btn');
  respecBtn.type = 'button';
  respecBtn.dataset.action = 'respec';
  const back = el(doc, 'button', 'gw-btn', 'Back');
  back.type = 'button';
  back.dataset.primary = '';
  back.dataset.action = 'back';
  const esc = el(doc, 'span', 'gw-key', 'Esc');
  back.append(esc);
  back.addEventListener('click', () => o.onBack());
  actions.append(respecBtn, back);
  foot.append(hint, actions);
  frame.append(head, body, foot);

  const niches = new Map<string, HTMLButtonElement>();

  const commit = (next: OssuaryState) => {
    state = next;
    o.onChange(next);
  };

  const showDetail = () => {
    const e = ossuaryEntry(selected);
    if (!e) return;
    const st = buyState(state, e.id);
    detail.dataset.state = st;
    detail.dataset.niche = e.id;
    detail.replaceChildren(el(doc, 'h3', '', e.name), el(doc, 'p', '', e.effect));
    const change = st === 'owned' ? '' : nicheChange(state, e, cls);
    if (change) detail.append(el(doc, 'p', 'gw-oss-change', change));
    detail.append(el(doc, 'p', 'gw-oss-status', nicheStatus(state, e)));
    for (const [id, b] of niches) {
      if (id === selected) b.dataset.selected = '';
      else delete b.dataset.selected;
    }
  };

  const select = (id: string) => {
    if (selected === id) return;
    selected = id;
    showDetail();
  };

  const tryBuy = (id: string) => {
    const st = buyState(state, id);
    if (st !== 'ok') {
      if (st !== 'owned') o.sound?.('banish');
      return;
    }
    commit(buy(state, id));
    o.sound?.('pick');
    sureRespec = false;
    render(id);
    purse.dataset.bump = '';
    const b = niches.get(id);
    if (b) b.dataset.just = '';
  };

  const nicheLabel = (e: OssuaryEntry, st: BuyState): string => {
    const where =
      st === 'owned'
        ? 'yours'
        : st === 'ok'
          ? `costs ${e.cost}`
          : st === 'poor'
            ? `costs ${e.cost}, not enough yet`
            : `costs ${e.cost}, locked`;
    return `${e.name}: ${e.effect} ${where}`;
  };

  const buildWall = () => {
    niches.clear();
    wall.replaceChildren();
    for (const tier of TIERS) {
      const open = tierOpen(state, tier);
      const shelf = el(doc, 'section', 'gw-oss-shelf');
      shelf.dataset.tier = String(tier);
      if (open) shelf.dataset.open = '';
      const name = el(doc, 'div', 'gw-oss-shelf-name', TIER_NAME[tier]);
      if (!open) {
        const want = TIER_NEEDS[tier - 1]! - state.owned.length;
        name.append(
          el(doc, 'small', '', `Opens when you hold ${TIER_NEEDS[tier - 1]} niches (${want} more)`),
        );
      }
      const row = el(doc, 'div', 'gw-oss-niches');
      for (const e of OSSUARY) {
        if (e.tier !== tier) continue;
        const st = buyState(state, e.id);
        const b = el(doc, 'button', 'gw-oss-niche');
        b.type = 'button';
        b.dataset.niche = e.id;
        b.dataset.state = st;
        b.setAttribute('aria-label', nicheLabel(e, st));
        if (st !== 'ok') b.setAttribute('aria-disabled', 'true');
        const i = el(doc, 'i');
        i.append(nicheGlyph(doc, e));
        const cost = el(doc, 'span', 'gw-oss-cost');
        if (st === 'owned') cost.textContent = 'Yours';
        else cost.append(svg(doc, SKULL), doc.createTextNode(String(e.cost)));
        b.append(i, el(doc, 'b', '', e.name), cost);
        b.addEventListener('focus', () => select(e.id));
        b.addEventListener('pointerenter', (ev) => {
          if ((ev as PointerEvent).pointerType === 'mouse') select(e.id);
        });
        b.addEventListener('pointerdown', (ev) => {
          const touch = (ev as PointerEvent).pointerType !== 'mouse';
          armedTap = !touch || selected === e.id ? e.id : null;
        });
        b.addEventListener('click', (ev) => {
          // A key press (detail 0) buys at once; a first tap on a niche only reads it.
          const fromKey = (ev as MouseEvent).detail === 0;
          if (fromKey || armedTap === e.id) tryBuy(e.id);
          else select(e.id);
          armedTap = null;
        });
        niches.set(e.id, b);
        row.append(b);
      }
      shelf.append(name, row);
      wall.append(shelf);
    }
  };

  const chip = (label: string, on: boolean, key: string, glyph: SVGSVGElement | null) => {
    const c = el(doc, 'button', 'gw-oss-chip');
    c.type = 'button';
    c.dataset.carry = key;
    c.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (glyph) c.append(glyph);
    c.append(doc.createTextNode(label));
    return c;
  };

  const buildCarry = () => {
    carry.replaceChildren(el(doc, 'div', 'gw-section', 'What you carry into the night'));
    const skills = startSkillChoices(state);
    if (skills.length > 0) {
      carry.append(el(doc, 'small', '', 'First skill'));
      const row = el(doc, 'div', 'gw-oss-chips');
      const pickSkill = (id: SkillId | null) => {
        commit(setStartSkill(state, id));
        o.sound?.('hover');
        render(`skill:${id ?? 'any'}`);
      };
      const any = chip('The night chooses', state.startSkill === null, 'skill:any', null);
      any.addEventListener('click', () => pickSkill(null));
      row.append(any);
      for (const id of skills) {
        const c = chip(
          SKILLS[id].name,
          state.startSkill === id,
          `skill:${id}`,
          skillGlyph(doc, id),
        );
        c.addEventListener('click', () => pickSkill(id));
        row.append(c);
      }
      carry.append(row);
      if (state.startSkill && cls && !startSkillSuits(cls.id, state.startSkill)) {
        carry.append(
          el(
            doc,
            'small',
            '',
            `For the Warden only: the ${cls.name.replace(/^The /, '')} keeps her own first skill.`,
          ),
        );
      }
    }
    const keeps = startKeepsakeChoices(state);
    if (keeps.length > 0) {
      carry.append(el(doc, 'small', '', 'Keepsake'));
      const row = el(doc, 'div', 'gw-oss-chips');
      const pickKeep = (id: KeepsakeId | null) => {
        commit(setStartKeepsake(state, id));
        o.sound?.('hover');
        render(`keep:${id ?? 'none'}`);
      };
      const none = chip('None', state.startKeepsake === null, 'keep:none', null);
      none.addEventListener('click', () => pickKeep(null));
      row.append(none);
      for (const id of keeps) {
        const c = chip(
          KEEPSAKES[id].name,
          state.startKeepsake === id,
          `keep:${id}`,
          keepsakeGlyph(doc, id),
        );
        c.addEventListener('click', () => pickKeep(id));
        row.append(c);
      }
      carry.append(row);
    }
    const next = el(doc, 'p', 'gw-oss-next');
    next.dataset.ossuaryNext = '';
    next.append(el(doc, 'b', '', 'Next night: '), doc.createTextNode(carryLine(state, cls)));
    carry.append(next);
    if (!emberLit(state) && state.owned.includes('ember')) {
      carry.append(
        el(doc, 'p', 'gw-oss-status', 'The Ember is cold. It lights after a night you lose.'),
      );
    }
  };

  const buildRespec = () => {
    respecBtn.replaceChildren(
      doc.createTextNode(sureRespec ? 'Sure? Every niche is emptied' : 'Take it all back'),
      el(doc, 'span', 'gw-count', sureRespec ? 'all refunded' : 'free'),
    );
    respecBtn.disabled = state.owned.length === 0;
  };

  /** Rebuild everything that depends on the state, then put focus back where it was. */
  function render(focusKey?: string): void {
    purseN.textContent = String(state.remembrance);
    delete purse.dataset.bump;
    buildWall();
    buildCarry();
    buildRespec();
    showDetail();
    if (focusKey === undefined) return;
    const target =
      niches.get(focusKey) ??
      carry.querySelector<HTMLElement>(`[data-carry="${focusKey}"]`) ??
      (focusKey === 'respec' && !respecBtn.disabled ? respecBtn : null) ??
      niches.get(selected) ??
      back;
    target.focus();
  }

  respecBtn.addEventListener('click', () => {
    if (!sureRespec) {
      sureRespec = true;
      buildRespec();
      return;
    }
    sureRespec = false;
    commit(respec(state));
    o.sound?.('banish');
    render('respec');
  });
  respecBtn.addEventListener('blur', () => {
    if (!sureRespec) return;
    sureRespec = false;
    buildRespec();
  });

  // Arrow keys walk the wall as it is laid out: to the nearest control in that direction.
  root.addEventListener('keydown', (e) => {
    const dir =
      e.key === 'ArrowLeft'
        ? [-1, 0]
        : e.key === 'ArrowRight'
          ? [1, 0]
          : e.key === 'ArrowUp'
            ? [0, -1]
            : e.key === 'ArrowDown'
              ? [0, 1]
              : null;
    if (!dir || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const from = doc.activeElement as HTMLElement | null;
    if (!from || !root.contains(from)) return;
    const next = nearest(root, from, dir[0]!, dir[1]!);
    // Nothing that way: the key stops here (the linear walk would jump somewhere unrelated).
    e.preventDefault();
    e.stopPropagation();
    if (next) {
      next.focus();
      next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  });

  render();
  return {
    element: root,
    focus: niches.get(selected) ?? back,
    key(code) {
      if (code === 'Escape' || code === 'Backspace') {
        o.onBack();
        return true;
      }
      return false;
    },
  };
}

/** The focusable control nearest to `from` in direction (dx, dz), by where they are drawn. */
function nearest(root: HTMLElement, from: HTMLElement, dx: number, dy: number): HTMLElement | null {
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const all = root.querySelectorAll<HTMLElement>('button:not(:disabled)');
  for (let i = 0; i < all.length; i++) {
    const c = all[i]!;
    if (c === from) continue;
    const r = c.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const ox = r.left + r.width / 2 - ax;
    const oy = r.top + r.height / 2 - ay;
    const along = ox * dx + oy * dy;
    if (along < 4) continue;
    const across = Math.abs(ox * dy) + Math.abs(oy * dx);
    // Overlapping the row or column counts as straight ahead.
    const overlap =
      dx !== 0
        ? r.bottom > a.top + 2 && r.top < a.bottom - 2
        : r.right > a.left + 2 && r.left < a.right - 2;
    const score = along + across * (overlap ? 0.35 : 3);
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** What `openOssuary` reads and writes: the save's Ossuary, through whoever owns the save. */
export interface OssuaryStore {
  get(): OssuaryState;
  set(next: OssuaryState): void;
  /** The class picked last, if the save knows one. */
  heroClass?(): ClassId;
}

/** Show the Ossuary over the title. Returns a closer. `onClose` runs once it is shut. */
export function openOssuary(ctx: PanelCtx, store: OssuaryStore, onClose?: () => void): () => void {
  let close: (() => void) | null = null;
  const shut = () => {
    const c = close;
    close = null;
    if (!c) return;
    play(ctx, 'close');
    c();
    onClose?.();
  };
  const view = ossuaryPanel({
    state: store.get(),
    onChange: (next) => store.set(next),
    onBack: shut,
    sound: (kind) => play(ctx, kind),
    doc: ctx.ui.layers.panels.ownerDocument,
    heroClass: store.heroClass?.(),
  });
  close = showPanel(ctx, view, { label: 'The Ossuary' });
  return shut;
}

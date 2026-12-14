/**
 * Procedural glyphs for the HUD and the panels: small inline SVGs drawn in code (no image files).
 * Skill, keepsake, gear and rite glyphs draw in `currentColor` (bone or iron, never a state hue).
 * The four state marks are the one place a state colour appears in the UI, each with its own
 * shape, matching the fx lane's world marks (fx brief item 1): a mound with a wisp, a nail with
 * a ring, a flame, an epitaph sigil.
 */
import type { GearSlot, KeepsakeId, RiteId, SkillId, StateId } from '../rules/types';
import { STATE_COLOR } from '../rules/types';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Stroke-drawn bodies (24 × 24 viewBox), stroked in currentColor. */
const SKILL_PATHS: Record<SkillId, string> = {
  // A spade: shaft, grip and blade, with the swing's arc behind it.
  'gravediggers-arc':
    '<path d="M4 15a10 10 0 0 1 15-9" stroke-dasharray="2 2.2" opacity=".7"/>' +
    '<path d="M15 3l5 5M13.5 9.5l-6 6"/><path d="M5 14l5 5-2.5 2.5c-1.6 1.6-4.4 1.6-5-1.5-.3-1.3.2-2.4 1-3.2z" fill="currentColor" fill-opacity=".25"/>',
  // Three long nails in a fan.
  'coffin-nails':
    '<path d="M12 21V6M9.5 6h5"/><path d="M7 20 4.5 7M2.6 7.6l4-.9"/><path d="M17 20l2.5-13M17.4 6.7l4 .9"/>',
  // A spoked wheel with a burning rim.
  'hearse-wheel':
    '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/>' +
    '<path d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6 6 18" stroke-width="1.3"/>',
  // A candle with its flame (outlined: the flame's fill colour belongs to candlelight).
  'vigil-candles':
    '<path d="M8.5 11h7v10h-7z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M12 2.5c2 2.4 2.6 3.8 2.6 5A2.6 2.6 0 0 1 12 10a2.6 2.6 0 0 1-2.6-2.5c0-1.2.6-2.6 2.6-5z"/>' +
    '<path d="M7 21h10"/>',
  // A bell with its clapper and the toll's rings.
  'passing-bell':
    '<path d="M6 16c1-1.5 1-3.5 1-6a5 5 0 0 1 10 0c0 2.5 0 4.5 1 6z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M4.5 16h15M12 3V5M10.5 18.5a1.5 1.5 0 0 0 3 0"/><path d="M2 9c.2-2 1-3.5 2-4.5M22 9c-.2-2-1-3.5-2-4.5" opacity=".7"/>',
  // A headstone with carved lines.
  'last-words':
    '<path d="M6 21V9a6 6 0 0 1 12 0v12z" fill="currentColor" fill-opacity=".2"/>' +
    '<path d="M3.5 21h17M9 11h6M9 14h6M10 17h4"/>',
  // A coffin carried shoulder-high.
  pallbearers:
    '<path d="M9 2.5h6l2.5 5-3 14h-5l-3-14z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M12 6v6M10 8.5h4"/>',
  // Hands breaking out of the ground.
  'grasping-plot':
    '<path d="M2.5 20.5h19"/><path d="M7 20.5v-6l-2-3M7 14.5l-.5-5M7 14.5 8 9.5M7 14.5l2.5-3"/>' +
    '<path d="M16 20.5v-8l-1.5-4M16 12.5V7.5M16 12.5 17.5 8M16 12.5l2.4-2.6"/>',
  // A raven, wings swept for the dive.
  'murder-of-ravens':
    '<path d="M2 8c3 0 6 1.5 8.5 4.5L12 15l1.5-2.5C16 9.5 19 8 22 8c-2.5 1.5-4 3.5-5 6l-5 6-5-6c-1-2.5-2.5-4.5-5-6z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M12 15v5"/>',
  // The coffin carries the bell.
  'funeral-march':
    '<path d="M8 9h8l2 4-2.5 8.5h-7L6 13z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M9 7c0-2.5 1.3-4.5 3-4.5S15 4.5 15 7zM8 7h8"/>',
  // A skull, the choir's chorister.
  'ossuary-choir':
    '<path d="M5 11a7 7 0 0 1 14 0c0 2.2-1 3.4-2 4.2V19H7v-3.8C6 14.4 5 13.2 5 11z" fill="currentColor" fill-opacity=".2"/>' +
    '<circle cx="9.3" cy="11" r="1.6" fill="currentColor"/><circle cx="14.7" cy="11" r="1.6" fill="currentColor"/>' +
    '<path d="M10 19v2.5M14 19v2.5M12 14.5v1.5"/>',
  // A raven perched on a headstone.
  'carrion-verdict':
    '<path d="M7 22V14a5 5 0 0 1 10 0v8z" fill="currentColor" fill-opacity=".2"/>' +
    '<path d="M4.5 22h15M10 16h4M10 19h4"/>' +
    '<path d="M8 8.5c1.5-2.5 4-3 6-2l3-1.5-1.5 2.5c.5 1.5 0 3-1.5 3.5H9.5z" fill="currentColor" fill-opacity=".35"/>',
  // A wheel studded with nails.
  'breaking-wheel':
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>' +
    '<path d="M12 5v14M5 12h14" stroke-width="1.3"/>' +
    '<path d="M12 5V1.5M12 19v3.5M5 12H1.5M19 12h3.5M7 7 4.5 4.5M17 17l2.5 2.5M17 7l2.5-2.5M7 17l-2.5 2.5"/>',
  // An open pit with no stone.
  'unmarked-grave':
    '<path d="M2.5 13h19"/><path d="M5 13c1 5 3 7.5 7 7.5s6-2.5 7-7.5" fill="currentColor" fill-opacity=".3"/>' +
    '<path d="M8 10.5l1-2M12 10V7.5M16 10.5l-1-2" opacity=".7"/>',
  // A beetle under a clock's tick marks.
  deathwatch:
    '<path d="M12 9c3 0 5 2.5 5 6s-2 6-5 6-5-2.5-5-6 2-6 5-6z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M12 9v12M9.5 7.5 12 9l2.5-1.5M7 13l-3-1M7 16H3.5M7.5 19l-2.5 1.5M17 13l3-1M17 16h3.5M16.5 19l2.5 1.5"/>' +
    '<path d="M6 3.5 7 5M12 2v2M18 3.5 17 5" opacity=".7"/>',
};

const KEEPSAKE_PATHS: Record<KeepsakeId, string> = {
  whetstone:
    '<path d="M4 15 15 4c1.5-1.5 4-1 5 .5s1 3-.5 4.5L9 20c-1.5 1.5-4 1-5-.5S2.5 16.5 4 15z" fill="currentColor" fill-opacity=".25"/><path d="M8 13l5-5M10 15l5-5" opacity=".7"/>',
  'spare-nails': '<path d="M8 21V7M5.5 7h5"/><path d="M16 21V5M13.5 5h5"/>',
  tallow:
    '<path d="M12 3c3 4.5 6 8 6 11.5a6 6 0 0 1-12 0C6 11 9 7.5 12 3z" fill="currentColor" fill-opacity=".25"/><path d="M10 15.5a2.3 2.3 0 0 0 2 2" opacity=".8"/>',
  'black-ribbon':
    '<path d="M12 11C9 6 4.5 5.5 4.5 8.5S9 12 12 11zM12 11c3-5 7.5-5.5 7.5-2.5S15 12 12 11z" fill="currentColor" fill-opacity=".3"/><path d="M12 11l-4 10M12 11l4 10"/>',
};

const GEAR_PATHS: Record<GearSlot, string> = {
  weapon: '<path d="M18 3 8 13M15 3h3v3M6 12l6 6M4.5 19.5 8 16"/>',
  helm: '<path d="M5 19v-6a7 7 0 0 1 14 0v6h-4v-4H9v4z" fill="currentColor" fill-opacity=".2"/><path d="M12 6v5"/>',
  armor:
    '<path d="M7 4 4 6v6l3 1v7h10v-7l3-1V6l-3-2-2 2.5h-6z" fill="currentColor" fill-opacity=".2"/><path d="M12 7v13"/>',
  boots: '<path d="M7 3h5v10l7 3v4H7z" fill="currentColor" fill-opacity=".2"/><path d="M7 17h12"/>',
  relic:
    '<path d="M8 3c0 3 1.5 5 4 6 2.5-1 4-3 4-6"/><circle cx="12" cy="15" r="5" fill="currentColor" fill-opacity=".2"/><path d="M12 12.5v5M9.5 15h5"/>',
};

const RITE_PATHS: Record<RiteId, string> = {
  salt: '<path d="M3 20h18L16 9l-2 3-2-6-2 6-2-3z" fill="currentColor" fill-opacity=".25"/><path d="M12 3v1M18 5l-.7.7M6 5l.7.7"/>',
  'open-gate':
    '<path d="M4 21V9a8 8 0 0 1 16 0v12"/><path d="M4 21h4V11M20 21h-4V11"/><path d="M8 11l3.5 1v8M16 11l-3.5 1v8" opacity=".7"/>',
  mourning:
    '<path d="M12 3c-4 4-6.5 8-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 11 16 7 12 3z" fill="currentColor" fill-opacity=".2"/><path d="M12 9v9M8.5 13h7"/>',
  // An hourglass, nearly run.
  'quiet-hour':
    '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>' +
    '<path d="M9 19.5c1-1.5 2-2 3-2s2 .5 3 2z" fill="currentColor" fill-opacity=".4"/>',
  // A wrist bound in a chain.
  'bound-dead':
    '<path d="M8 21V10c0-2 1.5-3 4-3s4 1 4 3v11" fill="currentColor" fill-opacity=".2"/>' +
    '<ellipse cx="8" cy="13" rx="2.2" ry="3"/><ellipse cx="12" cy="13" rx="2.2" ry="3"/><ellipse cx="16" cy="13" rx="2.2" ry="3"/>',
};

/** State marks: filled in the state's own colour. */
const STATE_PATHS: Record<StateId, string> = {
  // A grave mound with a wisp rising.
  grave:
    '<path d="M2.5 20.5c1.5-5 5.5-7 9.5-7s8 2 9.5 7z" fill="C" fill-opacity=".55"/><path d="M12 13c-2-2.5 1.8-4 0-6.5S11 3 12.6 2" stroke="C" fill="none" stroke-width="2" stroke-linecap="round"/>',
  // A nail through a ring.
  pinned:
    '<ellipse cx="12" cy="18" rx="7.5" ry="3" stroke="C" fill="none" stroke-width="2"/><path d="M12 19V5M8 4.5h8" stroke="C" fill="none" stroke-width="2.6" stroke-linecap="round"/>',
  // A flame.
  candlelight:
    '<path d="M12 2c3.5 4 6 7.5 6 11.5a6 6 0 0 1-12 0c0-2.5 1.2-4.2 2.4-5.4.2 1.6.9 2.8 2 3.2C9.8 8 10.6 5 12 2z" fill="C"/>',
  // An epitaph sigil: a lozenge with a carved cross.
  named:
    '<path d="M12 2 20 12 12 22 4 12z" fill="C" fill-opacity=".35" stroke="C" stroke-width="2" stroke-linejoin="round"/><path d="M12 7v10M8.5 11h7" stroke="C" stroke-width="2" stroke-linecap="round"/>',
};

function stroked(body: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** Parse an SVG string into an element (one per call; callers build DOM once, not per frame). */
function svgEl(doc: Document, markup: string): SVGSVGElement {
  const tpl = doc.createElement('template');
  tpl.innerHTML = markup;
  const el = tpl.content.firstElementChild as SVGSVGElement | null;
  if (el) return el;
  return doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
}

export function skillGlyph(doc: Document, id: SkillId): SVGSVGElement {
  return svgEl(doc, stroked(SKILL_PATHS[id] ?? ''));
}

export function keepsakeGlyph(doc: Document, id: KeepsakeId): SVGSVGElement {
  return svgEl(doc, stroked(KEEPSAKE_PATHS[id] ?? ''));
}

export function gearGlyph(doc: Document, slot: GearSlot): SVGSVGElement {
  return svgEl(doc, stroked(GEAR_PATHS[slot] ?? ''));
}

export function riteGlyph(doc: Document, id: RiteId): SVGSVGElement {
  return svgEl(doc, stroked(RITE_PATHS[id] ?? ''));
}

/** The state's mark in its own colour (the one UI use of a state hue). */
export function stateMark(doc: Document, id: StateId): SVGSVGElement {
  const body = STATE_PATHS[id].replaceAll('"C"', `"${STATE_COLOR[id]}"`);
  return svgEl(doc, `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`);
}

/** A blank glyph (an empty slot). */
export function emptyGlyph(doc: Document): SVGSVGElement {
  return svgEl(doc, stroked('<path d="M9 12h6" opacity=".35"/>'));
}

/** For tests: every skill has a glyph body. */
export const GLYPH_SKILLS = Object.keys(SKILL_PATHS) as SkillId[];

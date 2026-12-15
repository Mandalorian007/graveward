/**
 * The end-of-night report's own styles, on top of the panel sheet (`style.ts`). Injected once
 * per document, after the UI sheet.
 *
 * Colour (D-004): life is the HUD's blood red; the dead, bars and chart marks are bone, told
 * apart by shape; pale gold appears only on "New best" and on a chain you had never found. No
 * state hue outside the state marks on the chain pills.
 */
import { ensureUiStyles } from './style';

const STYLE_ID = 'gw-report-style';
const R = '.gw-panel.gw-report[data-panel="end"]';

const CSS = `
/* The report is taller than a dialog: it may use the whole window, and scrolls inside its sheet. */
.tc-panel.gw-stack-panel:has(.gw-report) { max-width: 100%; max-height: 100%; overflow: visible; }
${R} { padding: 6px; }
/* The report may use the window's full height, short of the safe area (a phone's notch and home
   bar), and is never taller than that: the sheet's own scroll, not the window's edge, takes
   whatever does not fit, so the buttons are always on screen. */
/* (The second selector outranks the engine's own host padding for touch-sized screens.) */
.tc-panel-host:has(.gw-report), .tc-overlay[data-units] .tc-layer[data-layer] .tc-panel-host:has(.gw-report) { padding-top: var(--tc-safe-top-px, 0px); padding-bottom: var(--tc-safe-bottom-px, 0px); }
${R} > .gw-sheet { width: min(calc(100vw - 16px), calc(1130 * var(--gw-u))); min-width: 0; align-items: stretch;
  max-height: calc(100dvh - var(--tc-safe-top-px, 0px) - var(--tc-safe-bottom-px, 0px) - 12px);
  display: flex; flex-direction: column; gap: calc(9 * var(--gw-u)); padding: calc(13 * var(--gw-u)) calc(24 * var(--gw-u)) 0; }
${R} .gw-rtop { display: flex; flex-direction: column; align-items: center; gap: calc(7 * var(--gw-u)); }
${R} .gw-banner { font-size: max(22px, calc(36 * var(--gw-u))); }
${R} .gw-rcause { display: flex; flex-direction: column; align-items: center; gap: calc(6 * var(--gw-u)); max-width: 100%; }
${R} .gw-cause { max-width: calc(900 * var(--gw-u)); }
${R} .gw-cause b { color: var(--gw-bone); }
${R} .gw-rhow { display: block; color: var(--gw-bone); }
${R} .gw-rwhen { color: var(--gw-muted); white-space: nowrap; }
${R} .gw-rblows { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px calc(12 * var(--gw-u));
  font-size: var(--gw-t-s); color: var(--gw-parch); }
${R} .gw-rblows > small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .14em; text-transform: uppercase; color: var(--gw-muted); }
${R} .gw-rblowlist { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px calc(14 * var(--gw-u)); }
${R} .gw-rblow { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
${R} .gw-rblow b { color: var(--gw-bone); font-weight: 700; }
${R} .gw-rblow em { font-style: normal; color: var(--gw-parch); font-variant-numeric: tabular-nums lining-nums; }
${R} .gw-rblow .gw-rbar { width: max(34px, calc(56 * var(--gw-u))); }
${R} .gw-rblow .gw-rbar > i { background: var(--gw-blood-hi); }
${R} .gw-tip { max-width: calc(760 * var(--gw-u)); }

${R} .gw-rbar { display: block; flex: none; height: max(5px, calc(7 * var(--gw-u))); border-radius: 2px; background: #ffffff12; overflow: hidden; }
${R} .gw-rbar > i { display: block; height: 100%; min-width: 2px; border-radius: 2px; background: var(--gw-parch); }

${R} .gw-rtiles { align-items: flex-start; gap: calc(40 * var(--gw-u)); flex-wrap: wrap; row-gap: 6px;
  border-top: 1px solid var(--gw-line); border-bottom: 1px solid var(--gw-line); padding: calc(6 * var(--gw-u)) 0; }
${R} .gw-stat { min-width: calc(76 * var(--gw-u)); }
${R} .gw-stat b { font-size: max(18px, calc(25 * var(--gw-u))); }
${R} .gw-stat[data-best] b { color: var(--gw-gold); }
${R} .gw-rrec { display: block; white-space: nowrap; font-size: var(--gw-t-xs); line-height: 1.25; }
${R} .gw-rbest { margin-right: 6px; font: 700 var(--gw-t-xs) var(--gw-display); font-style: normal; letter-spacing: .12em; text-transform: uppercase;
  color: var(--gw-gold); margin-top: 2px; }
${R} .gw-rnote { font: 400 var(--gw-t-xs) var(--gw-body); color: var(--gw-muted); letter-spacing: .02em;
  font-variant-numeric: tabular-nums lining-nums; }

/* What the night carried out of the yard: quiet lines under the tiles, never louder than them. */
${R} .gw-rnotes { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px calc(22 * var(--gw-u));
  margin-top: calc(-4 * var(--gw-u)); }
${R} .gw-rnote-line { margin: 0; font: 400 var(--gw-t-s) var(--gw-body); letter-spacing: .02em; color: var(--gw-parch);
  font-variant-numeric: tabular-nums lining-nums; }
${R} .gw-rnote-line[data-gold] { color: var(--gw-gold); }

${R} .gw-rhead { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 10px; text-align: left; }
${R} .gw-rhead small { font: 400 var(--gw-t-xs) var(--gw-body); letter-spacing: .02em; text-transform: none; color: var(--gw-muted);
  font-variant-numeric: tabular-nums lining-nums; }
${R} .gw-rnight { display: flex; flex-direction: column; gap: calc(5 * var(--gw-u)); }

/* The chart. */
${R} .gw-rchart { display: flex; flex-direction: column; gap: 3px; }
${R} .gw-rlegend { display: flex; flex-wrap: wrap; gap: 2px calc(16 * var(--gw-u)); font: 400 var(--gw-t-xs) var(--gw-body);
  letter-spacing: .01em; text-transform: none; color: var(--gw-parch); }
${R} .gw-rkey { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
${R} .gw-rswatch { position: relative; display: block; flex: none; width: 14px; height: 10px; }
${R} .gw-rswatch[data-kind="life"] { height: 2px; background: var(--gw-blood-hi); border-radius: 1px; }
${R} .gw-rswatch[data-kind="dead"] { background: color-mix(in srgb, var(--gw-bone) 26%, transparent);
  border-top: 1px solid color-mix(in srgb, var(--gw-bone) 60%, transparent); }
${R} .gw-rswatch[data-kind="level"] { width: 1px; height: 8px; margin: 0 3px; background: var(--gw-bone); }
${R} .gw-rswatch[data-kind="elite"] { width: 7px; height: 7px; margin: 0 2px; transform: rotate(45deg); border: 1.5px solid var(--gw-bone); }
${R} .gw-rswatch[data-kind="reliquary"] { width: 6px; height: 6px; margin: 0 2px; background: var(--gw-bone); }
${R} .gw-rswatch[data-kind="stay"] { width: 8px; height: 8px; margin: 0 2px; border-radius: 50%; border: 1.5px solid var(--gw-bone); }
${R} .gw-rswatch[data-kind="boss"] { width: 3px; margin: 0 3px; background: var(--gw-bone); }
${R} .gw-rswatch[data-kind="boss-dead"] { width: 0; margin: 0 4px; border-left: 2px dashed var(--gw-bone); }
${R} .gw-rswatch[data-kind="death"] { width: 2px; margin: 0 4px; background: var(--gw-blood-hi); }
${R} .gw-rplot { position: relative; height: max(58px, calc(84 * var(--gw-u))); background: #07090c99;
  border: 1px solid var(--gw-line); border-radius: 3px; overflow: hidden; }
${R} .gw-rplot > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; }
${R} .gw-rdead { fill: color-mix(in srgb, var(--gw-bone) 22%, transparent); stroke: color-mix(in srgb, var(--gw-bone) 55%, transparent);
  stroke-width: 1; vector-effect: non-scaling-stroke; }
${R} .gw-rgrid { stroke: #ffffff14; stroke-width: 1; stroke-dasharray: 3 5; vector-effect: non-scaling-stroke; }
${R} .gw-rlife { fill: none; stroke: var(--gw-blood-hi); stroke-width: 2; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
${R} .gw-rmark { position: absolute; display: block; transform: translateX(-50%); pointer-events: auto; }
${R} .gw-rmark[data-kind="level"] { bottom: 0; width: 1px; height: 8px; background: color-mix(in srgb, var(--gw-bone) 85%, transparent); }
${R} .gw-rmark[data-kind="elite"] { top: 5px; width: 7px; height: 7px; transform: translateX(-50%) rotate(45deg);
  border: 1.5px solid var(--gw-bone); background: #0c0e12; }
${R} .gw-rmark[data-kind="reliquary"] { top: 19px; width: 6px; height: 6px; background: var(--gw-bone); box-shadow: 0 0 0 1px #0c0e12; }
${R} .gw-rmark[data-kind="stay"] { top: 31px; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--gw-bone); background: #0c0e12; }
${R} .gw-rmark[data-kind="boss"] { top: 0; bottom: 0; width: 3px; background: var(--gw-bone); }
${R} .gw-rmark[data-kind="boss-dead"] { top: 0; bottom: 0; width: 0; border-left: 2px dashed var(--gw-bone); }
${R} .gw-rmark[data-kind="death"] { top: 0; bottom: 0; width: 2px; transform: translateX(-100%); background: var(--gw-blood-hi); }
${R} .gw-rword { position: absolute; top: 3px; padding: 0 6px; font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .08em;
  text-transform: uppercase; color: var(--gw-bone); white-space: nowrap; text-shadow: 0 0 3px #000, 0 1px 3px #000; }
${R} .gw-rword[data-kind="boss-dead"] { top: calc(3px + 1.4em); }
${R} .gw-rword[data-kind="death"] { top: auto; bottom: 10px; }
${R} .gw-raxis { display: flex; justify-content: space-between; font-size: var(--gw-t-xs); color: var(--gw-muted);
  font-variant-numeric: tabular-nums lining-nums; }

/* Build, the dead and the chains side by side; what you carried in a strip under them. */
${R} .gw-rcols2 { display: grid; grid-template-columns: minmax(0, 2.75fr) minmax(0, 1.05fr) minmax(0, 1.2fr);
  grid-template-areas: "build dead chains" "carried carried carried"; gap: calc(7 * var(--gw-u)) calc(26 * var(--gw-u)); align-items: start; }
${R} .gw-rcols2[data-plain] { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); grid-template-areas: "build chains" "carried carried"; }
${R} .gw-rcol[data-col="build"] { grid-area: build; }
${R} .gw-rcol[data-col="dead"] { grid-area: dead; }
${R} .gw-rcol[data-col="chains"] { grid-area: chains; }
${R} .gw-rcol[data-col="carried"] { grid-area: carried; }
${R} .gw-rcol { display: flex; flex-direction: column; gap: calc(6 * var(--gw-u)); min-width: 0; }
${R} .gw-rskills { display: flex; flex-direction: column; gap: calc(3 * var(--gw-u)); }
${R} .gw-rrow { display: grid; grid-template-columns: minmax(0, 1fr) calc(76 * var(--gw-u)) 4em 3.4em 10.2em;
  align-items: center; gap: calc(10 * var(--gw-u)); font-size: var(--gw-t-s); color: var(--gw-parch); }
/* The column heads share the rows' grid (same font size on the row, smaller on the words). */
${R} .gw-rcols > span { font-size: var(--gw-t-xs); color: var(--gw-muted); }
${R} .gw-rcols .gw-rshare { display: block; }
${R} .gw-rnum { text-align: right; font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }
${R} .gw-rrow:not(.gw-rcols) .gw-rnum { color: var(--gw-bone); font-weight: 700; }
${R} .gw-rrow:not(.gw-rcols) .gw-rchains[data-none] { color: var(--gw-faint); font-weight: 400; }
${R} .gw-rname { gap: 7px; }
${R} .gw-rname > i { width: max(18px, calc(21 * var(--gw-u))); height: max(18px, calc(21 * var(--gw-u))); }
${R} .gw-rname[data-vow] > i { border-width: 1px; border-style: solid; padding: 1px; }
${R} .gw-rname > span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${R} .gw-rname small { font-size: var(--gw-t-xs); color: var(--gw-muted); margin-left: 7px; }
${R} .gw-rshare { display: flex; align-items: center; gap: 8px; min-width: 0; }
${R} .gw-rshare .gw-rbar { flex: 1 1 auto; min-width: 0; height: max(7px, calc(10 * var(--gw-u))); }
${R} .gw-rshare em { flex: none; width: 4ch; text-align: right; font-style: normal; color: var(--gw-bone); font-weight: 700;
  font-variant-numeric: tabular-nums lining-nums; }
${R} .gw-rempty { margin: 0; font-size: var(--gw-t-s); color: var(--gw-muted); }
${R} .gw-ritems { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px calc(20 * var(--gw-u)); padding-top: calc(6 * var(--gw-u));
  border-top: 1px solid var(--gw-line); }
${R} .gw-ritems .gw-entry { max-width: 100%; gap: 6px; font-size: var(--gw-t-xs); }
${R} .gw-ritems .gw-entry > i { width: max(16px, calc(18 * var(--gw-u))); height: max(16px, calc(18 * var(--gw-u))); }

${R} .gw-rkinds { display: flex; flex-direction: column; gap: calc(3 * var(--gw-u)); }
${R} .gw-rkind { display: grid; grid-template-columns: minmax(0, 11ch) minmax(0, 1fr) 6ch; align-items: center; gap: 10px;
  font-size: var(--gw-t-s); color: var(--gw-parch); }
${R} .gw-rkind > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${R} .gw-rkind b { text-align: right; color: var(--gw-bone); font-variant-numeric: tabular-nums lining-nums; }
${R} .gw-rfacts { display: flex; flex-direction: column; gap: calc(2 * var(--gw-u)); padding-top: calc(5 * var(--gw-u));
  border-top: 1px solid var(--gw-line); margin: calc(2 * var(--gw-u)) 0 calc(4 * var(--gw-u)); }
${R} .gw-rfact { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 10px; font-size: var(--gw-t-s); color: var(--gw-parch); }
${R} .gw-rfact b { margin-left: auto; }
${R} .gw-rfact b { color: var(--gw-bone); text-align: right; font-variant-numeric: tabular-nums lining-nums; }
${R} .gw-rfact b small { font-weight: 400; color: var(--gw-muted); font-size: var(--gw-t-xs); }
${R} .gw-rchainlist { display: flex; flex-direction: column; gap: calc(3 * var(--gw-u)); }
${R} .gw-rchain { display: grid; grid-template-columns: max(14px, calc(17 * var(--gw-u))) minmax(0, 1fr) auto; align-items: center; gap: 7px;
  font-size: var(--gw-t-s); color: var(--gw-parch); }
${R} .gw-rchain > i { display: block; height: max(14px, calc(17 * var(--gw-u))); }
${R} .gw-rchain > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${R} .gw-rchain b { color: var(--gw-bone); font-variant-numeric: tabular-nums lining-nums; }
/* Gold is kept for a kind of chain you had never found before. */
${R} .gw-rchain em { font: 700 var(--gw-t-xs) var(--gw-display); font-style: normal; letter-spacing: .1em; text-transform: uppercase;
  color: var(--gw-gold); margin-left: 7px; }
/* The buttons stay in reach over a scrolling sheet, on a solid foot so nothing reads through. */
${R} .gw-sheet > .gw-actions { background: #0c0e12; border-top: 1px solid var(--gw-line); margin: 0 calc(-24 * var(--gw-u));
  padding: calc(9 * var(--gw-u)) 0 calc(11 * var(--gw-u)); border-radius: 0 0 8px 8px; }

/* A narrow window: one column, and a skill is a small block instead of a table row. */
@media (max-width: 1000px) {
  ${R} .gw-rcols2, ${R} .gw-rcols2[data-plain] { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas: "build build" "dead chains" "carried carried"; }
  ${R} .gw-rcols2[data-plain] { grid-template-areas: "build build" "chains chains" "carried carried"; }
  ${R} .gw-rrow { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 4em 3.4em 10.6em; }
}
@media (max-width: 760px) {
  ${R} > .gw-sheet { padding-left: 12px; padding-right: 12px; }
  ${R} .gw-sheet > .gw-actions { margin-left: -12px; margin-right: -12px; }
  ${R} .gw-rtiles { gap: 6px 18px; }
  ${R} .gw-stat { min-width: 0; }
}
@media (max-width: 520px) {
  ${R} .gw-rcols2, ${R} .gw-rcols2[data-plain] { grid-template-columns: minmax(0, 1fr); gap: 10px;
    grid-template-areas: "build" "dead" "chains" "carried"; }
  ${R} .gw-rcols2[data-plain] { grid-template-areas: "build" "chains" "carried"; }
  ${R} .gw-rcols { display: none; }
  ${R} .gw-rrow { grid-template-columns: minmax(0, 1fr) auto auto auto; gap: 2px 12px; padding-bottom: 5px; border-bottom: 1px solid #ffffff0d; }
  ${R} .gw-rname { grid-column: 1 / -1; }
  ${R} .gw-rname > span { white-space: normal; }
  ${R} .gw-rrow .gw-rnum::after { content: ' ' attr(data-label); font-weight: 400; color: var(--gw-muted); font-size: var(--gw-t-xs); }
  ${R} .gw-rrow .gw-rchains[data-none] { display: none; }
  ${R} .gw-rblow .gw-rbar { display: none; }
}
/* A wide screen (1366x768, 1280x720, 1920x1080): sizes scale with the window, so it is the
   shape that runs out of height. Three columns fit, and a long night packs closer to stay on
   one screen. */
@media (min-width: 1001px) and (min-aspect-ratio: 3/2) {
  ${R} > .gw-sheet { gap: calc(6 * var(--gw-u)); padding-top: calc(10 * var(--gw-u)); }
  ${R} .gw-rtop { gap: calc(3 * var(--gw-u)); }
  ${R} .gw-banner { font-size: max(22px, calc(32 * var(--gw-u))); }
  ${R} .gw-rcause { gap: calc(3 * var(--gw-u)); }
  ${R} .gw-rtiles { padding: calc(3 * var(--gw-u)) 0; }
  ${R} .gw-rnotes { margin-top: calc(-2 * var(--gw-u)); }
  ${R} .gw-rnight { gap: calc(3 * var(--gw-u)); }
  ${R} .gw-rplot { height: max(52px, calc(62 * var(--gw-u))); }
  ${R} .gw-rcol { gap: calc(4 * var(--gw-u)); }
  ${R} .gw-rskills, ${R} .gw-rkinds, ${R} .gw-rchainlist { gap: calc(1 * var(--gw-u)); }
  ${R} .gw-rname > i { width: max(16px, calc(17 * var(--gw-u))); height: max(16px, calc(17 * var(--gw-u))); }
  ${R} .gw-rchain > i { height: max(14px, calc(15 * var(--gw-u))); }
  ${R} .gw-rfacts { padding-top: calc(3 * var(--gw-u)); margin: 0 0 calc(2 * var(--gw-u)); }
  ${R} .gw-ritems { padding-top: calc(4 * var(--gw-u)); }
  ${R} .gw-sheet > .gw-actions { padding: calc(6 * var(--gw-u)) 0 calc(7 * var(--gw-u)); }
}
/* A short window (a phone held sideways): tighter, and the sheet scrolls under fixed buttons. */
@media (max-height: 520px) {
  ${R} > .gw-sheet { gap: 6px; padding: 8px 14px 0; }
  ${R} .gw-banner { font-size: 20px; }
  ${R} .gw-rtop { gap: 3px; }
  ${R} .gw-rtiles { padding: 4px 0; gap: 4px 24px; }
  ${R} .gw-stat b { font-size: 17px; }
  ${R} .gw-rplot { height: 52px; }
  ${R} .gw-rword[data-kind="death"] { bottom: 9px; }
}
`;

export function ensureReportStyles(doc: Document): void {
  ensureUiStyles(doc);
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.append(style);
}

/**
 * The codex's own sheet (kept apart from `style.ts`, which other lanes edit). Same iron, bronze
 * and bone as the panels. The book is two dark pages with a window between them on the page of
 * the dead: the window is a hole to the canvas, where the scene stands the model.
 *
 * No state hue is used here except through the state chips and marks themselves, and no gold:
 * nothing in the book is "yours" in the HUD's sense. "New" is bone.
 */
const STYLE_ID = 'gw-codex-style';

const CSS = `
.tc-panel-host:has(.gw-panel[data-panel="codex"]) .tc-backdrop { background: transparent; }
.tc-panel.gw-stack-panel:has(.gw-panel[data-panel="codex"]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%; }
/* Opened over a paused night: the book is the only thing on screen. */
:root[data-gw-codex] .gw-hud { visibility: hidden; }
:root[data-gw-codex] .tc-panel.gw-stack-panel:not(:has(.gw-panel[data-panel="codex"])) { visibility: hidden; }
:root[data-gw-codex] .tc-panel-host:not(:has(.gw-panel[data-panel="codex"])) .tc-backdrop { visibility: hidden; }

.gw-cx { width: 100%; height: 100%; max-width: none; padding: 0; gap: 0; align-items: stretch;
  --cx-pad: calc(18 * var(--gw-u)); --cx-ink: #0b0d11; --cx-ink-2: #10131a; }
.gw-cx-head { display: flex; align-items: center; gap: calc(18 * var(--gw-u)); flex: none;
  padding: calc(10 * var(--gw-u)) var(--cx-pad); background: linear-gradient(180deg, #14171e, #0c0e13);
  border-bottom: 1px solid var(--gw-bronze-dim); box-shadow: 0 1px 0 #000; }
.gw-cx-title { margin: 0; font: 800 max(18px, calc(30 * var(--gw-u))) var(--gw-display); letter-spacing: .2em;
  text-transform: uppercase; color: #ffe8b8; line-height: 1; }
.gw-cx-tabs { display: flex; align-items: stretch; gap: calc(6 * var(--gw-u)); flex: 1 1 auto; min-width: 0; justify-content: center;
  overflow-x: auto; scrollbar-width: none; }
.gw-cx-tab { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
  min-height: 44px; min-width: max(84px, calc(132 * var(--gw-u))); padding: 2px calc(14 * var(--gw-u)); cursor: pointer;
  border: 1px solid transparent; border-radius: 6px; color: var(--gw-muted); white-space: nowrap; user-select: none; }
.gw-cx-tab-name { font: 700 var(--gw-t-m) var(--gw-display); letter-spacing: .1em; text-transform: uppercase; }
.gw-cx-tab small { font-size: var(--gw-t-xs); color: var(--gw-faint); }
.gw-cx-tab:hover { color: var(--gw-bone); }
.gw-cx-tab[aria-selected="true"] { color: var(--gw-bone); border-color: var(--gw-bronze);
  background: linear-gradient(#232831, #151920); box-shadow: 0 0 0 1px #000, inset 0 1px 0 #ffffff12; }
.gw-cx-tab[aria-selected="true"] small { color: var(--gw-parch); }
.gw-cx-tab > .gw-cx-new { position: absolute; top: 3px; right: 4px; font-size: 0; width: 7px; height: 7px; padding: 0; border-radius: 50%;
  background: var(--gw-bone); border: 0; }
.gw-cx-bumper { align-self: center; padding: 1px 7px; border-radius: 5px; border: 1px solid #8a8272; border-bottom-width: 2px;
  background: #14171d; color: var(--gw-bone); font: 700 var(--gw-t-s) var(--gw-body); }
.gw-cx-back { flex: none; }
.gw-cx-back .gw-key { position: static; }
@media (hover: none) and (pointer: coarse) { .gw-cx-back .gw-key { display: none; } }

.gw-cx[data-section="records"] .gw-cx-index { display: none; }
.gw-cx[data-section="records"] .gw-cx-book { grid-template-columns: minmax(0, 1fr); }
.gw-cx[data-section="records"] .gw-cx-page > * { width: min(100%, calc(820 * var(--gw-u))); margin-inline: auto; }
.gw-cx-book { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(150px, 24fr) 76fr;
  grid-template-rows: minmax(0, 1fr); }
.gw-cx[data-section="dead"] .gw-cx-book { grid-template-columns: minmax(150px, 22fr) 34fr 44fr; }
.gw-cx-index { min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; overscroll-behavior: contain;
  padding: calc(12 * var(--gw-u)) calc(10 * var(--gw-u)); background: linear-gradient(90deg, var(--cx-ink), var(--cx-ink-2));
  border-right: 1px solid var(--gw-bronze-dim); scrollbar-width: thin; scrollbar-color: var(--gw-bronze-dim) transparent; }
.gw-cx-group { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex: none;
  margin-top: calc(10 * var(--gw-u)); padding: 0 6px 3px; border-bottom: 1px solid var(--gw-line);
  font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .18em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-group:first-child { margin-top: 0; }
.gw-cx-group small { font: 400 var(--gw-t-xs) var(--gw-body); letter-spacing: 0; text-transform: none; color: var(--gw-faint); }
.gw-cx-item { flex: none; display: flex; align-items: center; gap: 9px; min-height: 44px; width: 100%; padding: 4px 9px; cursor: pointer;
  text-align: left; background: transparent; color: var(--gw-parch); border: 1px solid transparent; border-radius: 6px;
  font: 600 var(--gw-t-m) var(--gw-body); }
.gw-cx-item:hover { background: #ffffff08; }
.gw-cx-item[aria-current="true"] { color: var(--gw-bone); border-color: var(--gw-bronze); background: linear-gradient(#232831, #151920);
  box-shadow: 0 0 0 1px #000, inset 0 1px 0 #ffffff12; }
.gw-cx-item:focus-visible { outline: 2px solid var(--gw-ring); outline-offset: 1px; }
.gw-cx-item[data-known="false"] { color: var(--gw-faint); font-style: italic; font-weight: 400; }
.gw-cx-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gw-cx-icon { flex: none; display: block; width: max(20px, calc(26 * var(--gw-u))); height: max(20px, calc(26 * var(--gw-u))); color: var(--gw-bone); }
.gw-cx-icon > svg { display: block; width: 100%; height: 100%; }
.gw-cx-item[data-known="false"] .gw-cx-icon { opacity: .35; }
.gw-cx-num { flex: none; width: max(22px, calc(28 * var(--gw-u))); text-align: center; font: 700 var(--gw-t-s) var(--gw-display);
  font-style: normal; color: var(--gw-muted); }
.gw-cx-new { flex: none; font: 700 var(--gw-t-xs) var(--gw-display); font-style: normal; letter-spacing: .1em; text-transform: uppercase;
  color: var(--gw-bone); border: 1px solid var(--gw-bone); border-radius: 999px; padding: 0 6px; }

/* The window: a hole to the canvas with a bronze frame. The scene stands the model behind it. */
.gw-cx-stage { display: none; position: relative; min-width: 0; min-height: 0; touch-action: none; cursor: grab;
  box-shadow: inset 0 0 0 1px #000, inset 0 0 0 2px var(--gw-bronze-dim), inset 0 0 calc(70 * var(--gw-u)) calc(8 * var(--gw-u)) #000000d0; }
.gw-cx-stage:active { cursor: grabbing; }
.gw-cx[data-section="dead"] .gw-cx-stage { display: block; }
.gw-cx-corner { position: absolute; inset: calc(9 * var(--gw-u)); border: 1px solid #6b5a3c66; pointer-events: none; }
.gw-cx-plate { position: absolute; left: 50%; bottom: calc(18 * var(--gw-u)); transform: translateX(-50%); pointer-events: none;
  display: flex; flex-direction: column; align-items: center; gap: 1px; padding: calc(5 * var(--gw-u)) calc(20 * var(--gw-u)) calc(6 * var(--gw-u));
  background: linear-gradient(#1a1e26f2, #0d0f14f2); border: 1px solid var(--gw-bronze); border-radius: 3px;
  box-shadow: 0 0 0 1px #000, 0 3px 8px #000c; white-space: nowrap; max-width: 92%; }
.gw-cx-plate small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .2em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-plate b { font: 700 var(--gw-t-l) var(--gw-display); letter-spacing: .08em; color: var(--gw-bone); }
.gw-cx-stage[data-known="false"] .gw-cx-plate b { color: var(--gw-muted); font-style: italic; font-weight: 400; }
.gw-cx-turn { position: absolute; top: calc(16 * var(--gw-u)); left: 0; right: 0; text-align: center; pointer-events: none;
  font-size: var(--gw-t-xs); color: var(--gw-muted); text-shadow: 0 1px 3px #000; }

.gw-cx-page { min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column;
  gap: calc(10 * var(--gw-u)); padding: calc(22 * var(--gw-u)) calc(30 * var(--gw-u)) calc(26 * var(--gw-u));
  background: linear-gradient(90deg, var(--cx-ink-2), var(--cx-ink)); scrollbar-width: thin; scrollbar-color: var(--gw-bronze-dim) transparent; }
.gw-cx[data-section="dead"] .gw-cx-page { border-left: 1px solid var(--gw-bronze-dim); }
.gw-cx-page > * { flex: none; max-width: calc(760 * var(--gw-u)); width: 100%; margin: 0; box-sizing: border-box; }
.gw-cx[data-section="dead"] .gw-cx-page > * { max-width: none; }
.gw-cx-kicker { font: 700 var(--gw-t-xs)/1.3 var(--gw-display); letter-spacing: .2em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-entry-name { font: 800 max(22px, calc(38 * var(--gw-u)))/1.05 var(--gw-display); letter-spacing: .06em; color: #ffe8b8;
  padding-bottom: calc(8 * var(--gw-u)); border-bottom: 1px solid var(--gw-bronze-dim); }
.gw-cx-page[data-known="false"] .gw-cx-entry-name { color: var(--gw-muted); font-weight: 400; font-style: italic; }
.gw-cx-lore { font: italic 400 var(--gw-t-l)/1.35 var(--gw-body); color: var(--gw-parch); }
.gw-cx-text { font: 400 var(--gw-t-m)/1.4 var(--gw-body); color: var(--gw-bone); }
.gw-cx-h.gw-section { text-align: left; margin-top: calc(6 * var(--gw-u)); }
.gw-cx-measures { display: grid; gap: 4px; padding: calc(8 * var(--gw-u)) 0; }
.gw-cx-measure { display: grid; grid-template-columns: minmax(74px, calc(110 * var(--gw-u))) auto 1fr; align-items: center; gap: 10px; }
.gw-cx-measure small, .gw-cx-states small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .14em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-measure b { font: 600 var(--gw-t-m) var(--gw-body); color: var(--gw-bone); }
.gw-cx-pips { display: inline-flex; gap: 4px; }
.gw-cx-pips i { width: max(9px, calc(13 * var(--gw-u))); height: max(9px, calc(13 * var(--gw-u))); transform: rotate(45deg) scale(.8);
  border: 1px solid var(--gw-bronze); background: transparent; }
.gw-cx-pips i[data-on] { background: var(--gw-bone); border-color: var(--gw-bone); }

.gw-cx-record { margin-top: auto !important; padding-top: calc(12 * var(--gw-u)); }
.gw-cx-record-title { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .18em; text-transform: uppercase; color: var(--gw-muted);
  display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.gw-cx-record-title::after { content: ""; flex: 1; height: 1px; background: var(--gw-line); }
.gw-cx-record-grid, .gw-cx-records { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(96px, calc(150 * var(--gw-u))), 1fr)); gap: 8px; }
.gw-cx-rec { display: flex; flex-direction: column; gap: 1px; padding: calc(8 * var(--gw-u)) calc(12 * var(--gw-u)); background: #07080b;
  border: 1px solid var(--gw-line); border-radius: 6px; min-width: 0; }
.gw-cx-rec b { font: 700 var(--gw-t-l)/1.15 var(--gw-display); color: var(--gw-bone); font-variant-numeric: tabular-nums; }
.gw-cx-rec small { font-size: var(--gw-t-s); color: var(--gw-muted); }
.gw-cx-records .gw-cx-rec b { font-size: max(20px, calc(32 * var(--gw-u))); }

.gw-cx-marks { display: flex; flex-wrap: wrap; gap: 6px calc(26 * var(--gw-u)); }
.gw-cx-states { display: flex; align-items: center; gap: 8px; }
.gw-cx-chips { display: inline-flex; flex-wrap: wrap; gap: 5px; }
.gw-cx-none { font-size: var(--gw-t-s); color: var(--gw-faint); font-style: italic; }
.gw-cx-use { font: 400 var(--gw-t-m)/1.5 var(--gw-body); color: var(--gw-bone); }
.gw-cx-ranks { list-style: none; padding: 0; display: grid; gap: 3px; }
.gw-cx-ranks li { display: grid; grid-template-columns: minmax(52px, calc(72 * var(--gw-u))) 1fr; gap: 10px; align-items: baseline;
  font: 400 var(--gw-t-m)/1.35 var(--gw-body); color: var(--gw-bone); }
.gw-cx-ranks small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .12em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-oaths { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(180px, calc(260 * var(--gw-u))), 1fr)); gap: 8px; }
.gw-cx-oath { display: flex; flex-direction: column; gap: 3px; padding: calc(10 * var(--gw-u)) calc(14 * var(--gw-u));
  background: #07080b; border: 1px solid var(--gw-bronze-dim); border-radius: 6px; }
.gw-cx-oath small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .16em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-oath b { font: 700 var(--gw-t-l) var(--gw-display); letter-spacing: .04em; color: #ffe8b8; }
.gw-cx-oath span { font: 400 var(--gw-t-m)/1.35 var(--gw-body); color: var(--gw-bone); }
.gw-cx-oath em { font-size: var(--gw-t-s); color: var(--gw-muted); }
.gw-cx-oath[data-known="false"] { border-style: dashed; }
.gw-cx-oath[data-known="false"] b { color: var(--gw-muted); font-weight: 400; font-style: italic; }
.gw-cx-oath[data-known="false"] span { color: var(--gw-muted); }

.gw-cx-chain { display: flex; align-items: center; flex-wrap: wrap; gap: calc(14 * var(--gw-u)); padding: calc(12 * var(--gw-u)) 0; }
.gw-cx-chain-side { display: flex; flex-direction: column; gap: 5px; }
.gw-cx-chain-side small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .16em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-chain-mid { display: flex; align-items: center; gap: 8px; }
.gw-cx-arrow { display: block; width: calc(26 * var(--gw-u)); min-width: 14px; height: 1px; background: var(--gw-bronze); position: relative; }
.gw-cx-arrow::after { content: ""; position: absolute; right: 0; top: -3px; width: 6px; height: 6px; border-top: 1px solid var(--gw-bronze);
  border-right: 1px solid var(--gw-bronze); transform: rotate(45deg); }
.gw-cx-skill { display: inline-flex; align-items: center; gap: 7px; padding: 3px 11px 3px 6px; background: #07080b;
  border: 1px solid var(--gw-bronze-dim); border-radius: 6px; font: 600 var(--gw-t-m) var(--gw-body); color: var(--gw-bone); white-space: nowrap; }
.gw-cx-touches { display: flex; flex-wrap: wrap; gap: 6px; }

.gw-cx-blows, .gw-cx-marks, .gw-cx-facts { display: grid; gap: 5px; }
.gw-cx-blow { display: grid; gap: 2px; padding: calc(6 * var(--gw-u)) calc(12 * var(--gw-u)); background: #07080b;
  border: 1px solid var(--gw-bronze-dim); border-radius: 6px; font: 400 var(--gw-t-m)/1.35 var(--gw-body); color: var(--gw-bone); }
.gw-cx-blow-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.gw-cx-blow-head b { font: 700 var(--gw-t-m) var(--gw-display); letter-spacing: .04em; color: var(--gw-bone); }
.gw-cx-blow-head small, .gw-cx-fact small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .14em; text-transform: uppercase; color: var(--gw-muted); }
.gw-cx-mark { display: grid; grid-template-columns: minmax(96px, auto) 1fr; gap: 10px; align-items: center;
  font: 400 var(--gw-t-m)/1.35 var(--gw-body); color: var(--gw-bone); }
.gw-cx-fact { display: grid; grid-template-columns: minmax(84px, calc(150 * var(--gw-u))) 1fr; gap: 10px; align-items: baseline;
  font: 400 var(--gw-t-m)/1.35 var(--gw-body); color: var(--gw-bone); }
.gw-cx-state-title { padding-bottom: 4px; }

.gw-cx-written { display: grid; gap: 6px; }
.gw-cx-bar { display: grid; grid-template-columns: minmax(96px, calc(150 * var(--gw-u))) 1fr minmax(52px, auto); align-items: center; gap: 12px;
  font: 600 var(--gw-t-m) var(--gw-body); color: var(--gw-bone); }
.gw-cx-bar i { display: block; height: 6px; border-radius: 3px; background: #07080b; border: 1px solid var(--gw-line); position: relative; overflow: hidden; }
.gw-cx-bar i::after { content: ""; position: absolute; inset: 0; transform-origin: left; transform: scaleX(var(--f, 0)); background: var(--gw-bone); }
.gw-cx-bar small { text-align: right; font-size: var(--gw-t-s); color: var(--gw-muted); font-variant-numeric: tabular-nums; }

.gw-cx-foot { flex: none; margin: 0; padding: calc(5 * var(--gw-u)) var(--cx-pad) calc(6 * var(--gw-u)); text-align: center;
  background: #0a0c10; border-top: 1px solid var(--gw-bronze-dim); }

/* Short and wide (a phone on its side): tighter, the hint line goes. */
@media (max-height: 520px) {
  .gw-cx-head { padding: 4px 10px; gap: 10px; }
  .gw-cx-title { font-size: 16px; }
  .gw-cx-tab { min-width: 70px; padding: 0 9px; min-height: 40px; }
  .gw-cx-tab-name { font-size: 12px; }
  .gw-cx-foot { display: none; }
  .gw-cx-index { padding: 6px; }
  .gw-cx-item { font-size: 13px; padding: 2px 7px; gap: 7px; }
  .gw-cx-page { padding: 10px 14px 12px; gap: 6px; }
  .gw-cx-entry-name { font-size: 20px; padding-bottom: 4px; }
  .gw-cx-lore { font-size: 13.5px; }
  .gw-cx-text, .gw-cx-use, .gw-cx-ranks li, .gw-cx-oath span, .gw-cx-blow, .gw-cx-mark, .gw-cx-fact { font-size: 12.5px; }
  .gw-cx-rec { padding: 4px 8px; }
  .gw-cx-rec b { font-size: 16px; }
  .gw-cx-records .gw-cx-rec b { font-size: 18px; }
  .gw-cx-plate { bottom: 8px; padding: 2px 12px 3px; }
  .gw-cx-plate b { font-size: 14px; }
  .gw-cx[data-section="dead"] .gw-cx-book { grid-template-columns: minmax(140px, 21fr) 30fr 49fr; }
}
/* Tall and narrow (a phone upright): the index is a strip along the top, the window sits over the page. */
@media (max-width: 700px) {
  .gw-cx-head { flex-wrap: wrap; padding: 6px 10px; gap: 6px 10px; }
  .gw-cx-title { font-size: 18px; flex: 1; }
  .gw-cx-tabs { order: 3; flex: 1 0 100%; justify-content: flex-start; gap: 3px; overflow-x: auto; }
  .gw-cx-tab { flex: 1 1 auto; min-width: 0; padding: 0 4px; }
  .gw-cx-tab-name { font-size: 11px; letter-spacing: .04em; white-space: nowrap; }
  .gw-cx-book, .gw-cx[data-section="dead"] .gw-cx-book { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .gw-cx[data-section="dead"] .gw-cx-book { grid-template-rows: auto var(--gw-cx-stage-h, minmax(0, 40fr)) minmax(0, 60fr); }
  .gw-cx-index { flex-direction: row; overflow-x: auto; overflow-y: hidden; border-right: 0; border-bottom: 1px solid var(--gw-bronze-dim);
    padding: 6px 8px; gap: 5px; align-items: center; }
  .gw-cx-item { width: auto; max-width: 62vw; }
  .gw-cx-group { margin: 0 2px 0 8px; border: 0; padding: 0; }
  .gw-cx-group small { display: none; }
  .gw-cx[data-section="dead"] .gw-cx-page { border-left: 0; border-top: 1px solid var(--gw-bronze-dim); }
  .gw-cx-page { padding: 12px 14px 16px; }
  .gw-cx-foot { display: none; }
}
`;

export function ensureCodexStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.append(style);
}

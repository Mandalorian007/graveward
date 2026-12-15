/**
 * The HUD and panel stylesheet: iron, bone and parchment, restrained. Injected once per document.
 *
 * Colour rules (D-004): the four state hues appear only in state marks (`glyphs.ts`). Pale gold
 * (`UI_GOLD`) only says "yours / this matches": your level and XP, the ranks you hold, the chain
 * line and the state chip it lights. Focus and hover are a bone ring, never gold, so the card
 * under the cursor is not mistaken for the card that matches. Frames are dark bronze-iron.
 * Life is an orange-leaning blood red (hue 5, dark), kept clear of Named's pink crimson (hue 340)
 * and Candlelight's amber (hue 31); Guard is cold silver; damage numbers are parchment and white.
 *
 * Sizes use `--gw-u`: one px at 1280×720, scaled with the viewport, clamped so a phone in
 * landscape stays readable. Text has a CSS-px floor on top of that.
 */
import { UI_GOLD } from '../rules/types';
import { BANDS_CSS } from './bands';

const CSS = `
.gw-root {
  --gw-u: clamp(0.62px, min(calc(100vw / 1280), calc(100vh / 720)), 1.7px);
  --gw-display: var(--gw-font-display, 'Cinzel', 'Trajan Pro', Georgia, serif);
  --gw-body: var(--gw-font-body, 'Alegreya Sans', 'Gill Sans', system-ui, sans-serif);
  --gw-gold: ${UI_GOLD};
  --gw-bronze: #6b5a3c;
  --gw-bronze-dim: #3d3427;
  --gw-iron: #12151b;
  --gw-iron-2: #1a1e26;
  --gw-iron-3: #242a34;
  --gw-line: #2e333d;
  --gw-bone: #eadfc8;
  --gw-parch: #cfc4ab;
  --gw-muted: #a49d8f;
  --gw-faint: #6f6a61;
  --gw-blood: #b5261a;
  --gw-blood-hi: #e5503c;
  --gw-blood-lo: #5e120b;
  --gw-ring: color-mix(in srgb, #eadfc8 62%, transparent);
  --gw-steel: #b9bec7;
  --gw-t-xs: max(10px, calc(11 * var(--gw-u)));
  --gw-t-s: max(11px, calc(13 * var(--gw-u)));
  --gw-t-m: max(12px, calc(16 * var(--gw-u)));
  --gw-t-l: max(15px, calc(21 * var(--gw-u)));
  --gw-t-xl: max(20px, calc(34 * var(--gw-u)));
  font-family: var(--gw-body);
  color: var(--gw-bone);
}
.gw-root *, .gw-root *::before, .gw-root *::after { box-sizing: border-box; }
.gw-root svg { display: block; width: 100%; height: 100%; overflow: visible; }
.gw-glyph { display: block; width: 100%; height: 100%; }

/* ---------------------------------------------------------------- HUD */
/* A size container: the marks that follow the dead (threat-mark.ts, warn-arrow.ts) move by a
   composited transform in its cqw/cqh, not by left/top, so following the Bell-Eater costs no layout. */
.gw-hud { position: absolute; inset: 0; pointer-events: none; text-shadow: 0 2px 6px #000, 0 0 2px #000; container-type: size; }
.gw-hud[hidden] { display: none; }
.gw-hud { transition: opacity .2s ease; }
/* The off-screen pointer: bone on iron, quiet. Never a state hue, never gold. */
.gw-pointer { position: absolute; left: 50%; top: 50%; width: 0; height: 0; opacity: .78; transition: left .09s linear, top .09s linear, opacity .2s ease; }
.gw-pointer[hidden] { display: none; }
.gw-pointer-arrow { position: absolute; left: 0; top: 0; width: max(22px, calc(30 * var(--gw-u))); height: max(22px, calc(30 * var(--gw-u)));
  margin: calc(max(22px, calc(30 * var(--gw-u))) / -2) 0 0 calc(max(22px, calc(30 * var(--gw-u))) / -2); border-radius: 50%;
  background: #0b0d12d9; border: 1px solid #6f6a5e; box-shadow: 0 2px 8px #000a; transition: transform .09s linear; }
.gw-pointer-arrow::after { content: ""; position: absolute; left: 50%; top: 50%; width: 46%; height: 46%;
  transform: translate(-36%, -50%); background: var(--gw-bone); clip-path: polygon(0 0, 100% 50%, 0 100%, 22% 50%); }
.gw-pointer-text { position: absolute; top: 0; transform: translateY(-50%); display: flex; flex-direction: column; gap: 1px; white-space: nowrap; line-height: 1.05; }
.gw-pointer[data-side="left"] .gw-pointer-text { left: calc(max(22px, calc(30 * var(--gw-u))) / 2 + 7px); text-align: left; }
.gw-pointer[data-side="right"] .gw-pointer-text { right: calc(max(22px, calc(30 * var(--gw-u))) / 2 + 7px); text-align: right; }
.gw-pointer-name { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .12em; text-transform: uppercase; color: var(--gw-parch); }
.gw-pointer-dist { font: 700 var(--gw-t-s) var(--gw-body); color: var(--gw-bone); font-variant-numeric: tabular-nums lining-nums; }
:root[data-gw-modal] .gw-pointer { display: none; }
.gw-line[data-show] ~ .gw-pointer[data-zone="banner"] { opacity: 0; }
.gw-hud:has(> .gw-teach[data-show]) .gw-pointer[data-zone="low"] { opacity: 0; }
.gw-pointer-why { font: 600 var(--gw-t-xs) var(--gw-body); color: var(--gw-bone); letter-spacing: .01em; }
.gw-pointer-why[hidden] { display: none; }
.gw-warnarrow { position: absolute; left: 0; top: 0; width: 0; height: 0; transform: translate(50cqw, 50cqh); will-change: transform; transition: transform .06s linear; }
/* The boss warning arrow (warn-arrow.ts): the warnings' own look, ash-white on soot with a hot rim. */
.gw-warnarrow[hidden] { display: none; }
.gw-warnarrow-arrow { position: absolute; left: 0; top: 0; width: max(34px, calc(44 * var(--gw-u))); height: max(34px, calc(44 * var(--gw-u)));
  margin: calc(max(34px, calc(44 * var(--gw-u))) / -2) 0 0 calc(max(34px, calc(44 * var(--gw-u))) / -2); border-radius: 50%;
  background: #0a0807e6; border: 3px solid #f2e9da; box-shadow: 0 0 10px #f2e9da66, 0 2px 8px #000c; animation: gw-warn-beat .5s ease-in-out infinite alternate; }
.gw-warnarrow-arrow::after { content: ""; position: absolute; left: 50%; top: 50%; width: 54%; height: 54%;
  transform: translate(-36%, -50%); background: #f2e9da; clip-path: polygon(0 0, 100% 50%, 0 100%, 30% 50%); }
.gw-warnarrow-name { position: absolute; top: 0; transform: translateY(-50%); white-space: nowrap; font: 700 var(--gw-t-s) var(--gw-display);
  letter-spacing: .14em; text-transform: uppercase; color: #f2e9da; text-shadow: 0 0 3px #000, 0 2px 6px #000; }
.gw-warnarrow[data-side="left"] .gw-warnarrow-name { left: calc(max(34px, calc(44 * var(--gw-u))) / 2 + 8px); }
.gw-warnarrow[data-side="right"] .gw-warnarrow-name { right: calc(max(34px, calc(44 * var(--gw-u))) / 2 + 8px); }
@keyframes gw-warn-beat { from { scale: 1; } to { scale: 1.12; } }
@media (prefers-reduced-motion: reduce) { .gw-warnarrow-arrow { animation: none; } }
:root[data-gw-modal] .gw-warnarrow { display: none; }
/* Where the great ones are (threat-mark.ts): the warnings' look, a step quieter. Over its head a
   name on soot with a hot rim and a notch down at it; off screen an arrow at the edge, the name
   and how far. Never a state hue, never gold, never the bone of the pointer to places. */
.gw-threat { position: absolute; left: 0; top: 0; width: 0; height: 0; transform: translate(50cqw, 50cqh); will-change: transform; transition: transform .06s linear; }
.gw-threat[hidden] { display: none; }
.gw-threat-arrow { display: none; }
.gw-threat-name { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .12em; text-transform: uppercase; color: #f2e9da;
  white-space: nowrap; text-shadow: 0 0 3px #000; }
.gw-threat-dist { font: 700 var(--gw-t-s) var(--gw-body); color: #f2e9da; font-variant-numeric: tabular-nums lining-nums; text-shadow: 0 0 3px #000, 0 2px 6px #000; }
.gw-threat[data-at="over"] .gw-threat-text { position: absolute; left: 0; bottom: 0; transform: translate(-50%, -7px); padding: 1px 7px 2px;
  background: #0a0807d9; border: 1.5px solid #f2e9da; border-radius: 3px; box-shadow: 0 0 6px #f2e9da44, 0 2px 6px #000a; }
.gw-threat[data-at="over"] .gw-threat-text::after { content: ""; position: absolute; left: 50%; top: 100%; width: 10px; height: 6px;
  transform: translate(-50%, 1px); background: #f2e9da; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.gw-threat[data-at="over"] .gw-threat-dist { display: none; }
.gw-threat[data-at="over"][data-kind="boss"] .gw-threat-name { font-size: var(--gw-t-s); }
/* Under its feet (the hero is above it, so its run would come up through a name over its head). */
.gw-threat[data-at="under"] .gw-threat-text { position: absolute; left: 0; top: 0; transform: translate(-50%, 7px); padding: 1px 7px 2px;
  background: #0a0807d9; border: 1.5px solid #f2e9da; border-radius: 3px; box-shadow: 0 0 6px #f2e9da44, 0 2px 6px #000a; }
.gw-threat[data-at="under"] .gw-threat-text::after { content: ""; position: absolute; left: 50%; bottom: 100%; width: 10px; height: 6px;
  transform: translate(-50%, -1px); background: #f2e9da; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.gw-threat[data-at="under"] .gw-threat-dist { display: none; }
.gw-threat[data-at="under"][data-kind="boss"] .gw-threat-name { font-size: var(--gw-t-s); }
/* Stepped off its own place to clear another label: no tail pointing at the wrong body. */
.gw-threat[data-moved] .gw-threat-text::after { display: none; }
.gw-threat[data-at="edge"] .gw-threat-arrow { display: block; position: absolute; left: 0; top: 0; width: max(24px, calc(32 * var(--gw-u)));
  height: max(24px, calc(32 * var(--gw-u))); margin: calc(max(24px, calc(32 * var(--gw-u))) / -2) 0 0 calc(max(24px, calc(32 * var(--gw-u))) / -2);
  border-radius: 50%; background: #0a0807e0; border: 2px solid #f2e9da; box-shadow: 0 0 6px #f2e9da44, 0 2px 8px #000c; }
.gw-threat[data-at="edge"] .gw-threat-arrow::after { content: ""; position: absolute; left: 50%; top: 50%; width: 50%; height: 50%;
  transform: translate(-36%, -50%); background: #f2e9da; clip-path: polygon(0 0, 100% 50%, 0 100%, 30% 50%); }
.gw-threat[data-at="edge"] .gw-threat-text { position: absolute; top: 0; transform: translateY(-50%); display: flex; flex-direction: column;
  gap: 1px; line-height: 1.05; }
.gw-threat[data-at="edge"][data-side="left"] .gw-threat-text { left: calc(max(24px, calc(32 * var(--gw-u))) / 2 + 7px); text-align: left; }
.gw-threat[data-at="edge"][data-side="right"] .gw-threat-text { right: calc(max(24px, calc(32 * var(--gw-u))) / 2 + 7px); text-align: right; }
:root[data-gw-modal] .gw-threats { display: none; }
/* The bands the HUD owns are dimmed a little, so its lettering holds over fire pools and pale stone. */
.gw-hud::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: var(--gw-band-top, 20%);
  background: linear-gradient(180deg, #040508c7 0, #0405088a 50%, #04050800 100%); }
.gw-hud::after { content: ""; position: absolute; left: calc(50% - var(--gw-band-centre, 30%)); right: calc(50% - var(--gw-band-centre, 30%));
  bottom: 0; height: calc(100% - var(--gw-band-bottom, 79%));
  background: radial-gradient(ellipse 50% 100% at 50% 100%, #040508b3 0, #04050866 55%, #04050800 100%); }
.gw-hud[data-plate]::before { height: calc(var(--gw-band-top, 20%) * 1.15);
  background: linear-gradient(180deg, #040508d9 0, #040508a6 60%, #04050800 100%); }
:root[data-gw-modal] .gw-hud { opacity: .28; }
/* Under a panel the HUD keeps only its frame: no words or numbers show through the panel's own. */
:root[data-gw-modal] :is(.gw-line, .gw-chaintag, .gw-gain, .gw-teach, .gw-hurtnum),
:root[data-gw-modal] .tc-floats { visibility: hidden; }
/* One panel at a time: a panel under another (the engine makes its host inert) is hidden, so the
   top one reads alone over its scrim. It shows again when the one over it closes. */
.tc-panel-host[inert] > .tc-panel.gw-stack-panel { visibility: hidden; }
.gw-top { position: absolute; left: 0; right: 0; top: 0; display: grid; grid-template-columns: 1fr auto 1fr;
  align-items: start; gap: calc(8 * var(--gw-u)); padding: calc(12 * var(--gw-u)) calc(16 * var(--gw-u)); }
.gw-clock { text-align: center; font-family: var(--gw-display); line-height: 1.05; }
.gw-clock small { display: block; white-space: nowrap; font-size: var(--gw-t-xs); letter-spacing: .2em;
  color: var(--gw-parch); font-weight: 600; text-transform: uppercase; }
.gw-clock b { display: block; font-size: max(18px, calc(30 * var(--gw-u))); font-weight: 800;
  font-variant-numeric: tabular-nums lining-nums; letter-spacing: .04em; }
.gw-clock[data-late] b { color: #f0e6d0; }
.gw-kills { justify-self: end; text-align: right; font-family: var(--gw-display); line-height: 1.05; }
.gw-kills b { display: block; font-size: max(16px, calc(26 * var(--gw-u))); font-weight: 800; font-variant-numeric: tabular-nums lining-nums; }
.gw-kills small { display: block; font-size: var(--gw-t-xs); letter-spacing: .16em; color: var(--gw-parch);
  font-weight: 600; text-transform: uppercase; }
.gw-pause { pointer-events: auto; margin-top: calc(8 * var(--gw-u)); min-width: 44px; min-height: 44px;
  background: #15171ccc; color: var(--gw-bone); border: 1px solid var(--gw-bronze); border-radius: 6px;
  font: 600 var(--gw-t-s) var(--gw-display); letter-spacing: .08em; padding: 0 12px; cursor: pointer; }
.gw-pause:focus-visible { outline: 2px solid var(--gw-ring); outline-offset: 2px; }
.gw-pause[hidden] { display: none; }
/* The pause button is for fingers: with a keyboard or a pad, Esc, P or Start pause. */
@media not all and (any-pointer: coarse) { .gw-pause { display: none; } }

.gw-carried { display: flex; flex-direction: column; gap: calc(7 * var(--gw-u)); align-items: flex-start; }
.gw-row { display: flex; gap: calc(6 * var(--gw-u)); align-items: flex-start; }
.gw-row[hidden] { display: none; }
/* What you carry: only what you hold, each thing with its name under it. */
.gw-chip { display: flex; flex-direction: column; align-items: center; gap: calc(3 * var(--gw-u));
  width: max(40px, calc(62 * var(--gw-u))); color: var(--gw-bone); }
.gw-chip[data-empty] { display: none; }
.gw-chip-box { position: relative; display: block; width: max(26px, calc(38 * var(--gw-u))); height: max(26px, calc(38 * var(--gw-u)));
  border-radius: 6px; background: #0d0f13e6; border: 1px solid var(--gw-bronze); padding: calc(6 * var(--gw-u));
  box-shadow: 0 0 0 1px #000, inset 0 0 6px #000; }
.gw-row[data-row="gear"] .gw-chip-box { border-radius: 50%; }
.gw-chip-name { display: block; font: 600 var(--gw-t-xs)/1.1 var(--gw-body); letter-spacing: .01em; color: var(--gw-parch);
  text-align: center; text-wrap: balance; }
.gw-chip .gw-pips { position: absolute; left: 0; right: 0; bottom: -3px; justify-content: center; gap: 2px; }
.gw-chip .gw-pip { width: max(4px, calc(5 * var(--gw-u))); height: max(4px, calc(5 * var(--gw-u))); }
/* What you just gained, said once in words. */
/* It has its own band at the right edge, under the kills: never over what you carry. */
.gw-gain { position: absolute; right: 0; top: var(--gw-band-toast-top, 10%); display: flex; flex-direction: column; gap: 1px;
  align-items: flex-end; text-align: right; box-sizing: border-box;
  max-width: min(var(--gw-band-toast-width, 27%), max(220px, calc(320 * var(--gw-u))));
  max-height: calc(var(--gw-band-toast-bottom, 30%) - var(--gw-band-toast-top, 10%)); overflow: hidden;
  padding: calc(8 * var(--gw-u)) calc(16 * var(--gw-u)) calc(9 * var(--gw-u)) calc(22 * var(--gw-u)); border-right: 2px solid var(--gw-bronze);
  background: linear-gradient(270deg, #07080bf2, #07080bcc 72%, transparent); opacity: 0; transform: translateX(10px);
  text-shadow: 0 1px 3px #000; transition: opacity .3s ease, transform .3s ease; }
.gw-gain[data-show] { opacity: 1; transform: none; }
.gw-gain small { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .18em; text-transform: uppercase; color: var(--gw-muted); }
.gw-gain b { font: 700 var(--gw-t-m)/1.15 var(--gw-display); letter-spacing: .04em; color: var(--gw-bone); }
.gw-gain span { font-size: var(--gw-t-s); line-height: 1.25; color: var(--gw-parch); }
.gw-rite { font: 600 var(--gw-t-s) var(--gw-display); letter-spacing: .06em; color: var(--gw-parch);
  display: flex; flex-direction: column; gap: 3px; }
.gw-rite > span { display: flex; align-items: center; gap: 6px; }
.gw-rite[hidden] { display: none; }
.gw-rite i { width: max(16px, calc(22 * var(--gw-u))); height: max(16px, calc(22 * var(--gw-u))); display: block; }

.gw-centre { display: flex; flex-direction: column; align-items: center; gap: calc(8 * var(--gw-u)); min-width: 0; }
.gw-plate { width: max(200px, calc(380 * var(--gw-u))); text-align: center; }
.gw-plate[hidden] { display: none; }
.gw-plate span { display: block; font: 800 var(--gw-t-s) var(--gw-display); letter-spacing: .14em;
  color: #f2dccd; text-transform: uppercase; }
.gw-plate small { display: block; font: 600 var(--gw-t-xs) var(--gw-display); letter-spacing: .22em;
  color: var(--gw-parch); text-transform: uppercase; }
.gw-plate .gw-bar { margin-top: 4px; height: max(6px, calc(8 * var(--gw-u))); }
.gw-plate .gw-notch { display: none; }
.gw-plate .gw-bar.gw-hidebar { display: none; }
.gw-plate[data-boss] .gw-bar.gw-hidebar { display: block; margin: 4px auto 0; width: 40%; height: max(3px, calc(4 * var(--gw-u)));
  border: 0; border-radius: 2px; box-shadow: 0 0 0 1px #000; background: #08090cd9; }
.gw-plate[data-boss] .gw-bar.gw-hidebar > i.gw-fill { background: #c9c3b2; transition: transform .15s linear; }
.gw-plate[data-shut] .gw-bar.gw-hidebar { box-shadow: 0 0 0 1px #000, 0 0 0 2px #c9c3b2; animation: none; }
.gw-plate[data-shut] small { color: #fff; letter-spacing: .12em; }
.gw-plate[data-shut] .gw-bar:not(.gw-hidebar) > i.gw-fill { filter: saturate(.45) brightness(.8); }
/* An elite: a small plate. The Bell-Eater: a wide one in a heavy frame, notched where it enrages. */
.gw-plate:not([data-boss]) { width: max(150px, calc(250 * var(--gw-u))); }
.gw-plate[data-boss] { width: max(240px, calc(520 * var(--gw-u))); }
.gw-plate[data-boss] span { font-size: var(--gw-t-l); letter-spacing: .18em; }
.gw-plate[data-boss] .gw-bar { height: max(9px, calc(15 * var(--gw-u))); border: 2px solid var(--gw-bronze); border-radius: 2px;
  box-shadow: 0 0 0 1px #000, 0 0 0 2px var(--gw-bronze-dim), 0 3px 10px #000; }
.gw-plate[data-boss] .gw-notch { display: block; position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px;
  background: #f2dccd; opacity: .8; }
.gw-plate[data-rage] small { color: #f2dccd; }
.gw-plate[data-rage] .gw-notch { display: none; }
.gw-plate[data-rage] .gw-bar { border-color: #a33a2a; animation: gw-rage 1.2s ease-in-out infinite; }
@keyframes gw-rage { 50% { box-shadow: 0 0 0 1px #000, 0 0 0 2px #5e120b, 0 0 14px var(--gw-blood); } }
.gw-bar { position: relative; overflow: hidden; background: #08090cd9; border: 1px solid #5a2018; border-radius: 3px;
  box-shadow: 0 0 0 1px #000; }
.gw-bar > i { position: absolute; inset: 0; transform-origin: left center; transform: scaleX(var(--v, 1)); }
.gw-bar > i.gw-trail { background: #f3d8c8aa; transition: transform .6s linear .35s; }
.gw-bar > i.gw-fill { background: linear-gradient(var(--gw-blood-hi), #8f1d12); transition: transform .12s ease-out; }

/* The one-off line lives in the banner band, under everything the top band holds. */
.gw-line { position: absolute; left: 50%; top: var(--gw-band-top, 20%); text-align: center; opacity: 0; white-space: nowrap;
  padding: calc(6 * var(--gw-u)) calc(64 * var(--gw-u)) calc(9 * var(--gw-u));
  background: radial-gradient(ellipse 50% 50% at 50% 50%, #050608f0 35%, #050608a6 62%, transparent 100%);
  transition: opacity .35s ease, transform .35s ease; transform: translate(-50%, 6px); }
.gw-line[data-show] { opacity: 1; transform: translate(-50%, 0); }
.gw-line small { display: block; font: 600 var(--gw-t-xs) var(--gw-display); letter-spacing: .24em; text-transform: uppercase;
  color: var(--gw-parch); }
.gw-line b { display: flex; justify-content: center; align-items: center; gap: calc(9 * var(--gw-u));
  font: 700 max(17px, calc(26 * var(--gw-u)))/1.15 var(--gw-display); letter-spacing: .06em; color: var(--gw-bone); }
.gw-line-sub { display: block; font: 600 var(--gw-t-s)/1.3 var(--gw-body); color: var(--gw-parch); }
.gw-line-sub:empty { display: none; }
.gw-mark { flex: none; display: block; width: max(18px, calc(26 * var(--gw-u))); height: max(18px, calc(26 * var(--gw-u))); }
.gw-mark[hidden] { display: none; }
/* A chain firing again: its name in a plate ringed with the colour of the state it passes through, in the line's
   place or (usually) the low home over the skill bar. */
.gw-chaintag { position: absolute; left: 50%; top: calc(var(--gw-band-top, 20%) + 1.5%); display: flex; align-items: center;
  gap: calc(8 * var(--gw-u)); opacity: 0; padding: calc(4 * var(--gw-u)) calc(18 * var(--gw-u)) calc(4 * var(--gw-u)) calc(7 * var(--gw-u));
  border-radius: 999px; background: #07080beb; white-space: nowrap;
  border: 2px solid color-mix(in srgb, var(--c, #6b5a3c) 80%, #000);
  box-shadow: 0 0 0 1px #000, 0 0 calc(18 * var(--gw-u)) color-mix(in srgb, var(--c, #6b5a3c) 45%, transparent);
  font: 700 max(14px, calc(20 * var(--gw-u))) var(--gw-display); letter-spacing: .06em; color: var(--gw-bone);
  transition: opacity .2s ease, transform .28s cubic-bezier(.2,.9,.3,1.5); transform: translate(-50%, 4px) scale(.86); }
.gw-chaintag[data-show] { opacity: 1; transform: translate(-50%, 0) scale(1); }
/* The low home, just over the bottom band, when the banner band would cover the hero (hud.ts). */
.gw-line[data-low], .gw-chaintag[data-low] { top: auto; bottom: calc(100% - var(--gw-band-bottom, 79%) + 1.5%); }
.gw-chaintag .gw-mark { width: max(18px, calc(26 * var(--gw-u))); height: max(18px, calc(26 * var(--gw-u))); }
.gw-line[data-tone="gold"] b { color: var(--gw-gold); text-shadow: 0 0 18px #000, 0 0 10px color-mix(in srgb, var(--gw-gold) 40%, transparent), 0 2px 4px #000; }
.gw-line[data-tone="gold"] small { color: color-mix(in srgb, var(--gw-gold) 70%, var(--gw-parch)); }
.gw-line[data-tone="dread"] b { color: #f2dccd; }

.gw-bottom { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: center; align-items: flex-end;
  gap: calc(22 * var(--gw-u)); padding: 0 calc(12 * var(--gw-u)) calc(12 * var(--gw-u)); }
.gw-orbwrap { display: flex; flex-direction: column; align-items: center; gap: calc(4 * var(--gw-u)); flex: none; }
/* Guard is not drawn until it first does something; it keeps its place so nothing shifts. */
.gw-orbwrap[data-kind="guard"] { opacity: 0; transition: opacity .6s ease; }
.gw-orbwrap[data-kind="guard"][data-on] { opacity: 1; }
.gw-orbwrap[data-kind="guard"][data-on][data-idle] { opacity: .5; }
.gw-orbwrap small { font: 600 var(--gw-t-xs) var(--gw-display); letter-spacing: .16em; color: var(--gw-parch); text-transform: uppercase; }
.gw-orb { position: relative; width: max(56px, calc(100 * var(--gw-u))); height: max(56px, calc(100 * var(--gw-u)));
  border-radius: 50%; overflow: hidden; border: 3px solid var(--gw-bronze);
  background: radial-gradient(circle at 50% 60%, #15171d, #07080a);
  box-shadow: 0 0 0 2px #0b0c10, 0 0 0 3px var(--gw-bronze-dim), 0 6px 18px #000; }
.gw-orb > i { position: absolute; inset: 0; transform-origin: center bottom; transform: scaleY(var(--v, 1)); }
.gw-orb > .gw-orb-trail { background: #f3d8c855; transition: transform .6s linear .3s; }
.gw-orb > .gw-orb-fill { transition: transform .12s ease-out; }
.gw-orbwrap[data-kind="life"] .gw-orb-fill { background: radial-gradient(circle at 40% 30%, var(--gw-blood-hi), var(--gw-blood) 45%, var(--gw-blood-lo)); }
.gw-orbwrap[data-kind="guard"] .gw-orb-fill { background: radial-gradient(circle at 40% 30%, #aab0b9, #6d737d 45%, #353a42); }
.gw-orb > .gw-orb-gloss { transform: none; border-radius: 50%; box-shadow: inset 0 0 16px #000, inset 0 -6px 14px #0008;
  background: radial-gradient(ellipse 42% 26% at 38% 22%, #ffffff40, transparent 70%); }
.gw-orb-figure { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  line-height: 1; font-family: var(--gw-display); text-shadow: 0 0 4px #000, 0 1px 3px #000, 0 0 8px #000; }
.gw-orb-figure[hidden] { display: none; }
.gw-orb-num { font-size: max(15px, calc(27 * var(--gw-u))); font-weight: 800; color: #fff4e2; font-variant-numeric: tabular-nums lining-nums; }
.gw-orbwrap[data-kind="guard"] .gw-orb-num { font-size: max(14px, calc(24 * var(--gw-u))); }
.gw-orbwrap .gw-orb-max { font-size: max(9px, calc(11 * var(--gw-u))); letter-spacing: .06em; text-transform: none; color: #f0e6d0; margin-top: 2px; }
.gw-orbwrap[data-low] .gw-orb { animation: gw-low 1.1s ease-in-out infinite; }
@keyframes gw-low { 50% { box-shadow: 0 0 0 2px #0b0c10, 0 0 0 3px #7a2016, 0 0 22px var(--gw-blood); } }
/* Low life (hud.ts LOW_LIFE): the orb beats like a heart, a double thump, and faster when dire. */
.gw-orbwrap[data-low] .gw-orb { animation: gw-low 1.1s ease-in-out infinite, gw-beat 1.1s ease-out infinite; }
.gw-orbwrap[data-dire] .gw-orb { animation: gw-low .7s ease-in-out infinite, gw-beat .7s ease-out infinite; }
@keyframes gw-beat { 0%, 40%, 100% { scale: 1; } 10% { scale: 1.08; } 24% { scale: 1.03; } 30% { scale: 1.06; } }
/* ...and the edge of the screen throbs blood-dark with it, so the eye on the yard feels it too. */
.gw-lowedge { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .4s ease;
  box-shadow: inset 0 0 calc(90 * var(--gw-u)) calc(14 * var(--gw-u)) #5e120b; }
.gw-lowedge[data-low] { opacity: .55; animation: gw-lowedge 1.1s ease-out infinite; }
.gw-lowedge[data-dire] { animation-duration: .7s; box-shadow: inset 0 0 calc(110 * var(--gw-u)) calc(22 * var(--gw-u)) #6e150c; }
.gw-lowedge[data-calm] { animation: none; opacity: .5; }
@keyframes gw-lowedge { 0% { opacity: .35; } 10% { opacity: .85; } 22% { opacity: .5; } 30% { opacity: .75; } 100% { opacity: .35; } }
:root[data-gw-modal] .gw-lowedge { animation: none; opacity: 0; }
/* Shards mending you: a pale wash rises through the life orb and the amount floats up beside it,
   with a small shard beside the figure (the pale of the shards on the ground: no state hue, no gold). */
.gw-orbwrap[data-kind="life"] { position: relative; }
.gw-orb > .gw-orb-mend { transform: translateY(70%); opacity: 0; transform-origin: center;
  background: linear-gradient(to top, transparent 0%, #e4eeff88 35%, #f6f9ffcc 55%, transparent 100%); }
.gw-mend-tag { position: absolute; left: 78%; top: calc(-6 * var(--gw-u)); opacity: 0; pointer-events: none; white-space: nowrap;
  font: 800 max(13px, calc(19 * var(--gw-u))) var(--gw-display); color: #eef3ff; font-variant-numeric: tabular-nums lining-nums;
  text-shadow: 0 0 4px #000, 0 1px 3px #000, 0 0 8px #000; }
.gw-mend-tag::before { content: ''; display: inline-block; width: .42em; height: .42em; margin-right: .28em; vertical-align: .12em;
  background: #e4eeff; transform: rotate(45deg); box-shadow: 0 0 6px #e4eeffaa; }

.gw-mid { display: flex; flex-direction: column; align-items: center; gap: calc(9 * var(--gw-u)); min-width: 0; }
.gw-level { font: 700 var(--gw-t-s) var(--gw-display); letter-spacing: .18em; color: var(--gw-gold); text-transform: uppercase; }
.gw-mid { --slot: max(38px, calc(60 * var(--gw-u))); --slot-gap: calc(7 * var(--gw-u)); }
.gw-slots { position: relative; display: flex; gap: var(--slot-gap); }
.gw-slotrow { display: flex; align-items: flex-start; }
/* The vow: beside the six, past a rule, round where they are square. It is not one of the six. */
.gw-vow { position: relative; display: flex; margin-left: calc(10 * var(--gw-u)); padding-left: calc(10 * var(--gw-u));
  border-left: 1px solid var(--gw-bronze); }
.gw-vow[hidden] { display: none; }
.gw-vow > small { position: absolute; left: calc(10 * var(--gw-u)); right: 0; bottom: 100%; margin-bottom: calc(6 * var(--gw-u));
  text-align: center; font: 700 var(--gw-t-s) var(--gw-display); letter-spacing: .18em; text-transform: uppercase; color: var(--gw-parch); }
.gw-slot.gw-vowslot { border-radius: 50%; border-style: double; border-width: 4px; }
.gw-vowslot .gw-cd { border-radius: 50%; }
.gw-vowslot .gw-pips { bottom: -2px; }
.gw-slot { position: relative; width: var(--slot); height: var(--slot);
  background: #12141ae6; border: 2px solid var(--gw-bronze-dim); border-radius: 6px; box-shadow: 0 0 0 1px #000, inset 0 0 10px #000;
  color: var(--gw-bone); }
.gw-slot[data-filled] { border-color: var(--gw-bronze); }
.gw-slot[data-oath] { border-color: color-mix(in srgb, var(--gw-gold) 70%, var(--gw-bronze)); }
.gw-slot > .gw-glyph { position: absolute; inset: 17%; width: auto; height: auto; }
.gw-slot[data-school="iron"] { color: #cfd3da; }
.gw-slot[data-school="candle"] { color: #efe3c4; }
.gw-slot[data-school="bone"] { color: #e4d8c0; }
.gw-slot[data-filled] > .gw-glyph { filter: drop-shadow(0 1px 2px #000); }
/* Cooldown: a shade that drains from the slot; when it is gone the skill fires. */
.gw-slot .gw-cd { position: absolute; inset: 0; border-radius: 4px; pointer-events: none; background: #05060aa6;
  border-bottom: 1px solid #eadfc866; transform-origin: center top; transform: scaleY(var(--cd, 0)); }
/* It fires: a bone flash. It takes part in a chain: a gold ring, and the state's mark on the one that used it. */
.gw-slot-flash, .gw-slot-ring { position: absolute; inset: -4px; border-radius: 9px; pointer-events: none; opacity: 0; }
.gw-slot-flash { border: 2px solid #fff4e2; background: #fff4e226; box-shadow: 0 0 calc(14 * var(--gw-u)) #fff4e2b3; }
.gw-slot-ring { border: 2px solid var(--gw-gold); box-shadow: 0 0 calc(12 * var(--gw-u)) color-mix(in srgb, var(--gw-gold) 70%, transparent); }
.gw-vowslot .gw-slot-flash, .gw-vowslot .gw-slot-ring { border-radius: 50%; inset: -6px; }
.gw-slot-mark { position: absolute; right: calc(-9 * var(--gw-u)); top: calc(-11 * var(--gw-u)); width: max(16px, calc(24 * var(--gw-u)));
  height: max(16px, calc(24 * var(--gw-u))); border-radius: 50%; background: #07080b; box-shadow: 0 0 0 1px #000; opacity: 0;
  pointer-events: none; }
.gw-slot-name { position: absolute; left: 50%; bottom: calc(100% + 30 * var(--gw-u)); transform: translate(-50%, 0); opacity: 0;
  white-space: nowrap; pointer-events: none; padding: calc(3 * var(--gw-u)) calc(10 * var(--gw-u)); border-radius: 4px;
  background: #07080bf0; border: 1px solid var(--gw-bronze); box-shadow: 0 0 0 1px #000;
  font: 700 var(--gw-t-s) var(--gw-display); letter-spacing: .06em; color: var(--gw-bone); }
.gw-slot-name::after { content: ''; position: absolute; left: 50%; top: 100%; width: 1px; height: calc(24 * var(--gw-u));
  background: linear-gradient(var(--gw-bronze), transparent); }
/* The chain's two slots, joined: a gold bracket over the row. Sized only when the pair changes. */
.gw-linkbar { position: absolute; top: calc(-11 * var(--gw-u)); height: calc(9 * var(--gw-u)); pointer-events: none; opacity: 0;
  left: calc(var(--slot) / 2 + var(--a, 0) * (var(--slot) + var(--slot-gap)));
  width: calc(var(--n, 1) * (var(--slot) + var(--slot-gap)));
  border: 2px solid var(--gw-gold); border-bottom: 0; border-radius: 5px 5px 0 0;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--gw-gold) 70%, transparent)); }
.gw-slot .gw-pips { position: absolute; left: 0; right: 0; bottom: calc(3 * var(--gw-u)); justify-content: center; }
.gw-slot .gw-pip { width: max(4px, calc(6 * var(--gw-u))); height: max(4px, calc(6 * var(--gw-u))); }
/* An empty slot is a quiet socket: no pips, no shade. */
.gw-slot:not([data-filled]) { opacity: .5; }
.gw-slot:not([data-filled]) .gw-pips, .gw-slot:not([data-filled]) .gw-cd { display: none; }
.gw-pips { display: flex; gap: 2px; }
.gw-pip { width: max(4px, calc(5 * var(--gw-u))); height: max(4px, calc(5 * var(--gw-u))); border-radius: 50%;
  background: #00000099; border: 1px solid #6b6255; }
.gw-pip[data-on] { background: var(--gw-gold); border-color: #00000099; box-shadow: 0 0 3px #000; }
.gw-pip[data-oath] { border-radius: 1px; transform: rotate(45deg); }
.gw-xp { width: 100%; min-width: max(180px, calc(300 * var(--gw-u))); height: max(6px, calc(8 * var(--gw-u)));
  background: #0b0c10d9; border: 1px solid var(--gw-bronze-dim); border-radius: 3px; overflow: hidden; }
.gw-xp > i { display: block; height: 100%; transform-origin: left center; transform: scaleX(var(--v, 0));
  background: linear-gradient(90deg, #a88a4a, var(--gw-gold)); transition: transform .2s ease-out; }

.gw-hurt { position: absolute; inset: 0; pointer-events: none; opacity: 0;
  box-shadow: inset 0 0 calc(120 * var(--gw-u)) calc(20 * var(--gw-u)) #7d150b; }
.gw-hurtnum { position: absolute; left: 50%; top: 44%; font: 800 max(14px, calc(22 * var(--gw-u))) var(--gw-body);
  color: var(--gw-blood-hi); opacity: 0; transform: translate(-50%, 0); white-space: nowrap; text-align: center; line-height: 1; }
.gw-hurtnum b { display: block; font-weight: 800; }
.gw-hurtnum small { display: block; font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .16em; text-transform: uppercase;
  color: #f2dccd; margin-top: 2px; }
.gw-hurtnum small:empty { display: none; }
.gw-float.tc-float, .gw-root .tc-float.gw-float { font-family: var(--gw-body); font-weight: 800; text-shadow: 0 2px 3px #000, 0 0 2px #000; }

/* The first night's prompts: one line at a time, low over the yard, under the Warden. */
.gw-teach { position: absolute; left: 50%; top: 62%; opacity: 0; transform: translate(-50%, 10px);
  transition: opacity .4s ease, transform .4s ease; pointer-events: none; }
.gw-teach[data-show] { opacity: 1; transform: translate(-50%, 0); }
.gw-teach-step { display: none; align-items: center; gap: calc(16 * var(--gw-u)); white-space: nowrap;
  padding: calc(10 * var(--gw-u)) calc(26 * var(--gw-u)) calc(11 * var(--gw-u)); border-radius: 8px;
  background: linear-gradient(180deg, #0b0d11f0, #07080bf0); border: 1px solid var(--gw-bronze);
  box-shadow: 0 0 0 1px #000, 0 6px 18px #000c; }
.gw-teach[data-step="move"] .gw-teach-step[data-step="move"],
.gw-teach[data-step="cast"] .gw-teach-step[data-step="cast"],
.gw-teach[data-step="chain"] .gw-teach-step[data-step="chain"] { display: flex; }
.gw-teach-step[data-step="cast"] { flex-direction: column; gap: calc(5 * var(--gw-u)); text-align: center; }
.gw-teach-step[data-step="chain"] { text-align: center; }
.gw-teach-words { display: flex; flex-direction: column; gap: calc(2 * var(--gw-u)); }
.gw-teach-words b { display: flex; align-items: center; justify-content: center; gap: calc(8 * var(--gw-u));
  font: 700 max(16px, calc(24 * var(--gw-u)))/1.15 var(--gw-display); letter-spacing: .05em; color: var(--gw-bone); white-space: pre; }
.gw-teach-step[data-step="move"] .gw-teach-words b { justify-content: flex-start; }
.gw-teach-words small { font: 600 var(--gw-t-s)/1.3 var(--gw-body); color: var(--gw-parch); }
.gw-teach .gw-state { font-size: max(13px, calc(18 * var(--gw-u))); padding: 2px 10px 2px 4px; font-family: var(--gw-body); letter-spacing: 0; }
.gw-teach .gw-state > i { width: max(16px, calc(22 * var(--gw-u))); height: max(16px, calc(22 * var(--gw-u))); }
.gw-teach-how { display: inline-grid; grid-template-columns: repeat(3, auto); gap: calc(3 * var(--gw-u)); flex: none; }
.gw-teach-how .gw-cap:first-child { grid-column: 2; }
.gw-teach-how .gw-cap:nth-child(2) { grid-column: 1; }
.gw-cap { display: grid; place-items: center; width: max(22px, calc(30 * var(--gw-u))); height: max(22px, calc(30 * var(--gw-u)));
  border-radius: 5px; border: 1px solid #8a8272; border-bottom-width: 3px; background: #14171d; color: var(--gw-bone);
  font: 700 var(--gw-t-s) var(--gw-body); text-shadow: none; }
.gw-stickcap { display: grid; place-items: center; width: max(34px, calc(50 * var(--gw-u))); height: max(34px, calc(50 * var(--gw-u)));
  border-radius: 50%; border: 2px solid #8a8272; background: #14171d; }
.gw-stickcap > i { display: block; width: 44%; height: 44%; border-radius: 50%; background: var(--gw-bone); box-shadow: 0 2px 4px #000; }
.gw-teach[data-show] .gw-stickcap > i { animation: gw-stick 2.2s ease-in-out infinite; }
@keyframes gw-stick { 0%, 100% { transform: translate(0, 0); } 20% { transform: translate(55%, 0); } 45% { transform: translate(0, -55%); }
  70% { transform: translate(-55%, 20%); } }
.gw-teach-arrow { display: block; width: calc(14 * var(--gw-u)); height: calc(14 * var(--gw-u)); margin-top: calc(-2 * var(--gw-u));
  border-right: 3px solid var(--gw-bone); border-bottom: 3px solid var(--gw-bone); transform: rotate(45deg); }
.gw-teach[data-show] .gw-teach-arrow { animation: gw-arrow 1s ease-in-out infinite; }
@keyframes gw-arrow { 50% { transform: translateY(calc(5 * var(--gw-u))) rotate(45deg); } }
/* Which words and which picture: keys by default, a stick once a pad is pressed, a thumb on a touch screen. */
.gw-for-pad, .gw-for-touch { display: none !important; }
@media (hover: none) and (pointer: coarse) {
  .gw-for-keys { display: none !important; }
  .gw-for-touch { display: revert !important; }
  .gw-teach-how.gw-for-touch { display: inline-grid !important; grid-template-columns: auto; }
}
/* A finger has no keys: no 1, 2, 3, R or B caps on a touch screen (a pad, if one is pressed, brings its own). */
@media (hover: none) and (pointer: coarse) {
  :root:not([data-gw-input="pad"]) .gw-key { display: none !important; }
  :root:not([data-gw-input="pad"]) .gw-kicker { padding-right: 0; }
}
:root[data-gw-input="pad"] .gw-for-keys, :root[data-gw-input="pad"] .gw-for-touch { display: none !important; }
:root[data-gw-input="pad"] .gw-for-pad { display: revert !important; }
:root[data-gw-input="pad"] .gw-teach-how.gw-for-pad { display: inline-grid !important; grid-template-columns: auto; }

/* -------------------------------------------------------------- panels */
.gw-panel { position: relative; color: var(--gw-bone); font-family: var(--gw-body);
  --gw-u: clamp(0.62px, min(calc(100vw / 1280), calc(100vh / 720)), 1.7px);
  max-width: 100%; display: flex; flex-direction: column; align-items: center; gap: calc(12 * var(--gw-u));
  padding: calc(8 * var(--gw-u)); }
.gw-sheet { background: linear-gradient(180deg, #161a21f2, #0c0e12f5); border: 1px solid var(--gw-bronze-dim);
  border-radius: 8px; box-shadow: 0 0 0 1px #000, 0 2px 5px #000c, inset 0 1px 0 #ffffff0d;
  padding: calc(22 * var(--gw-u)) calc(26 * var(--gw-u)); }
.gw-banner { font: 800 max(26px, calc(56 * var(--gw-u))) var(--gw-display); letter-spacing: .14em; color: #ffe8b8;
  text-transform: uppercase; text-align: center; line-height: 1;
  text-shadow: 0 0 26px color-mix(in srgb, var(--gw-gold) 70%, transparent), 0 3px 8px #000; }
.gw-panel[data-intro] .gw-banner { animation: gw-banner .7s cubic-bezier(.2,.9,.3,1.2); }
@keyframes gw-banner { 0% { opacity: 0; transform: scale(1.6); letter-spacing: .4em; } 100% { opacity: 1; } }
.gw-panel[data-intro] .gw-cards > * { animation: gw-deal .45s cubic-bezier(.2,.8,.3,1) backwards; }
.gw-panel[data-intro] .gw-cards > :nth-child(2) { animation-delay: .07s; }
.gw-panel[data-intro] .gw-cards > :nth-child(3) { animation-delay: .14s; }
@keyframes gw-deal { 0% { opacity: 0; transform: translateY(24px) rotateX(20deg); } }
.gw-heading { font: 800 var(--gw-t-xl) var(--gw-display); letter-spacing: .1em; color: var(--gw-bone); text-transform: uppercase;
  text-align: center; line-height: 1.05; margin: 0; text-shadow: 0 3px 8px #000; }
.gw-lede { font-size: var(--gw-t-m); color: var(--gw-parch); text-align: center; margin: 0; max-width: calc(640 * var(--gw-u));
  text-shadow: 0 2px 4px #000; line-height: 1.35; }
.gw-lede b { color: var(--gw-bone); }

.gw-cards { display: flex; gap: calc(14 * var(--gw-u)); justify-content: center; align-items: stretch; perspective: 900px; }
.gw-card { position: relative; display: flex; flex-direction: column; align-items: stretch; text-align: left; gap: calc(7 * var(--gw-u));
  width: max(180px, calc(290 * var(--gw-u))); min-height: max(44px, calc(330 * var(--gw-u)));
  padding: calc(16 * var(--gw-u)) calc(16 * var(--gw-u)) calc(14 * var(--gw-u));
  background: linear-gradient(180deg, #1d222b, #11141a 60%, #0e1015); color: var(--gw-bone);
  border: 1px solid var(--gw-bronze); border-radius: 8px; box-shadow: 0 0 0 1px #000, 0 3px 6px #000a, inset 0 1px 0 #ffffff10;
  font: inherit; cursor: pointer; pointer-events: auto; transition: transform .12s ease, border-color .12s, box-shadow .12s; }
/* The card you are on: a bone ring (D-010), never a gold-looking edge: on a card, gold says only
   "this makes a chain with what you hold" ([data-chain]), at every size.
   One card wears it at a time: the mouse moves the focus (ui/index.ts), so hover has no look of
   its own and the ring is always the card Enter takes. */
.gw-card:focus-visible { transform: translateY(calc(-6 * var(--gw-u))); border-color: #b9b09c; outline: none;
  box-shadow: 0 0 0 1px #000, 0 0 0 3px var(--gw-ring), 0 6px 8px #000c; }
@media (hover: hover) {
  .gw-card:focus { transform: translateY(calc(-6 * var(--gw-u))); border-color: #b9b09c; outline: none;
    box-shadow: 0 0 0 1px #000, 0 0 0 3px var(--gw-ring), 0 6px 8px #000c; }
}
.gw-card:active { transform: translateY(calc(-2 * var(--gw-u))); }
.gw-card[data-chain] { border-color: color-mix(in srgb, var(--gw-gold) 60%, var(--gw-bronze)); }
/* A touch screen keeps "hover" on the last card tapped: only the focused card wears the ring. */
@media (hover: none) {
  .gw-card:hover:not(:focus-visible) { transform: none; box-shadow: 0 0 0 1px #000, 0 3px 6px #000a, inset 0 1px 0 #ffffff10; }
  .gw-card:not([data-chain]):hover:not(:focus-visible) { border-color: var(--gw-bronze); }
}
.gw-card[disabled] { cursor: default; }
.gw-key { position: absolute; top: calc(10 * var(--gw-u)); right: calc(10 * var(--gw-u)); min-width: max(20px, calc(26 * var(--gw-u)));
  height: max(20px, calc(26 * var(--gw-u))); padding: 0 5px; border-radius: 5px; border: 1px solid #8a8272; border-bottom-width: 2px;
  background: #14171d; color: var(--gw-bone); font: 700 var(--gw-t-s)/max(17px, calc(23 * var(--gw-u))) var(--gw-body); text-align: center; }
.gw-kicker { font: 700 var(--gw-t-xs)/1.3 var(--gw-display); letter-spacing: .14em; text-transform: uppercase; color: var(--gw-muted);
  padding-right: max(24px, calc(30 * var(--gw-u))); }
.gw-card[data-kind="skill"] .gw-kicker { color: #e8dcc0; }
.gw-card[data-kind="oath"] .gw-kicker { color: #f0e2c0; }
/* The vow card: its glyph in the round double frame its slot has, and a kicker that says it costs no slot. */
.gw-card[data-kind="vow"] .gw-kicker { color: #f0e2c0; }
.gw-card[data-kind="vow"] .gw-bigglyph { border-style: double; border-width: 3px; border-color: var(--gw-bronze); }
/* A short hand: one or two cards, a little wider, still centred. */
.gw-cards[data-count="1"] .gw-card, .gw-cards[data-count="2"] .gw-card { width: max(210px, calc(340 * var(--gw-u))); }
.gw-head { display: flex; align-items: center; gap: calc(10 * var(--gw-u)); }
.gw-bigglyph { flex: none; width: max(30px, calc(48 * var(--gw-u))); height: max(30px, calc(48 * var(--gw-u)));
  padding: calc(7 * var(--gw-u)); border-radius: 50%; border: 1px solid var(--gw-bronze-dim);
  background: radial-gradient(circle at 50% 40%, #262b35, #0b0c10); color: var(--gw-bone); }
.gw-titles { display: flex; flex-direction: column; gap: calc(5 * var(--gw-u)); min-width: 0; }
.gw-title { font: 700 var(--gw-t-l) var(--gw-display); line-height: 1.1; color: var(--gw-bone); }
.gw-body { font-size: var(--gw-t-m); line-height: 1.32; color: var(--gw-parch); flex: 1 1 auto; }
.gw-states { display: grid; grid-template-columns: auto 1fr; gap: calc(6 * var(--gw-u)) calc(8 * var(--gw-u)); align-items: baseline;
  border-top: 1px solid var(--gw-line); padding-top: calc(8 * var(--gw-u)); }
.gw-states-label { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .12em; text-transform: uppercase; color: var(--gw-parch); }
.gw-chips { display: flex; flex-wrap: wrap; gap: 3px 5px; align-items: center; }
.gw-link { display: inline-flex; flex-wrap: wrap; gap: 2px 5px; align-items: center; }
.gw-with { font-size: var(--gw-t-s); font-weight: 600; color: var(--gw-parch); line-height: 1.25; }
.gw-mine { color: var(--gw-gold); font-weight: 700; white-space: nowrap; }
.gw-mine > i { display: inline-block; vertical-align: -.2em; width: 1.15em; height: 1.15em; margin-right: .2em; }
.gw-state[data-lit] { box-shadow: 0 0 0 1px #0b0c10, 0 0 0 2.5px var(--gw-gold); }
.gw-goldkey { color: var(--gw-gold); font-weight: 700; }
.gw-none { font-size: var(--gw-t-s); color: var(--gw-faint); font-style: italic; }
.gw-state { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px 1px 3px; border-radius: 999px;
  background: #07080b; border: 1px solid color-mix(in srgb, var(--c) 55%, #000); font-size: var(--gw-t-s); font-weight: 700;
  color: var(--gw-bone); white-space: nowrap; }
.gw-state > i { display: block; width: max(13px, calc(17 * var(--gw-u))); height: max(13px, calc(17 * var(--gw-u))); }
/* The chain line is what the card is selling: a gold-edged foot, flush with the card's sides. */
.gw-chain { display: flex; gap: 7px; align-items: flex-start; font-size: var(--gw-t-s); font-weight: 700; color: var(--gw-gold);
  margin: 0 calc(-16 * var(--gw-u)) calc(-14 * var(--gw-u)); padding: calc(9 * var(--gw-u)) calc(16 * var(--gw-u)) calc(11 * var(--gw-u));
  border-top: 1px solid color-mix(in srgb, var(--gw-gold) 45%, transparent); border-radius: 0 0 7px 7px; line-height: 1.25;
  background: linear-gradient(180deg, color-mix(in srgb, var(--gw-gold) 13%, transparent), color-mix(in srgb, var(--gw-gold) 4%, transparent)); }
.gw-chain::before { content: ''; flex: none; width: 8px; height: 8px; margin-top: .35em; transform: rotate(45deg); background: var(--gw-gold);
  box-shadow: 0 0 6px var(--gw-gold); }
/* The best fit says why first. A card that also fits, but less, keeps its line in plain words:
   gold on every card would say nothing. */
.gw-chain-body { display: block; min-width: 0; }
/* A finger has no focus: the first card is not shown as chosen before it is touched. */
@media (hover: none) and (pointer: coarse) {
  :root:not([data-gw-input="pad"]) .gw-card:focus-visible { transform: none; border-color: var(--gw-bronze);
    box-shadow: 0 0 0 1px #000, 0 3px 6px #000a, inset 0 1px 0 #ffffff10; }
  :root:not([data-gw-input="pad"]) .gw-card[data-chain]:focus-visible {
    border-color: color-mix(in srgb, var(--gw-gold) 60%, var(--gw-bronze)); }
}
.gw-why { display: block; color: var(--gw-gold); font-weight: 800; margin-bottom: 2px; }
.gw-card[data-match] .gw-chain { color: var(--gw-parch); font-weight: 600; background: none; border-top-color: var(--gw-line); }
.gw-card[data-match] .gw-chain::before { background: var(--gw-parch); box-shadow: none; }
.gw-card[data-match] .gw-mine { color: var(--gw-bone); }
.gw-card[data-match] .gw-state[data-lit] { box-shadow: 0 0 0 1px #0b0c10, 0 0 0 2px #8a8272; }
.gw-rule { font-size: var(--gw-t-m); font-weight: 700; line-height: 1.3; color: var(--gw-bone); }
.gw-detail { font-size: var(--gw-t-s); line-height: 1.35; color: var(--gw-parch); border-top: 1px solid var(--gw-line);
  padding-top: calc(8 * var(--gw-u)); }
.gw-panel[data-panel="rite"] .gw-card, .gw-panel[data-panel="reliquary"] .gw-card { min-height: max(44px, calc(210 * var(--gw-u))); }
.gw-panel[data-panel="rite"] .gw-card { gap: calc(10 * var(--gw-u)); }
/* Dusk: the rite is chosen before the night, over a darker, still yard with no HUD. */
.tc-panel.gw-stack-panel:has(.gw-panel[data-dusk]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%; }
.gw-panel[data-dusk] { width: 100%; height: 100%; justify-content: center;
  background: radial-gradient(ellipse at 50% 46%, #07080cb0 0%, #05060aec 78%); }
.gw-dusk-kicker { font: 700 var(--gw-t-s) var(--gw-display); letter-spacing: .42em; text-indent: .42em; text-transform: uppercase;
  color: var(--gw-muted); display: flex; align-items: center; gap: calc(14 * var(--gw-u)); }
.gw-dusk-kicker::before, .gw-dusk-kicker::after { content: ""; width: calc(54 * var(--gw-u)); height: 1px; background: var(--gw-line); }
/* Pause and settings are the same kind of place: the night held still under the veil, no box. */
.tc-panel.gw-stack-panel:has(.gw-panel[data-veil]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%; }
.gw-panel[data-veil] { width: 100%; height: 100%; justify-content: center; padding: 0;
  background: radial-gradient(ellipse at 50% 46%, #07080cd9 0%, #05060af5 78%); }
.gw-panel[data-veil] > .gw-sheet { background: none; border: 0; box-shadow: none; border-radius: 0; align-items: center;
  width: min(100%, calc(1040 * var(--gw-u))); max-height: 100%; overflow-y: auto; gap: calc(16 * var(--gw-u));
  padding: calc(18 * var(--gw-u)) calc(26 * var(--gw-u)); }
.gw-panel[data-veil] .gw-banner { color: var(--gw-bone); letter-spacing: .24em; text-indent: .24em; margin: 0;
  text-shadow: 0 0 34px #cdb9ee30, 0 4px 10px #000; }
.gw-panel[data-veil] .gw-stats { gap: calc(44 * var(--gw-u)); }
.gw-cols { display: flex; gap: calc(44 * var(--gw-u)); align-items: flex-start; justify-content: center; width: 100%; }
.gw-col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: calc(10 * var(--gw-u)); max-width: calc(480 * var(--gw-u)); }
.gw-col .gw-section { text-align: left; letter-spacing: .22em; }
.gw-col .gw-build { grid-template-columns: 1fr 1fr; width: 100%; gap: calc(7 * var(--gw-u)) calc(14 * var(--gw-u)); }
.gw-col .gw-legend { grid-template-columns: 1fr; width: 100%; gap: calc(9 * var(--gw-u)); }
.gw-col .gw-legend-row { display: grid; grid-template-columns: max(108px, calc(128 * var(--gw-u))) 1fr; align-items: center; gap: calc(10 * var(--gw-u)); }
.gw-col .gw-legend-row .gw-state { justify-self: start; }
.gw-panel[data-veil] .gw-tips { border-top: 1px solid var(--gw-line); padding-top: calc(10 * var(--gw-u)); max-width: calc(860 * var(--gw-u)); }
.gw-panel[data-panel="settings"] > .gw-sheet { width: min(100%, calc(900 * var(--gw-u))); gap: calc(22 * var(--gw-u)); }
.gw-fields { gap: 0; }
.gw-fields .gw-section { margin-bottom: calc(4 * var(--gw-u)); }
.gw-fields .gw-field { border-bottom: 1px solid #ffffff0f; min-height: max(44px, calc(52 * var(--gw-u))); color: var(--gw-bone); }
.gw-field input[type="range"] { appearance: none; -webkit-appearance: none; background: transparent; cursor: pointer; }
.gw-field input[type="range"]::-webkit-slider-runnable-track { height: 4px; border-radius: 2px;
  background: linear-gradient(90deg, var(--gw-bronze), var(--gw-bronze)) 0 / var(--p, 50%) 100% no-repeat, #ffffff1f; }
.gw-field input[type="range"]::-moz-range-track { height: 4px; border-radius: 2px; background: #ffffff1f; }
.gw-field input[type="range"]::-moz-range-progress { height: 4px; border-radius: 2px; background: var(--gw-bronze); }
.gw-field input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%;
  background: var(--gw-bone); border: 2px solid #0c0e12; box-shadow: 0 0 0 1px var(--gw-bronze), 0 2px 4px #000; }
.gw-field input[type="range"]::-moz-range-thumb { width: 13px; height: 13px; border-radius: 50%;
  background: var(--gw-bone); border: 2px solid #0c0e12; box-shadow: 0 0 0 1px var(--gw-bronze); }
.gw-feel { margin-top: auto; font: italic 600 var(--gw-t-s) var(--gw-body); color: var(--gw-bone); opacity: .92; }
.gw-card .gw-pips { gap: 3px; }
.gw-card .gw-pip { width: max(6px, calc(8 * var(--gw-u))); height: max(6px, calc(8 * var(--gw-u))); }
.gw-pip[data-next] { background: transparent; border-color: var(--gw-gold); box-shadow: 0 0 6px var(--gw-gold); }
.gw-banished { position: absolute; inset: 0; display: none; place-items: center; border-radius: 8px; background: #050608cc;
  font: 800 var(--gw-t-l) var(--gw-display); letter-spacing: .14em; color: #d0c8bb; text-transform: uppercase; text-align: center;
  padding: 0 calc(12 * var(--gw-u)); }
.gw-panel[data-banish] .gw-card { border-style: dashed; border-color: #8a8478; }
.gw-panel[data-banish] .gw-card[data-nobanish] { opacity: .45; cursor: not-allowed; transform: none; border-color: var(--gw-line); }
.gw-panel[data-banish] .gw-card[data-nobanish] .gw-banished { font-size: var(--gw-t-s); letter-spacing: .1em; }
.gw-panel[data-banish] .gw-hint { color: var(--gw-bone); }
.gw-panel[data-banish] .gw-card:hover .gw-banished, .gw-panel[data-banish] .gw-card:focus-visible .gw-banished { display: grid; }

.gw-actions { display: flex; flex-wrap: wrap; gap: calc(10 * var(--gw-u)); justify-content: center; align-items: center; }
.gw-btn { pointer-events: auto; min-height: 44px; min-width: 44px; padding: 0 calc(18 * var(--gw-u)); border-radius: 6px; cursor: pointer;
  background: linear-gradient(#20252e, #14171d); color: var(--gw-bone); border: 1px solid var(--gw-bronze);
  font: 700 var(--gw-t-m) var(--gw-display); letter-spacing: .06em; display: inline-flex; align-items: center; gap: 8px;
  box-shadow: 0 0 0 1px #000, inset 0 1px 0 #ffffff12; transition: border-color .12s, transform .12s; }
.gw-btn:focus-visible { border-color: #b39a68; outline: none; box-shadow: 0 0 0 1px #000, 0 0 0 3px var(--gw-ring); }
@media (hover: hover) {
  .gw-panel .gw-btn:focus { border-color: #b39a68; outline: none; box-shadow: 0 0 0 1px #000, 0 0 0 3px var(--gw-ring); }
  .gw-btn:hover:not(:disabled):not(.gw-panel .gw-btn) { border-color: #b39a68; outline: none; box-shadow: 0 0 0 1px #000, 0 0 0 3px var(--gw-ring); }
}
.gw-btn:active:not(:disabled) { transform: translateY(1px); }
.gw-btn:disabled { opacity: .45; cursor: default; }
.gw-btn[data-primary] { background: linear-gradient(#3a3122, #211c14); border-color: #a68e5e; }
.gw-btn[aria-pressed="true"] { border-color: #d0c8bb; background: #2b2b2b; }
.gw-btn .gw-key { position: static; }
/* A pad was the last thing pressed: the caps show its buttons, and the number caps go (A picks). */
:root[data-gw-input="pad"] .gw-key[data-pad] { font-size: 0; }
:root[data-gw-input="pad"] .gw-key[data-pad]::after { content: attr(data-pad); font-size: var(--gw-t-xs); }
:root[data-gw-input="pad"] .gw-key[data-pad] { border-radius: 50%; }
:root[data-gw-input="pad"] .gw-card .gw-key { visibility: hidden; }
:root[data-gw-input="pad"] .gw-card:focus .gw-key { visibility: visible; border-color: var(--gw-bone); }
/* Keys with no pad button are not shown to a pad; the focused button says A. */
:root[data-gw-input="pad"] .gw-key:not([data-pad]) { display: none; }
:root[data-gw-input="pad"] .gw-btn:focus:not(:has(.gw-key[data-pad]))::after { content: 'A'; display: grid; place-items: center;
  width: max(20px, calc(26 * var(--gw-u))); height: max(20px, calc(26 * var(--gw-u))); border-radius: 50%; border: 1px solid var(--gw-bone);
  background: #14171d; color: var(--gw-bone); font: 700 var(--gw-t-s) var(--gw-body); letter-spacing: 0; }
.gw-count { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-parch); letter-spacing: 0; font-variant-numeric: tabular-nums lining-nums; }
.gw-btn:disabled .gw-count { color: var(--gw-muted); }
.gw-hint { font-size: var(--gw-t-s); color: var(--gw-muted); text-align: center; margin: 0; text-shadow: 0 2px 4px #000; }

.gw-item .gw-slotline { display: flex; align-items: center; gap: 6px; font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .14em;
  text-transform: uppercase; color: var(--gw-muted); }
/* The trade a piece of gear is: what you gain (bright), what you give up for it (dim, behind a rule). */
.gw-trade { display: flex; flex-direction: column; gap: calc(3 * var(--gw-u)); }
.gw-trade[data-trade="gain"] { flex: 1 1 auto; }
.gw-trade .gw-body { flex: 0 0 auto; }
.gw-trade-k { font: 700 var(--gw-t-xs) var(--gw-display); font-style: normal; letter-spacing: .14em; text-transform: uppercase; color: var(--gw-bone); }
.gw-trade-k::before { content: '+'; display: inline-block; width: 1.1em; font-family: var(--gw-body); font-size: 1.2em; line-height: 0; }
.gw-trade[data-trade="lose"], .gw-trade[data-trade="free"] { border-top: 1px solid var(--gw-line); padding-top: calc(8 * var(--gw-u)); }
.gw-trade[data-trade="lose"] .gw-trade-k, .gw-trade[data-trade="free"] .gw-trade-k { color: var(--gw-muted); }
.gw-trade[data-trade="lose"] .gw-trade-k::before, .gw-trade[data-trade="free"] .gw-trade-k::before { content: '\\2212'; }
.gw-trade-name { font: 700 var(--gw-t-m) var(--gw-body); color: var(--gw-bone); }
.gw-trade[data-trade="free"] .gw-trade-name { font-weight: 600; font-size: var(--gw-t-s); color: var(--gw-muted); }
.gw-trade[data-trade="lose"] .gw-body { font-size: var(--gw-t-s); color: var(--gw-muted); }
.gw-trade-pay { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-parch); }
.gw-trade-cost { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-parch); }
.gw-trade-with { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-muted); }
.gw-trade-warn { font: 600 var(--gw-t-s) var(--gw-body); color: var(--gw-bone); border-left: 2px solid var(--gw-bronze); padding-left: 6px; }
.gw-card.gw-union { border-color: color-mix(in srgb, var(--gw-gold) 75%, var(--gw-bronze)); background: linear-gradient(180deg, #2a2517, #12110d); }

.gw-stats { display: flex; gap: calc(28 * var(--gw-u)); justify-content: center; }
.gw-stat { text-align: center; font-family: var(--gw-display); }
.gw-stat b { display: block; font-size: max(18px, calc(30 * var(--gw-u))); font-weight: 800; font-variant-numeric: tabular-nums lining-nums; }
.gw-stat b { line-height: 1.05; }
.gw-stat small { display: block; margin-top: calc(2 * var(--gw-u)); font-size: var(--gw-t-xs); letter-spacing: .16em; color: var(--gw-muted); text-transform: uppercase; }
.gw-build { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(150px, calc(200 * var(--gw-u))), 1fr));
  gap: calc(6 * var(--gw-u)) calc(10 * var(--gw-u)); width: min(100%, calc(720 * var(--gw-u))); }
.gw-entry { display: flex; align-items: center; gap: 8px; font-size: var(--gw-t-s); color: var(--gw-parch); min-width: 0; }
.gw-entry > i { flex: none; width: max(20px, calc(26 * var(--gw-u))); height: max(20px, calc(26 * var(--gw-u))); color: var(--gw-bone); display: block; }
.gw-entry b { color: var(--gw-bone); font-weight: 700; }
.gw-entry span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gw-section { font: 700 var(--gw-t-xs) var(--gw-display); letter-spacing: .18em; text-transform: uppercase; color: var(--gw-muted);
  align-self: stretch; text-align: center; border-bottom: 1px solid var(--gw-line); padding-bottom: 4px; }
.gw-chainlist { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; max-width: calc(720 * var(--gw-u)); }
.gw-chainlist span { display: inline-flex; align-items: center; gap: 5px; font-size: var(--gw-t-s); font-weight: 700; color: var(--gw-gold);
  border: 1px solid color-mix(in srgb, var(--gw-gold) 35%, transparent); border-radius: 999px; padding: 2px 10px 2px 5px; }
.gw-chainlist span > i { display: block; width: max(13px, calc(17 * var(--gw-u))); height: max(13px, calc(17 * var(--gw-u))); }
/* The end sheet: wide enough for three columns of build, never taller than the screen, buttons always in reach. */
.gw-panel[data-panel="end"] .gw-sheet { min-width: min(100%, calc(780 * var(--gw-u))); max-height: calc(100vh - 12px); overflow-y: auto;
  gap: calc(9 * var(--gw-u)); padding-top: calc(16 * var(--gw-u)); padding-bottom: 0; }
.gw-panel[data-panel="end"] .gw-sheet > .gw-actions { position: sticky; bottom: 0; align-self: stretch;
  padding: calc(10 * var(--gw-u)) 0 calc(14 * var(--gw-u)); background: linear-gradient(transparent, #0c0e12 30%); }
.gw-panel[data-panel="end"] .gw-sheet > :last-child:not(.gw-actions) { margin-bottom: calc(16 * var(--gw-u)); }
.gw-panel[data-panel="end"] .gw-build { grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
.gw-cause b { display: block; font-size: var(--gw-t-l); font-family: var(--gw-display); letter-spacing: .03em; }
.gw-tip { max-width: calc(560 * var(--gw-u)); color: var(--gw-parch); }
.gw-best { margin: 0; text-align: center; font-size: var(--gw-t-s); letter-spacing: .06em; color: var(--gw-gold); }
.gw-entry[data-vow] > i { border: 3px double var(--gw-bronze); border-radius: 50%; padding: 2px; }

.gw-menu { display: flex; flex-direction: column; gap: calc(8 * var(--gw-u)); min-width: max(220px, calc(320 * var(--gw-u))); }
.gw-menu .gw-btn { justify-content: center; }
.gw-title-word { font: 800 max(34px, calc(78 * var(--gw-u))) var(--gw-display); letter-spacing: .12em; color: var(--gw-bone); text-transform: uppercase;
  text-shadow: 0 0 30px #0008, 0 4px 10px #000; line-height: 1; margin: 0; text-align: center; }
.gw-version { font-size: var(--gw-t-xs); color: var(--gw-faint); }
/* A night that was won ends in daylight: the veil thins so the dawn behind the panel shows. */
.tc-panel-host:has(.gw-panel[data-panel="end"][data-won="true"]) .tc-backdrop { background: #04050847; }
.gw-panel[data-panel="end"][data-won="true"] .gw-sheet { background: linear-gradient(180deg, #161a21e0, #0c0e12e6); }
/* The title is lettering over the yard, not a dialog: no box, a light veil, the name high and the
   menu low so the Warden shows between them. */
.tc-panel-host:has(.gw-panel[data-panel="title"]) .tc-backdrop {
  background: radial-gradient(ellipse 75% 60% at 50% 52%, #04050800 0 45%, #0405088c 100%),
    linear-gradient(180deg, #04050899 0, #04050800 34%, #04050800 58%, #040508b3 100%); }
.tc-panel.gw-stack-panel:has(.gw-panel[data-panel="title"]) { width: 100%; height: 100%; max-width: 100%; max-height: 100%; }
.gw-panel[data-panel="title"] { width: 100%; height: 100%; max-width: none; padding: 0; }
.gw-panel[data-panel="title"] .gw-sheet { background: none; border: 0; box-shadow: none; border-radius: 0;
  width: 100%; height: 100%; max-height: none; overflow: visible; justify-content: flex-start;
  padding: calc(64 * var(--gw-u)) calc(26 * var(--gw-u)) calc(26 * var(--gw-u)); gap: calc(10 * var(--gw-u));
  text-shadow: 0 2px 6px #000, 0 0 3px #000; }
/* Nine capitals at .2em apart, with the indent, are about 8.6em in the display face and up to
   9.2em in a wide fallback (Georgia) before it loads: at 10.2em to the width less its margins the
   name fits a 360 px phone with room to spare, whatever face draws it. Desktop keeps 104u. */
.gw-panel[data-panel="title"] .gw-title-word { font-size: min(max(30px, calc(104 * var(--gw-u))), calc((100vw - 40px) / 10.2));
  letter-spacing: .2em; text-indent: .2em; white-space: nowrap;
  text-shadow: 0 0 44px #cdb9ee40, 0 5px 14px #000, 0 0 3px #000; }
.gw-panel[data-panel="title"] .gw-lede { color: var(--gw-bone); }
.gw-panel[data-panel="title"] .gw-menu { margin-top: auto; }
.gw-panel[data-panel="title"] .gw-btn { background: linear-gradient(#1b1f27e6, #0d0f14e6); }
.gw-panel[data-panel="title"] .gw-btn[data-primary] { background: linear-gradient(#3a3122f2, #211c14f2); }
.gw-panel[data-panel="title"] .gw-hint { color: var(--gw-parch); }
.gw-panel[data-panel="title"] .gw-version { position: absolute; right: calc(14 * var(--gw-u)); bottom: calc(10 * var(--gw-u)); }
.gw-field { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px 14px; font-size: var(--gw-t-m); color: var(--gw-parch);
  min-height: 44px; }
.gw-field input[type="range"] { width: max(140px, calc(220 * var(--gw-u))); accent-color: #b39a68; min-height: 32px; pointer-events: auto; }
.gw-field input[type="checkbox"] { appearance: none; -webkit-appearance: none; width: 24px; height: 24px; margin: 0; pointer-events: auto; cursor: pointer;
  border: 1px solid var(--gw-bronze); border-radius: 4px; background: #0a0b0e; box-shadow: inset 0 0 6px #000; display: grid; place-items: center; }
.gw-field input[type="checkbox"]::after { content: ''; width: 12px; height: 7px; border: solid var(--gw-bone); border-width: 0 0 3px 3px;
  transform: translateY(-2px) rotate(-45deg); opacity: 0; }
.gw-field input[type="checkbox"]:checked::after { opacity: 1; }
.gw-field input:focus-visible { outline: 2px solid var(--gw-ring); outline-offset: 2px; }
.gw-legend { display: grid; grid-template-columns: 1fr 1fr; gap: calc(6 * var(--gw-u)) calc(18 * var(--gw-u)); width: min(100%, calc(720 * var(--gw-u))); }
.gw-legend-row { display: flex; align-items: baseline; gap: 8px; font-size: var(--gw-t-s); line-height: 1.25; color: var(--gw-parch); text-align: left; }
.gw-legend-row .gw-state { flex: none; }
.gw-tips { font-size: var(--gw-t-s); line-height: 1.35; color: var(--gw-parch); margin: 0; text-align: center; max-width: calc(720 * var(--gw-u)); }
.gw-tips b { color: var(--gw-bone); }
.gw-panel[data-veil] .gw-tips + .gw-tips { border-top: 0; padding-top: 0; }
.gw-field output { font-variant-numeric: tabular-nums lining-nums; color: var(--gw-bone); min-width: 3.2em; text-align: right; display: inline-block; }
.gw-field label { display: contents; }
.gw-field > span { display: flex; align-items: center; gap: 10px; }
.gw-sheet .gw-banner { font-size: max(24px, calc(44 * var(--gw-u))); }

/* Phones in landscape and short windows: the same panels, tighter. */
@media (max-height: 520px) {
  .gw-panel { gap: 6px; padding: 2px; }
  .gw-plate[data-boss] { width: 230px; }
  .gw-top { padding: 6px 10px; }
  .gw-centre { gap: 3px; }
  .gw-plate small { display: none; }
  .gw-plate[data-shut] small { display: block; font-size: 9px; letter-spacing: .08em; }
  .gw-plate[data-boss] span { font-size: 13px; }
  .gw-chip { width: auto; }
  .gw-chip-name { display: none; }
  .gw-gain { max-width: 190px; padding: 3px 8px 4px; }
  .gw-gain span { font-size: 11px; line-height: 1.15; }
  .gw-line { padding-top: 2px; padding-bottom: 4px; }
  .gw-line b { font-size: 16px; }
  .gw-teach { top: 58%; }
  .gw-teach-step { padding: 6px 16px 7px; }
  .gw-slot-name { bottom: calc(100% + 22px); }
  :root[data-gw-modal] .gw-hud { opacity: .1; }
  .gw-sheet { padding: 10px 14px; }
  .gw-banner { font-size: 24px; }
  .gw-heading { font-size: 18px; }
  .gw-lede { font-size: 12px; }
  .gw-cards { gap: 8px; }
  .gw-card { width: 196px; min-height: 0; padding: 9px 10px 8px; gap: 4px; }
  .gw-bigglyph { width: 26px; height: 26px; padding: 4px; }
  .gw-title { font-size: 14px; }
  .gw-body { font-size: 12px; line-height: 1.22; }
  .gw-state { font-size: 11px; padding: 0 6px 0 2px; }
  .gw-state > i { width: 12px; height: 12px; }
  .gw-chain { font-size: 11.5px; padding: 4px 10px 6px; margin: 0 -10px -8px; }
  .gw-with { font-size: 11px; }
  .gw-rule { font-size: 12.5px; }
  .gw-detail { font-size: 11.5px; padding-top: 5px; }
  .gw-titles { gap: 3px; }
  .gw-states { gap: 3px 6px; padding-top: 4px; }
  .gw-btn { font-size: 12px; padding: 0 12px; }
  .gw-hint { display: none; }
  .gw-hint.gw-tip { display: block; font-size: 11px; }
  .gw-cause b { font-size: 15px; }
  .gw-panel[data-panel="end"] .gw-sheet { padding: 8px 14px 0; gap: 4px; }
  .gw-panel[data-panel="end"] .gw-sheet > .gw-actions { padding: 5px 0 7px; }
  .gw-stats { gap: 22px; }
  .gw-stat b { line-height: 1.1; }
  .gw-cards[data-count="1"] .gw-card, .gw-cards[data-count="2"] .gw-card { width: 230px; }
  /* The best-fit reason and its line, set tight, so Reroll and Banish stay on a short screen. */
  .gw-panel[data-panel="level-up"] .gw-chain { line-height: 1.22; }
  .gw-panel[data-panel="level-up"] .gw-why { margin-bottom: 0; }
  .gw-panel[data-panel="level-up"] { gap: 4px; }
  .gw-panel[data-panel="level-up"] .gw-banner { font-size: 21px; }
  .gw-panel[data-banish] .gw-hint { display: block; font-size: 11px; }
  .gw-panel[data-panel="rite"] .gw-card, .gw-panel[data-panel="reliquary"] .gw-card { min-height: 0; gap: 5px; }
  .gw-panel[data-panel="reliquary"] .gw-card { width: 190px; }
  .gw-panel[data-panel="reliquary"] .gw-card.gw-union { width: 252px; gap: 3px; }
  .gw-union .gw-kicker { font-size: 9.5px; letter-spacing: .08em; }
  .gw-union .gw-body { font-size: 11.5px; line-height: 1.18; }
  .gw-union .gw-with { display: none; }
  .gw-union .gw-chain { font-size: 11px; line-height: 1.18; }
  .gw-sheet { max-height: calc(100vh - 6px); overflow-y: auto; gap: 5px; }
  .gw-legend { gap: 3px 12px; width: 100%; }
  .gw-legend-row, .gw-tips { font-size: 11px; line-height: 1.2; }
  .gw-tips { max-width: none; }
  .gw-section { font-size: 10px; padding-bottom: 2px; }
  .gw-stat b { font-size: 18px; }
  .gw-build { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px 8px; width: 100%; }
  .gw-entry { font-size: 11px; gap: 6px; }
  .gw-title-word { font-size: 34px; }
  .gw-panel[data-panel="title"] .gw-sheet { padding: 18px 14px 10px; gap: 4px; max-height: none; overflow: visible; }
  .gw-panel[data-panel="title"] .gw-title-word { font-size: 40px; }
  .gw-panel[data-panel="title"] .gw-hint { display: block; font-size: 11px; }
  .gw-panel[data-panel="title"] .gw-menu { flex-direction: row; flex-wrap: wrap; justify-content: center; min-width: 0; }
  .gw-panel[data-panel="title"] .gw-menu .gw-btn { min-width: 150px; }
  .gw-field { min-height: 36px; font-size: 13px; }
  .gw-panel[data-veil] > .gw-sheet { padding: 6px 16px; gap: 7px; max-height: 100vh; }
  .gw-panel[data-veil] .gw-dusk-kicker { display: none; }
  .gw-panel[data-veil] .gw-banner { font-size: 20px; }
  .gw-panel[data-veil] .gw-stats { gap: 30px; }
  .gw-panel[data-veil] .gw-stat b { font-size: 16px; }
  .gw-cols { gap: 22px; }
  .gw-col { gap: 5px; }
  .gw-col .gw-build { gap: 3px 8px; }
  .gw-col .gw-legend { gap: 4px; }
  .gw-col .gw-legend-row { grid-template-columns: 96px 1fr; gap: 6px; }
  .gw-panel[data-veil] .gw-tips { padding-top: 5px; }
  .gw-fields .gw-field { min-height: 44px; }
  .gw-panel[data-panel="settings"] > .gw-sheet { gap: 8px; }
}
/* A phone held upright: a hand of cards stacks into one column the width of the screen (a row of
   three would run off both edges), and two-column sheets fold into one. */
@media (max-width: 600px) and (min-height: 521px) {
  .tc-panel.gw-stack-panel:has(.gw-cards) { max-width: 100%; max-height: 100%; }
  .gw-panel:has(> .gw-cards) { width: calc(100vw - 16px); gap: 8px; padding: 0; }
  .gw-banner { font-size: 30px; }
  .gw-heading { font-size: 22px; }
  .gw-lede { font-size: 13px; }
  .gw-cards { flex-direction: column; align-items: stretch; width: 100%; gap: 8px; perspective: none; }
  .gw-card, .gw-cards[data-count="1"] .gw-card, .gw-cards[data-count="2"] .gw-card { width: 100%; min-height: 0;
    padding: 10px 12px 9px; gap: 5px; }
  .gw-panel[data-panel="rite"] .gw-card, .gw-panel[data-panel="reliquary"] .gw-card { min-height: 0; gap: 5px; }
  .gw-card:hover, .gw-card:focus-visible { transform: none; }
  .gw-panel[data-intro] .gw-cards > * { animation-name: gw-deal-up; }
  .gw-bigglyph { width: 32px; height: 32px; padding: 5px; }
  .gw-title { font-size: 16px; }
  .gw-body, .gw-rule { font-size: 13px; line-height: 1.28; }
  .gw-states { gap: 4px 8px; padding-top: 5px; }
  .gw-chain { margin: 0 -12px -9px; padding: 6px 12px 7px; }
  .gw-trade[data-trade="lose"], .gw-trade[data-trade="free"] { padding-top: 5px; }
  .gw-panel[data-panel="rite"] .gw-dusk-kicker { font-size: 11px; }
  .gw-cols { flex-direction: column; align-items: stretch; gap: 14px; }
  .gw-col { max-width: none; }
  .gw-panel[data-veil] > .gw-sheet { padding: 14px 12px; gap: 12px; }
  .gw-panel[data-veil] .gw-banner { font-size: 30px; }
  .gw-panel[data-veil] .gw-stats { gap: 26px; }
  .gw-panel[data-veil] .gw-actions { width: 100%; }
  .gw-panel[data-veil] .gw-actions .gw-btn { flex: 1 1 auto; justify-content: center; }
  .gw-col .gw-legend-row { grid-template-columns: 120px 1fr; }
  .gw-panel[data-panel="settings"] .gw-field input[type="range"] { width: 150px; }
  .gw-panel[data-panel="end"] .gw-build { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* A phone held upright, in the night: the bottom row is wider than the screen, so the two orbs sit
   at the corners and the skill bar takes its own row under them. Gear keeps its pictures, not its
   names; the gained-item note and the banner line wrap to the width instead of running off it. */
@media (max-aspect-ratio: 3/4) {
  .gw-bottom { flex-wrap: wrap; justify-content: space-between; row-gap: 14px; padding: 0 8px 8px; }
  .gw-bottom > .gw-mid { order: 2; flex: 1 0 100%; }
  .gw-mid { --slot: min(50px, calc((100vw - 76px) / 7)); --slot-gap: 5px; gap: 5px; }
  .gw-vow { margin-left: 6px; padding-left: 6px; }
  .gw-vow > small { left: 6px; }
  .gw-chip { width: auto; }
  .gw-chip-name { display: none; }
  .gw-gain { max-width: min(72%, 300px); padding: 6px 10px 7px 16px; }
  .gw-line { white-space: normal; width: max-content; max-width: calc(100vw - 16px); box-sizing: border-box;
    padding-left: 16px; padding-right: 16px; text-wrap: balance; }
  .gw-line b { flex-wrap: wrap; }
  /* The elite or boss plate is wider than the middle column here: it takes its own row under
     the clock, what you carry and the kills, so its line never runs over the rite's name. */
  .gw-top > .gw-centre { display: contents; }
  .gw-top .gw-clock { grid-column: 2; grid-row: 1; }
  .gw-top .gw-plate { grid-column: 1 / -1; grid-row: 2; justify-self: center; max-width: 100%; }
  .gw-top .gw-plate[data-boss] { width: min(100%, 340px); }
}
@keyframes gw-deal-up { 0% { opacity: 0; transform: translateY(16px); } }
@media (prefers-reduced-motion: reduce) {
  .gw-root *, .gw-root *::before, .gw-root *::after { animation: none !important; transition: none !important; }
}
`;

const STYLE_ID = 'gw-ui-style';

export function ensureUiStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS + BANDS_CSS;
  doc.head.append(style);
}

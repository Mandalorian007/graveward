/**
 * The shell's look: the overlay theme (dark iron and bone, after the pitch scene) and the
 * stylesheet for the shell's own panels, the title, the touch stick and the touch pause button.
 *
 * Colour rules (CLAUDE.md, non-negotiable 1): the four state hues (soul green, iron blue, flame
 * orange, epitaph crimson) and the pale "yours" gold are never used here. Panels are dark iron
 * with a dim bronze frame (the pitch's orb frames); text is bone; the primary button is bone on
 * ink. Blood red stays the health orb's.
 *
 * CSS vars for other lanes, on the overlay root:
 *   --gw-font-display, --gw-font-body   the bundled faces (game/fonts.ts)
 *   --gw-keepout-top  the band the touch stick never starts in (the clock and the touch pause
 *                     button live there), as a fraction of the frame height: 0.16
 */
import { scaleFontSizes, type ThemeOverrides, toFrameUnits } from '@thunderclap-engine/engine/ui';
import { FONT_BODY, FONT_DISPLAY } from './fonts';

export const INK = '#07090d';
export const IRON = '#12151b';
export const LINE = '#2a2f3a';
export const BONE = '#eadfc8';
export const MUTED = '#aeb4c0';
/** The pitch's dim bronze frame. Not the pale "yours" gold (UI_GOLD). */
export const BRONZE = '#7a6233';

/** The top band the touch stick never starts in, as a fraction of the frame height. */
export const KEEPOUT_TOP = 0.16;

export const THEME: ThemeOverrides = {
  fontDisplay: FONT_DISPLAY,
  fontBody: FONT_BODY,
  fontUi: FONT_DISPLAY,
  colorBg: INK,
  colorSurface: IRON,
  colorSurfaceAlt: '#1a1e26',
  colorBorder: BRONZE,
  colorText: BONE,
  colorTextMuted: MUTED,
  colorAccent: '#d8cdb4',
  colorAccentText: INK,
  colorFocus: BONE,
  colorBackdrop: 'rgba(4, 5, 8, 0.66)',
  colorInfo: MUTED,
  colorSuccess: '#9fb39a',
  colorWarn: '#c9b48a',
  colorDanger: '#b3191f',
};

const CSS = `
.tc-overlay {
  --gw-font-display: ${FONT_DISPLAY};
  --gw-font-body: ${FONT_BODY};
  --gw-keepout-top: ${KEEPOUT_TOP};
}
.tc-overlay .tc-panel.gw-panel {
  min-width: 520px;
  max-width: 760px;
  box-shadow: 0 0 0 2px #0b0c10, 0 18px 48px rgba(0, 0, 0, 0.7);
}
.tc-overlay .tc-panel.gw-panel .tc-panel-title {
  font-family: var(--gw-font-display);
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  text-align: center;
}
.gw-menu { display: flex; flex-direction: column; gap: 14px; align-items: stretch; }
.gw-menu .tc-button { min-height: 64px; font-size: 26px; letter-spacing: 0.06em; }
.gw-row { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
.gw-row .tc-button { min-height: 64px; min-width: 220px; font-size: 26px; }
.gw-note { color: ${MUTED}; font-size: 20px; text-align: center; margin: 4px 0 0; }
.gw-note[data-warn] { color: #c9b48a; }

/* Settings */
.gw-settings { display: flex; flex-direction: column; gap: 16px; font-size: 22px; }
.gw-settings-cols { display: flex; flex-direction: column; gap: 16px; }
.gw-settings-col { display: flex; flex-direction: column; gap: 16px; }
.gw-settings .tc-field { font-size: 22px; }
.gw-settings .tc-field:has(> input[type="range"]) {
  display: grid;
  grid-template-columns: 150px 1fr;
  align-items: center;
  gap: 16px;
}
.gw-settings h3 {
  font-family: var(--gw-font-display);
  font-size: 18px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: ${MUTED};
  margin: 8px 0 0;
}

/* Title */
.gw-title { text-align: center; }
.gw-title .gw-name {
  font-family: var(--gw-font-display);
  font-weight: 800;
  font-size: 112px;
  letter-spacing: 0.12em;
  white-space: nowrap;
  color: ${BONE};
  text-shadow: 0 0 28px rgba(0, 0, 0, 0.9), 0 4px 10px #000;
  margin: 0;
}
.gw-title .gw-tag {
  font-family: var(--gw-font-body);
  font-size: 28px;
  color: #c9c2b2;
  margin: 6px 0 34px;
  text-shadow: 0 2px 6px #000;
}
.tc-overlay .tc-panel.gw-title-panel {
  background: transparent;
  border: 0;
  box-shadow: none;
  width: 1100px;
  max-width: 1100px;
  overflow: visible;
}
.gw-title .gw-menu { width: 560px; margin: 0 auto; }
.gw-version {
  position: absolute;
  right: 24px;
  bottom: 18px;
  font-family: var(--gw-font-body);
  font-size: 18px;
  color: #6f7480;
  pointer-events: none;
}

/* End */
.gw-end-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin: 6px 0 18px;
  text-align: center;
}
.gw-end-stats b {
  display: block;
  font-family: var(--gw-font-display);
  font-size: 44px;
  font-weight: 800;
  color: ${BONE};
}
.gw-end-stats span {
  font-family: var(--gw-font-display);
  font-size: 16px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: ${MUTED};
}
.gw-end-stats [data-best]::after {
  content: 'New best';
  display: block;
  font-family: var(--gw-font-body);
  font-size: 16px;
  letter-spacing: 0.04em;
  text-transform: none;
  color: ${BONE};
}
.gw-end-why { font-size: 24px; text-align: center; margin: 0 0 18px; color: #d7cfbd; }

/* Phones (the overlay's css units: 1px is a CSS px in panels), smaller type throughout */
.tc-overlay[data-units="css"] .tc-panel.gw-panel { min-width: 0; max-width: 94vw; }
.tc-overlay[data-units="css"] .tc-panel.gw-title-panel { width: 94vw; max-width: 94vw; }
.tc-overlay[data-units="css"] .gw-title .gw-name { font-size: 48px; }
.tc-overlay[data-units="css"] .gw-title .gw-tag { font-size: 16px; margin: 2px 0 14px; }
.tc-overlay[data-units="css"] .gw-title .gw-menu { width: 300px; }
.tc-overlay[data-units="css"] .gw-menu { gap: 8px; }
.tc-overlay[data-units="css"] .gw-menu .tc-button,
.tc-overlay[data-units="css"] .gw-row .tc-button { min-height: 44px; font-size: 18px; }
.tc-overlay[data-units="css"] .gw-row .tc-button { min-width: 150px; }
.tc-overlay[data-units="css"] .gw-note { font-size: 14px; }
.tc-overlay[data-units="css"] .gw-end-why { font-size: 16px; margin-bottom: 8px; }
.tc-overlay[data-units="css"] .gw-end-stats { margin: 2px 0 8px; }
.tc-overlay[data-units="css"] .gw-end-stats b { font-size: 28px; }
.tc-overlay[data-units="css"] .gw-end-stats span,
.tc-overlay[data-units="css"] .gw-end-stats [data-best]::after { font-size: 12px; }
.tc-overlay[data-units="css"] .gw-settings { font-size: 16px; gap: 6px; }
.tc-overlay[data-units="css"] .gw-settings-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.tc-overlay[data-units="css"] .gw-settings-col { gap: 6px; }
.tc-overlay[data-units="css"] .tc-panel.gw-settings-panel .tc-panel-title { font-size: 20px; }
.tc-overlay[data-units="css"] .gw-settings .tc-field { font-size: 16px; }
.tc-overlay[data-units="css"] .gw-settings .tc-field:has(> input[type="range"]) {
  grid-template-columns: 90px 1fr;
}
.tc-overlay[data-units="css"] .gw-settings h3 { font-size: 13px; margin: 2px 0 0; }

/* Touch: the pause button (top right, inside the HUD's top band) */
.gw-touch-pause {
  position: absolute;
  top: 20px;
  right: 24px;
  min-width: 88px;
  min-height: 88px;
  border-radius: 50%;
  background: rgba(18, 21, 27, 0.8);
  border: 2px solid ${BRONZE};
  color: ${BONE};
  display: none;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  touch-action: none;
}
.tc-overlay[data-touch][data-scene="night"] .gw-touch-pause { display: flex; }
.gw-touch-pause svg { width: 40px; height: 40px; }
`;

/** The floating stick is drawn in page px (it follows a thumb on the canvas), not frame units. */
const STICK_CSS = `
.gw-stick {
  position: fixed;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  pointer-events: none;
  z-index: 20;
  visibility: hidden;
}
.gw-stick[data-on] { visibility: visible; }
.gw-stick i, .gw-stick b {
  position: absolute;
  border-radius: 50%;
  transform: translate(-50%, -50%);
}
.gw-stick i {
  width: 128px;
  height: 128px;
  border: 2px solid rgba(234, 223, 200, 0.35);
  background: rgba(7, 9, 13, 0.25);
}
.gw-stick b {
  width: 56px;
  height: 56px;
  background: rgba(234, 223, 200, 0.55);
}
`;

let injected: WeakSet<Document> | undefined;

/** Inject the game stylesheet once per document (`createGame({ styles })`). */
export function ensureGameStyles(doc: Document = document): void {
  injected ??= new WeakSet();
  if (injected.has(doc)) return;
  injected.add(doc);
  const el = doc.createElement('style');
  el.dataset.gw = 'shell';
  el.textContent = toFrameUnits(scaleFontSizes(CSS)) + STICK_CSS;
  doc.head.append(el);
}

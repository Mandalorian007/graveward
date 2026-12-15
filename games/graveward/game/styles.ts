/**
 * The shell's look: the overlay theme (dark iron and bone, after the pitch scene; toasts and the
 * crash card use it), the CSS vars other lanes read, and the touch stick. Every menu and panel is
 * the HUD lane's (`ui/style.ts`); the shell draws none of its own.
 *
 * Colour rules (CLAUDE.md, non-negotiable 1): the four state hues (soul green, iron blue, flame
 * orange, epitaph crimson) and the pale "yours" gold are never used here. Panels are dark iron
 * with a dim bronze frame (the pitch's orb frames); text is bone; the primary button is bone on
 * ink. Blood red stays the health orb's.
 *
 * CSS vars for other lanes, on the overlay root:
 *   --gw-font-display, --gw-font-body   the bundled faces (game/fonts.ts)
 *   --gw-keepout-top  the band the touch stick never starts in (the clock and the HUD's pause
 *                     button live there), as a fraction of the frame height: 0.16
 *   --gw-band-top, --gw-band-banner-bottom, --gw-band-bottom, --gw-band-centre
 *                     the HUD's reserved safe bands (`ui/bands.ts`, `HUD_BANDS`): nothing drawn
 *                     over the world in DOM may sit in them
 */
import { scaleFontSizes, type ThemeOverrides, toFrameUnits } from '@thunderclap-engine/engine/ui';
import { BANDS_CSS } from '../ui/bands';
import { FONT_BODY, FONT_DISPLAY } from './fonts';

export { bandsFor, HUD_BANDS, HUD_BANDS_COMPACT, type HudBands, inBands } from '../ui/bands';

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
/* Small and faint: a thin ring with no fill and a dim knob, so the yard south of the hero, where
   Brutes and headstone rings come from, still shows through it (critic w13). */
.gw-stick i {
  width: 76px;
  height: 76px;
  border: 1.5px solid rgba(234, 223, 200, 0.22);
}
.gw-stick b {
  width: 30px;
  height: 30px;
  background: rgba(234, 223, 200, 0.28);
  box-shadow: 0 0 0 1px rgba(7, 9, 13, 0.35);
}
`;

let injected: WeakSet<Document> | undefined;

/**
 * What the compositor is told, for frame time only (nothing here changes a pixel). A damage
 * number that is put away keeps its layer (transparent) where the engine's rule would drop it:
 * dropping and remaking a layer of shadowed text two or three times a frame was a raster on the
 * GPU's main thread every frame. A cooldown wipe gets a layer of its own, so its sweep repaints
 * a slot and not the HUD's tiles.
 */
const LAYER_CSS = `
.tc-layer > .tc-floats[hidden] { display: block; opacity: 0 !important; }
.gw-slot .gw-cd { will-change: transform; }
`;

/**
 * The practice yard's "would have fallen" notice goes under the right-hand toast band, clear of
 * the clock and the elite's plate at the top centre (other toasts keep the engine's place). On a
 * short frame it sits at the top of that band, above the centre hint card.
 */
const FALL_CSS = `
.tc-toasts:has(> .gw-fall-toast) { left: auto !important; right: 16px; transform: none !important;
  align-items: flex-end; top: var(--gw-band-toast-bottom, 30%) !important; }
@media (max-height: 520px) { .tc-toasts:has(> .gw-fall-toast) { top: var(--gw-band-toast-top, 25%) !important; } }
`;

/** Inject the game stylesheet once per document (`createGame({ styles })`). */
export function ensureGameStyles(doc: Document = document): void {
  injected ??= new WeakSet();
  if (injected.has(doc)) return;
  injected.add(doc);
  const el = doc.createElement('style');
  el.dataset.gw = 'shell';
  el.textContent = toFrameUnits(scaleFontSizes(CSS)) + STICK_CSS + BANDS_CSS + LAYER_CSS + FALL_CSS;
  doc.head.append(el);
}

/**
 * The HUD's reserved safe bands, as fractions of the frame (0 at the top and left, 1 at the
 * bottom and right). The HUD owns these parts of the screen; nothing drawn over the world in
 * DOM (damage numbers, banners, another lane's labels) may sit in them.
 *
 *   top       0 .. `top`: the clock, kills, what you carry and the elite or boss plate.
 *   banner    `top` .. `bannerBottom`, the middle `2 * centre` of the width: the one-off line
 *             ("Dawn breaks", a new chain) and the small chain name. Only the HUD writes here.
 *   bottom    `bottom` .. 1, the middle `2 * centre` of the width: life, Guard, the skill slots.
 *   toast     the right `toastWidth` of the width, `toastTop` .. `toastBottom`: what you just
 *             gained, said once in words. Nothing else sits there while a toast is up.
 *
 * The same numbers are CSS custom properties on the overlay root and the HUD root (`BANDS_CSS`):
 * `--gw-band-top`, `--gw-band-banner-bottom`, `--gw-band-bottom` (percentages of the height) and
 * `--gw-band-centre` (half-width of the banner and bottom bands, a percentage of the width),
 * `--gw-band-toast-top`, `--gw-band-toast-bottom` and `--gw-band-toast-width`.
 * A short frame (a phone in landscape) uses the compact set.
 */
export interface HudBands {
  readonly top: number;
  readonly bannerBottom: number;
  readonly bottom: number;
  /** Half the width of the banner and bottom bands, from the centre line. */
  readonly centre: number;
  readonly toastTop: number;
  readonly toastBottom: number;
  /** Width of the toast band, from the right edge. */
  readonly toastWidth: number;
}

export const HUD_BANDS: HudBands = {
  top: 0.2,
  bannerBottom: 0.32,
  bottom: 0.79,
  centre: 0.3,
  toastTop: 0.1,
  toastBottom: 0.3,
  toastWidth: 0.27,
};
export const HUD_BANDS_COMPACT: HudBands = {
  top: 0.24,
  bannerBottom: 0.4,
  bottom: 0.73,
  centre: 0.36,
  toastTop: 0.25,
  toastBottom: 0.52,
  toastWidth: 0.34,
};
/** Frames no taller than this (CSS px) use the compact bands. */
export const COMPACT_MAX_HEIGHT = 520;

export function bandsFor(viewHeight: number): HudBands {
  return viewHeight > 0 && viewHeight <= COMPACT_MAX_HEIGHT ? HUD_BANDS_COMPACT : HUD_BANDS;
}

/** True when the frame point (0..1, 0..1) lies in a band the HUD owns. */
export function inBands(x01: number, y01: number, b: HudBands): boolean {
  if (y01 < b.top) return true;
  if (x01 > 1 - b.toastWidth && y01 < b.toastBottom) return true;
  const mid = x01 > 0.5 - b.centre && x01 < 0.5 + b.centre;
  return mid && (y01 < b.bannerBottom || y01 > b.bottom);
}

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;
const vars = (b: HudBands): string =>
  `--gw-band-top: ${pct(b.top)}; --gw-band-banner-bottom: ${pct(b.bannerBottom)}; ` +
  `--gw-band-bottom: ${pct(b.bottom)}; --gw-band-centre: ${pct(b.centre)}; ` +
  `--gw-band-toast-top: ${pct(b.toastTop)}; --gw-band-toast-bottom: ${pct(b.toastBottom)}; ` +
  `--gw-band-toast-width: ${pct(b.toastWidth)};`;

export const BANDS_CSS = `
.tc-overlay, .gw-hud { ${vars(HUD_BANDS)} }
@media (max-height: ${COMPACT_MAX_HEIGHT}px) { .tc-overlay, .gw-hud { ${vars(HUD_BANDS_COMPACT)} } }
`;

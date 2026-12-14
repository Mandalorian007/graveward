/**
 * The world palette (art lane). Every colour the yard, the hero and the dead are made of.
 *
 * Colours are written as sRGB hex, the way a painter reads them, and converted to linear once
 * here (`lin`), because vertex colours, tints and light colours are linear in the shaders.
 *
 * The four state hues (`STATE_COLOR`, D-004) are reserved for the fx lane: nothing here may sit
 * near one of them unless it is so dark or so grey that it reads as a neutral. `palette.test.ts`
 * checks that rule for every entry. Pale gold (`UI_GOLD`) is UI only and never used here.
 */

export type Rgb = readonly [number, number, number];

/** sRGB 0..1 to linear. */
function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** `#rrggbb` to linear RGB. */
export function lin(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [
    toLinear(((n >> 16) & 255) / 255),
    toLinear(((n >> 8) & 255) / 255),
    toLinear((n & 255) / 255),
  ];
}

/** Scale a linear colour (for light and glow strengths above 1). */
export function mul(c: Rgb, k: number): [number, number, number] {
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** Surfaces, sRGB hex. */
export const SURFACE = {
  soil: '#36332b',
  soilDark: '#27251f',
  moss: '#353a2b',
  turf: '#3d4032',
  path: '#4b4a43',
  stone: '#6b6d64',
  stoneLight: '#7d7e74',
  stoneDark: '#4f514a',
  lichen: '#565a4c',
  iron: '#1b1c21',
  ironWorn: '#2a2a2e',
  bark: '#221c16',
  barkDark: '#17130f',
  /** Bone: off-white, warm grey. Never pure white, never yellow enough to read as gold. */
  bone: '#c9bea2',
  boneDark: '#a39a80',
  boneOld: '#8f8670',
  socket: '#0d0b0a',
  /** Wraith cloth: pale violet-grey. */
  shroud: '#767083',
  shroudDark: '#433e4c',
  /** Brute and Grave Knight harness: dark rusted iron, deliberately grey. */
  rust: '#3a3532',
  plate: '#24262d',
  plateEdge: '#3b3e47',
  cloth: '#26232a',
  /** The Bell-Eater's bell: dull old bronze, low saturation. */
  bronze: '#665c4a',
  /** The Warden. Steel, a plum cape and a leather belt. */
  steel: '#8a8f98',
  steelDark: '#555a63',
  plum: '#3d1d3b',
  leather: '#3a3029',
  /** Dry grass, two tones. */
  grassDry: '#3a3c2d',
  grassPale: '#4a4a3a',
  /** Ground mist: a grey so faint it carries no hue. */
  mist: '#3b4352',
} as const;

/** Light and glow colours as sRGB hex (`GLOW` holds them linear). */
export const GLOW_HEX = {
  /** Moonlight: cold, but grey enough not to read as Pinned blue. */
  moon: '#a3adc2',
  /** Ambient sky fill. */
  sky: '#3c4458',
  /** Fog colour: the night air, a blue-black. */
  fog: '#161b24',
  /** Brazier fire: a deep red-orange (hue ~8), well clear of candlelight's ~30. */
  brazier: '#ff2e0e',
  brazierCore: '#ff4216',
  /** The Warden's sword: moon-silver, nearly white. */
  sword: '#dfe4ff',
  /** Eyes of the common dead: cold pale violet-white. */
  deadEye: '#d8d0ff',
  /** Witchfire: the Grave Knight's and the Bell-Eater's violet. */
  witch: '#9a5cff',
  /** Wraith rim light. */
  wraith: '#b9b0d6',
  /** Dissolve edge: ash, a pale cool white. */
  ash: '#d6d2e6',
} as const;

type GlowName = keyof typeof GLOW_HEX;

/** Light and glow colours, linear, before intensity. */
export const GLOW = Object.fromEntries(
  Object.entries(GLOW_HEX).map(([k, v]) => [k, lin(v)]),
) as Record<GlowName, Rgb>;

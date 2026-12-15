/**
 * The world palette (art lane). Every colour the yard, the hero and the dead are made of.
 *
 * Colours are written as sRGB hex, the way a painter reads them, and converted to linear once
 * here (`lin`), because vertex colours, tints and light colours are linear in the shaders.
 *
 * The rule (D-004): the four state colours are the only saturated things in the night besides
 * the Warden's cloak. So the palette has three groups, and `palette.test.ts` holds each to its own limit:
 *
 * - `SURFACE` and `GLOW_HEX`: the world. Greys with a little temperature and nothing more. Every
 *   entry stays under a chroma ceiling, so no light or bloom can push it into a state hue.
 * - `FIRE_HEX`: the braziers, the only warm light art makes. Pale: far less chroma than a state.
 * - `HERO_HEX`: the Warden's cloak, the one saturated surface, in a hue nothing else may use and
 *   far from all four state hues.
 *
 * Pale gold (`UI_GOLD`) is UI only and never used here.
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

/** Surfaces, sRGB hex. All near-grey: cold for stone and iron, a touch warm for earth and bone. */
export const SURFACE = {
  /** Ground: bare earth, turf and moss. Mid values, so dark bodies stand off it. */
  soil: '#6a6157',
  turf: '#4a5648',
  moss: '#3f4c42',
  wild: '#3a3c3a',
  /** The mere: still black water and the mud at its edge; the wood's floor of old leaves. */
  water: '#1d2124',
  mud: '#4b453e',
  litter: '#4d463d',
  /** The field's long dry grass, bleached. */
  hay: '#86866f',
  /** The vaults: pale dressed stone for the tombs and the needle, dark slate for their roofs. */
  marble: '#b3b4b1',
  slate: '#4f5359',
  /** Reeds and thorn: dry stalks at the water and along the wood's edge. */
  reed: '#77735d',
  /** Paths and the dais: pale cold stone with dark joints. */
  cobble: '#676560',
  cobbleDark: '#504e4a',
  flag: '#716f6a',
  grout: '#343536',
  /** Headstones, the crypt, the wall. */
  stone: '#8c9094',
  stoneLight: '#a6a9ab',
  stoneDark: '#666a6f',
  lichen: '#807f76',
  mound: '#554d44',
  /** A warmer, older stone for the worn markers and the ruin. */
  stoneWarm: '#96928a',
  /** Yew: the one evergreen, a dark grey-green. */
  yew: '#434a3a',
  yewLight: '#585f4b',
  /** Weathered wood: the poor ground's crosses. */
  wood: '#655c51',
  iron: '#262729',
  ironWorn: '#3d3f43',
  bark: '#6b635b',
  barkDark: '#4b4540',
  /** Dry grass, two tones. */
  grassDry: '#646753',
  grassPale: '#7b7d6a',
  /** Bone: a matt warm grey, never white (white is the Warden's) and never gold. */
  bone: '#b5ad9b',
  boneDark: '#8d8676',
  boneOld: '#9a9486',
  socket: '#121113',
  /** Shambler grave-clothes: a dull mid grey-brown, the body under the pale skull. */
  shroud: '#5d5850',
  shroudDark: '#433f3a',
  /** Wraith cloth: a pale, cold grey. */
  wraith: '#73757e',
  wraithDark: '#4c4e57',
  /** Brute and Grave Knight harness: dark iron, deliberately grey. */
  rust: '#726c60',
  plate: '#3b3c3e',
  plateEdge: '#56585d',
  cloth: '#2d2d2f',
  /** The dead's dried flesh (two tones) and the wraith's pale hood: warm and cold greys. */
  flesh: '#77705e',
  fleshDark: '#545144',
  wraithPale: '#a3a5ae',
  /** The Bell-Eater's bell: dull old bronze, almost grey. */
  bronze: '#7a7263',
  /** The Warden: bright steel, the lightest surface in the night. */
  steel: '#d3d7dc',
  steelDark: '#8b9098',
  /** Mail and the shadowed gaps between his plates: the dark that gives the steel its shape. */
  mail: '#565a61',
  /** The Grave Knight's and the Bell-Eater's darkest iron, and the black of a helm's sights. */
  pitch: '#1c1d20',
  leather: '#48403b',
  /** Ground mist: a grey so faint it carries no hue. */
  mist: '#404349',
} as const;

/** Light and glow colours as sRGB hex (`GLOW` holds them linear). All pale and near-grey. */
export const GLOW_HEX = {
  /** Moonlight: a cold grey-blue (hue ~207, a sixth of Pinned's chroma), so it cannot read as Pinned. */
  moon: '#a6b7c7',
  /** Ambient sky fill. */
  sky: '#4d5e62',
  /** Fog colour: the night air. */
  fog: '#1b2729',
  /** First light: the cold grey before the sun, for the sky fill, the low light and the haze. */
  dawnSky: '#8e959c',
  dawnSun: '#cfd6dc',
  dawnFog: '#5b6168',
  /** The Warden's sword and the light he carries: moon-silver, nearly white. */
  sword: '#e9ecf5',
  /** Eyes of the common dead: a pale cold white. */
  deadEye: '#dcdde6',
  /** Grave-light: the Grave Knight's visor and blade, the Bell-Eater's bell. Pale ash, no hue. */
  graveLight: '#cfd0dc',
  /** Wraith rim light. */
  wraithRim: '#a9abb6',
  /** Hit flash: the pale grey a struck body turns for a moment. Below the bloom threshold. */
  flash: '#7b7b81',
  /** Dissolve edge: ash. */
  ash: '#a9a8b0',
} as const;

/**
 * Fire, sRGB hex: the braziers. A washed-out amber (hue ~38, yellower than Candlelight's 30)
 * at about half the chroma of the weakest state colour, so a fire and the pool it throws can never be read as Candlelight
 * (a saturated orange) or Named (a saturated crimson), and the dead who cross a pool turn pale
 * and warm, not red. The states own saturation; the fires own only warmth.
 */
export const FIRE_HEX = {
  brazier: '#ffd89a',
  brazierCore: '#fff0d6',
  /** The light the fires throw: paler than the flame, so what it lights keeps its own colour. */
  brazierLight: '#ffdc9e',
} as const;

/** The Warden's cloak: a violet (hue ~270) that sits 45° or more from every state hue. */
export const HERO_HEX = {
  cloak: '#8f52c4',
  cloakDark: '#523a6c',
  /** The braid on the cloak's hem and the banner's edge: the same violet, washed pale. */
  cloakLight: '#c3a2e6',
} as const;

/**
 * The Lamplighter's coat: a warm olive drab, an old oilskin. Not green: its hue sits on the
 * yellow side of the yard's turf, far from Fresh graves' soul green, and it is low in chroma
 * so it reads as cloth, not as a state. Twice the yard's chroma, so she is found in a crowd;
 * darker and far greyer than UI gold, and nowhere near candlelight's orange.
 */
export const LAMP_HEX = {
  coat: '#6e6a34',
  coatDark: '#3a381e',
  /** The braid on her cape and cuffs: pale ash. */
  coatLight: '#a29e84',
} as const;

/**
 * The Ossuarist's coat: a burnt umber, oiled leather and peat. Its hue is the brown side of
 * Candlelight's orange, so it is told from it by what the states own and it does not: it is dark
 * and low in chroma, cloth under the moon, never a light. Far darker than the dead's pale bone,
 * so he is the dark shape in a pale crowd; warmer and browner than the Lamplighter's olive.
 */
export const OSS_HEX = {
  coat: '#7a4720',
  coatDark: '#3d2412',
  /** The edge of his hood and mantle: the coat, worn pale at the seams. */
  coatLight: '#8a6d4f',
  /** The ossuary chest on his back: old wood stained the coat's brown, so his back is his colour. */
  chest: '#5e3c22',
} as const;

function linearAll<T extends Record<string, string>>(hex: T): Record<keyof T, Rgb> {
  return Object.fromEntries(Object.entries(hex).map(([k, v]) => [k, lin(v)])) as Record<
    keyof T,
    Rgb
  >;
}

/** Light and glow colours, linear, before intensity. */
export const GLOW = linearAll(GLOW_HEX);
export const FIRE = linearAll(FIRE_HEX);
export const HERO = linearAll(HERO_HEX);
export const LAMP = linearAll(LAMP_HEX);
export const OSS = linearAll(OSS_HEX);

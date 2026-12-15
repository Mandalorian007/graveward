/**
 * The fx palette. The four state colours come from `STATE_COLOR` and are used for states only;
 * everything else fx draws is a neutral of the graveyard (bone, silver, ash, pale corpse-fire, storm
 * white), chosen so no effect can be mistaken for a state. Pale gold is UI only (D-004), and
 * the deep red of the Warden's cloak (`HERO_HEX` in art/palette.ts) is his alone: fx never uses
 * its hue.
 */
import { hex, type RGBA } from '@thunderclap-engine/engine/render';
import { STATE_COLOR, type StateId } from '../rules/types';

export const STATE_IDS: readonly StateId[] = ['grave', 'pinned', 'candlelight', 'named'];

/** Linear RGBA of each state, alpha 1. */
export const STATE_RGB: Record<StateId, RGBA> = {
  grave: hex(STATE_COLOR.grave),
  pinned: hex(STATE_COLOR.pinned),
  candlelight: hex(STATE_COLOR.candlelight),
  named: hex(STATE_COLOR.named),
};

/** The shrine family's colour, sRGB (`NEUTRAL.yard`). */
export const YARD_HEX = '#7fd3e6';

/** Neutral colours (linear). None sits near a state hue at full saturation. */
export const NEUTRAL = {
  /** Spade, bone shards, hands, hit sparks. */
  bone: hex('#e8e0cf'),
  /** Spirits, the bell's toll, level pillar. */
  silver: hex('#d6dde8'),
  /** Kill dust, earth. */
  ash: hex('#7d776d'),
  earth: hex('#3a3027'),
  /** Dark iron of the bell, the wheel rim, nail shafts off-state. */
  iron: hex('#4a4d55'),
  wood: hex('#4b3626'),
  /**
   * Corpse-fire (the hearse wheel, pyres, fire walls): a pale, nearly white flame. Red would sit
   * next to Named crimson and orange is Candlelight, so the fire in this game burns pale.
   */
  emberCore: hex('#fffaf4'),
  ember: hex('#e9ddd2'),
  /** Storm shrine lightning: a cold white with the faintest cyan, never Pinned's blue. */
  storm: hex('#dff6ff'),
  /**
   * A blow that has landed on the hero (the hurt arc at his feet, the ring on whoever bit him):
   * ash-white and brief. What is still coming is drawn in `WARN`, not this.
   */
  danger: hex('#f2e9da'),
  /** The soot a warning is drawn on, and the Bell-Eater's rage smoke (alpha-blended). */
  soot: hex('#0a0807'),
  /** Soul shards on the ground: pale blue-white, far paler than Pinned. */
  shard: hex('#e4eeff'),
  raven: hex('#15141a'),
  wax: hex('#efe6d2'),
  white: hex('#ffffff'),
  /**
   * The yard's own light (w14): every shrine, what it throws (the pyre's beam, the storm's arcs)
   * and the mark of a shrine's gift on the hero, and nothing of the hero's skills. A cold
   * well-water cyan, OKLCh hue ~214°: about 50° from Fresh graves' green and from Pinned's blue,
   * 100° from the warning violet. Its shape is the yard sigil (glow.ts `SHAPE_RUNE`) and a column.
   */
  yard: hex(YARD_HEX),
} as const;

/**
 * The one warning colour (w12): every enemy warning on the ground, and nothing else, is drawn in
 * it. A hot grave-light violet, sRGB `WARN_HEX`. Its OKLCh hue (~316°) sits in the widest gap
 * the colour language leaves: about 52° from Pinned's blue and from Named's crimson, and far from
 * Fresh graves, Candlelight, UI gold, the three classes' cloth and the pale whites the hero's own
 * rings and arcs are drawn in (`warn-hue.test.ts`). A warning is this hue with a solid rim and a
 * fill closing in from the rim; the hero's own rings are pale, dashed and faint (D-019).
 */
export const WARN_HEX = '#d066f5';
/** `WARN_HEX`, linear. */
export const WARN: RGBA = hex(WARN_HEX);

/**
 * The hero's skill materials (w14), sRGB. A skill that does not apply a state is drawn in one of
 * these, never in a near-white: rust, old bone, bronze, tallow, corpse-fire, ash, iron, soot.
 * Each is muted (OKLCh chroma under 0.07) or dark, so none reads as a state hue, UI gold or the
 * warning violet, and none is the yard's cyan (`signature.test.ts`).
 */
export const TINT_HEX = {
  /** The spade's swept earth and the gravedigger's bone. */
  bone: '#c9b58f',
  /** Nails, their spikes and the Breaking Wheel's points: old iron gone to rust. */
  rust: '#8e5f4c',
  /** The passing bell and every toll: a dull bell-metal. */
  bronze: '#977a58',
  /** The choir's song: tallow light from a skull's mouth. */
  tallow: '#c9bc9e',
  /** The hearse wheel's corpse-fire: pale, but warm and never white. */
  corpse: '#d2b89a',
  /** Pallbearers, the hound: grave dust and ash. */
  ash: '#8a8378',
  /** The fence: wrought iron. */
  iron: '#5c6068',
  /** The censer's chain and smoke. */
  smoke: '#615a52',
  /** The ravens and the deathwatch swarm: soot-black. */
  soot: '#2a2622',
  /** The pit of an unmarked grave: turned earth. */
  earth: '#6b5a48',
} as const;
export type TintId = keyof typeof TINT_HEX;
/** `TINT_HEX`, linear. */
export const TINT = Object.fromEntries(
  Object.entries(TINT_HEX).map(([k, v]) => [k, hex(v)]),
) as Record<TintId, RGBA>;

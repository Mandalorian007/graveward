/**
 * The fx palette. The four state colours come from `STATE_COLOR` and are used for states only;
 * everything else fx draws is a neutral of the graveyard (bone, silver, ash, pale corpse-fire, storm
 * violet), chosen so no effect can be mistaken for a state. Pale gold is UI only (D-004).
 */
import { hex, type RGBA } from '@thunderclap-engine/engine/render';
import { ENEMY_KINDS, STATE_COLOR, type StateId } from '../rules/types';

export const STATE_IDS: readonly StateId[] = ['grave', 'pinned', 'candlelight', 'named'];

/** Linear RGBA of each state, alpha 1. */
export const STATE_RGB: Record<StateId, RGBA> = {
  grave: hex(STATE_COLOR.grave),
  pinned: hex(STATE_COLOR.pinned),
  candlelight: hex(STATE_COLOR.candlelight),
  named: hex(STATE_COLOR.named),
};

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
  /** Storm shrine lightning, raven eyes. */
  storm: hex('#c9b8ff'),
  /** Soul shards on the ground: pale blue-white, far paler than Pinned. */
  shard: hex('#e4eeff'),
  raven: hex('#15141a'),
  wax: hex('#efe6d2'),
  white: hex('#ffffff'),
} as const;

/** Rough body height (m) and foot radius per enemy kind (index into ENEMY_KINDS). */
export const KIND_HEIGHT = new Float32Array(ENEMY_KINDS.length);
export const KIND_RADIUS = new Float32Array(ENEMY_KINDS.length);
const SIZES: Record<(typeof ENEMY_KINDS)[number], [number, number]> = {
  shambler: [1.7, 0.45],
  wraith: [1.9, 0.45],
  brute: [2.4, 0.75],
  'grave-knight': [2.6, 0.7],
  'bell-eater': [5.2, 1.6],
};
for (let i = 0; i < ENEMY_KINDS.length; i++) {
  const s = SIZES[ENEMY_KINDS[i]!];
  KIND_HEIGHT[i] = s[0];
  KIND_RADIUS[i] = s[1];
}

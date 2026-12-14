/**
 * The chains: one skill leaves a state, another cashes it in. Every leaves/uses pair in the
 * pitch's first-build table has one id and one short name the UI shows the first time it fires.
 */
export type ChainId =
  | 'nailed-and-broken'
  | 'crushed-in-place'
  | 'pecked-where-they-stand'
  | 'a-light-for-the-dead'
  | 'the-graves-hold'
  | 'toll-for-the-flame'
  | 'the-bell-knows-the-name'
  | 'carried-by-candlelight'
  | 'carrion-call';

export const CHAIN_NAME: Record<ChainId, string> = {
  /** Hearse Wheel uses Pinned: heavy bonus damage, and the pin shatters. */
  'nailed-and-broken': 'Nailed and broken',
  /** Pallbearers use Pinned: the slam crushes the held for double damage. */
  'crushed-in-place': 'Crushed in place',
  /** Murder of Ravens uses Pinned: dives on the held always strike true (critical). */
  'pecked-where-they-stand': 'Pecked where they stand',
  /** Vigil Candles use Fresh graves: a candle set on a grave burns wider and longer. */
  'a-light-for-the-dead': 'A light for the dead',
  /** Grasping Plot uses Fresh graves: the plot rises from a grave, wider and stronger. */
  'the-graves-hold': 'The graves hold',
  /** Passing Bell uses Candlelight: the toll detonates every candle it reaches. */
  'toll-for-the-flame': 'Toll for the flame',
  /** Passing Bell uses Named: the toll echoes again around the Named. */
  'the-bell-knows-the-name': 'The bell knows the name',
  /** Pallbearers use Candlelight: a slam inside candlelight lands wider and harder. */
  'carried-by-candlelight': 'Carried by candlelight',
  /** Murder of Ravens uses Named: the whole flock dives the Named first, for more. */
  'carrion-call': 'Carrion call',
};

export const CHAIN_IDS = Object.keys(CHAIN_NAME) as ChainId[];

/**
 * Skill data and card copy. Seeded by the PM at M0 from the pitch's locked scope; owned by the
 * rules-build lane from wave 1 (which fills in rank lines and oath copy for every skill).
 * Leaves/uses are the pitch table verbatim (D-001): change them only through DECISIONS.md.
 */
import type { School, SkillId, StateId, Trait } from '../rules/types';

export interface SkillData {
  id: SkillId;
  name: string;
  school: School;
  traits: Trait[];
  /** One line, the pitch's description. */
  blurb: string;
  leaves: StateId[];
  uses: StateId[];
  /** Copy for ranks 2..5 (index 0 is rank 2). Empty until rules-build writes it. */
  ranks: string[];
  oath: { name: string; text: string } | null;
  awakened: { name: string; text: string; needs: import('../rules/types').KeepsakeId } | null;
  /** Union or vow: never dealt as a normal card. */
  special: 'union' | 'vow' | null;
}

export const SKILLS: Record<SkillId, SkillData> = {
  'gravediggers-arc': {
    id: 'gravediggers-arc',
    name: "Gravedigger's Arc",
    school: 'iron',
    traits: ['swing'],
    blurb: 'A wide spade swing. Everything it kills is buried, leaving a fresh grave.',
    leaves: ['grave'],
    uses: [],
    ranks: [
      '40% more damage',
      'Sweeps a full half-circle',
      '40% more damage, graves last longer',
      'A second swing behind you',
    ],
    oath: { name: 'Sexton', text: 'Fresh graves pull nearby dead toward them.' },
    awakened: {
      name: 'Six Feet Under',
      text: 'The swing opens a trench that swallows weakened enemies.',
      needs: 'whetstone',
    },
    special: null,
  },
  'coffin-nails': {
    id: 'coffin-nails',
    name: 'Coffin Nails',
    school: 'iron',
    traits: ['thrown'],
    blurb: 'A fan of long nails that pin the dead where they stand.',
    leaves: ['pinned'],
    uses: [],
    ranks: [],
    oath: null,
    awakened: null,
    special: null,
  },
  'hearse-wheel': {
    id: 'hearse-wheel',
    name: 'Hearse Wheel',
    school: 'iron',
    traits: ['thrown'],
    blurb: 'A burning wheel rolls out through the horde and comes back.',
    leaves: [],
    uses: ['pinned'],
    ranks: [],
    oath: null,
    awakened: null,
    special: null,
  },
  'vigil-candles': {
    id: 'vigil-candles',
    name: 'Vigil Candles',
    school: 'candle',
    traits: ['ground'],
    blurb: 'You leave lit candles behind you. Their light scorches the dead.',
    leaves: ['candlelight'],
    uses: ['grave'],
    ranks: [
      'Candles burn longer',
      '50% more scorch damage',
      'Two candles at a time',
      'A wider pool of light',
    ],
    oath: { name: 'Wake', text: 'Standing in candlelight heals you.' },
    awakened: {
      name: 'Thousand Lights',
      text: 'Flame arcs between candles, building walls of fire.',
      needs: 'tallow',
    },
    special: null,
  },
  'passing-bell': {
    id: 'passing-bell',
    name: 'Passing Bell',
    school: 'candle',
    traits: ['toll'],
    blurb: 'A toll that spreads outward and sets things off.',
    leaves: [],
    uses: ['candlelight', 'named'],
    ranks: [],
    oath: null,
    awakened: null,
    special: null,
  },
  'last-words': {
    id: 'last-words',
    name: 'Last Words',
    school: 'candle',
    traits: ['mark'],
    blurb: 'Carves an epitaph on the strongest enemy nearby. It is Named until it dies.',
    leaves: ['named'],
    uses: [],
    ranks: [],
    oath: null,
    awakened: null,
    special: null,
  },
  pallbearers: {
    id: 'pallbearers',
    name: 'Pallbearers',
    school: 'bone',
    traits: ['summon'],
    blurb: 'Four spirits carry a coffin around you and bring it down hard.',
    leaves: [],
    uses: ['candlelight', 'pinned'],
    ranks: [
      'The coffin slams more often',
      '50% more slam damage',
      'A second coffin',
      'A wider slam',
    ],
    oath: { name: 'Honor Guard', text: 'The bearers block enemies and their shots.' },
    awakened: {
      name: 'Procession',
      text: 'The coffins march through the horde to the nearest elite.',
      needs: 'black-ribbon',
    },
    special: null,
  },
  'grasping-plot': {
    id: 'grasping-plot',
    name: 'Grasping Plot',
    school: 'bone',
    traits: ['ground'],
    blurb: 'Hands break out of a patch of ground and hold whatever walks over it.',
    leaves: ['pinned'],
    uses: ['grave'],
    ranks: [],
    oath: null,
    awakened: null,
    special: null,
  },
  'murder-of-ravens': {
    id: 'murder-of-ravens',
    name: 'Murder of Ravens',
    school: 'bone',
    traits: ['summon'],
    blurb: 'Ravens circle overhead, then dive.',
    leaves: [],
    uses: ['named', 'pinned'],
    ranks: [],
    oath: null,
    awakened: null,
    special: null,
  },
  'funeral-march': {
    id: 'funeral-march',
    name: 'Funeral March',
    school: 'bone',
    traits: ['summon', 'toll'],
    blurb: 'The coffin carries the bell. Every slam tolls.',
    leaves: [],
    uses: ['candlelight', 'pinned', 'named'],
    ranks: [],
    oath: null,
    awakened: null,
    special: 'union',
  },
  'ossuary-choir': {
    id: 'ossuary-choir',
    name: 'Ossuary Choir',
    school: 'bone',
    traits: ['summon'],
    blurb: 'Skeletal choristers who repeat your Candle skills.',
    leaves: [],
    uses: [],
    ranks: [],
    oath: null,
    awakened: null,
    special: 'vow',
  },
};

/** The nine skills that can be dealt as cards in the first build. */
export const DEALT_SKILLS: readonly SkillId[] = [
  'gravediggers-arc',
  'coffin-nails',
  'hearse-wheel',
  'vigil-candles',
  'passing-bell',
  'last-words',
  'pallbearers',
  'grasping-plot',
  'murder-of-ravens',
];

export const STATE_NAME: Record<StateId, string> = {
  grave: 'Fresh graves',
  pinned: 'Pinned',
  candlelight: 'Candlelight',
  named: 'Named',
};

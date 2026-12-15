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
  /**
   * What this skill does with each state it uses: one short sentence per state in `uses`. Card
   * copy (the gold chain line) and the sim's chain behaviour both come from these lines, so the
   * numbers here are the rules (rules/promise.test.ts holds the sim to them).
   */
  useText: Partial<Record<StateId, string>>;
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
      '40% more damage, and graves last longer',
      'A second swing behind you',
    ],
    oath: { name: 'Sexton', text: 'Fresh graves pull nearby dead toward them.' },
    awakened: {
      name: 'Six Feet Under',
      text: 'The swing opens a trench that swallows weakened enemies.',
      needs: 'whetstone',
    },
    special: null,
    useText: {},
  },
  'coffin-nails': {
    id: 'coffin-nails',
    name: 'Coffin Nails',
    school: 'iron',
    traits: ['thrown'],
    blurb: 'A fan of long nails that pin the dead where they stand.',
    leaves: ['pinned'],
    uses: [],
    ranks: [
      '40% more damage',
      'Five nails in the fan instead of three',
      '40% more damage, and pins hold a second longer',
      'Nails pass through the first enemy and pin the one behind it too',
    ],
    oath: {
      name: 'Nailed Shut',
      text: 'A pinned enemy that dies bursts into three nails that pin its neighbours.',
    },
    awakened: {
      name: 'Crown of Nails',
      text: 'Nails fly out in a full ring around you, and every one pins.',
      needs: 'spare-nails',
    },
    special: null,
    useText: {},
  },
  'hearse-wheel': {
    id: 'hearse-wheel',
    name: 'Hearse Wheel',
    school: 'iron',
    traits: ['thrown'],
    blurb: 'A burning wheel rolls out through the horde and comes back.',
    leaves: [],
    uses: ['pinned'],
    ranks: [
      '40% more damage',
      'A second wheel, rolling the other way',
      '40% more damage, and the wheel rolls 50% farther',
      'Wheels are 50% bigger',
    ],
    oath: {
      name: 'Last Ride',
      text: 'On the way back, the wheel leaps from pinned enemy to pinned enemy, up to six times.',
    },
    awakened: {
      name: 'Runaway',
      text: 'The wheel never comes back: it rolls on through the yard, glancing off the fence, for four seconds.',
      needs: 'spare-nails',
    },
    special: null,
    useText: {
      pinned: 'The wheel hits the Pinned three times as hard and breaks the pin.',
    },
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
    useText: {
      grave: 'A candle lights itself on every fresh grave you pass.',
    },
  },
  'passing-bell': {
    id: 'passing-bell',
    name: 'Passing Bell',
    school: 'candle',
    traits: ['toll'],
    blurb: 'A toll that spreads outward and sets things off.',
    leaves: [],
    uses: ['candlelight', 'named'],
    ranks: [
      '40% more damage',
      'The toll spreads 50% farther',
      '40% more damage, and the toll stuns the dead for half a second',
      'The toll knocks the dead back three steps',
    ],
    oath: {
      name: 'Death Knell',
      text: 'Any enemy under 15% life when the toll reaches it dies outright. Elites and the Bell-Eater take a heavy blow instead.',
    },
    awakened: {
      name: 'Vespers',
      text: 'Where the toll stops spreading, it lights three candles.',
      needs: 'tallow',
    },
    special: null,
    useText: {
      candlelight: 'The toll makes candlelight flare, scorching everything in it.',
      named: 'The toll rings again from where the Named stands.',
    },
  },
  'last-words': {
    id: 'last-words',
    name: 'Last Words',
    school: 'candle',
    traits: ['mark'],
    blurb:
      'Carves an epitaph on the strongest enemy nearby. That enemy is Named until it dies, and takes 25% more damage.',
    leaves: ['named'],
    uses: [],
    ranks: [
      '50% more carving damage',
      'Two enemies are Named at once',
      'The Named take 50% more damage from everything, up from 25%',
      'When the Named dies, the name passes to the strongest enemy near it',
    ],
    oath: {
      name: 'Here Lies',
      text: 'When the Named dies it bursts, hitting everything near it for a quarter of its full life. Elites and the Bell-Eater take a heavy blow instead.',
    },
    awakened: {
      name: 'Roll Call',
      text: 'Three enemies are Named at once, and each carve cuts all of them.',
      needs: 'whetstone',
    },
    special: null,
    useText: {},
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
    useText: {
      candlelight: 'The coffin slams twice as hard in candlelight.',
      pinned: 'The coffin crushes the Pinned for three times the damage.',
    },
  },
  'grasping-plot': {
    id: 'grasping-plot',
    name: 'Grasping Plot',
    school: 'bone',
    traits: ['ground'],
    blurb: 'Hands break out of a patch of ground and hold whatever walks over it.',
    leaves: ['pinned'],
    uses: ['grave'],
    ranks: [
      '40% more damage',
      'Two plots open at a time',
      '40% more damage, and plots stay open two seconds longer',
      'Plots are 50% wider',
    ],
    oath: { name: "Potter's Field", text: 'Anything that dies on a plot leaves a fresh grave.' },
    awakened: {
      name: 'Hungry Earth',
      text: 'Plots crawl after the thickest crowd until they close.',
      needs: 'tallow',
    },
    special: null,
    useText: {
      grave: 'Plots rise from fresh graves, twice as wide.',
    },
  },
  'murder-of-ravens': {
    id: 'murder-of-ravens',
    name: 'Murder of Ravens',
    school: 'bone',
    traits: ['summon'],
    blurb: 'Ravens circle overhead, then dive.',
    leaves: [],
    uses: ['named', 'pinned'],
    ranks: [
      '40% more damage',
      'Two more ravens join the flock',
      '40% more damage, and dives on the Pinned hit three times as hard, up from twice',
      'Each dive also hits a second enemy close by',
    ],
    oath: {
      name: 'Unkindness',
      text: 'The flock leaves you and circles the Named, diving at it without pause until it dies.',
    },
    awakened: {
      name: 'Feast',
      text: 'Each kill by the flock calls another raven for eight seconds, up to twelve.',
      needs: 'black-ribbon',
    },
    special: null,
    useText: {
      named: 'The ravens dive at the Named first.',
      pinned: 'The ravens hit the Pinned twice as hard.',
    },
  },
  'fence-line': {
    id: 'fence-line',
    name: 'Fence Line',
    school: 'iron',
    traits: ['ground'],
    blurb:
      'A row of iron pickets bursts from the ground. It pins the dead it spears, and the rest cannot cross it.',
    leaves: ['pinned'],
    uses: [],
    ranks: [
      '40% more damage',
      'Eleven pickets in the row instead of seven',
      '40% more damage, and the fence stands 2 seconds longer',
      'A second row bursts up behind the first',
    ],
    oath: {
      name: 'No Trespass',
      text: 'The dead that walk into a standing fence are speared on it: hurt, and Pinned.',
    },
    awakened: {
      name: 'Driven Deep',
      text: 'Each second a row stands, its pickets drive up again and spear what is on them.',
      needs: 'tallow',
    },
    special: null,
    useText: {},
  },
  censer: {
    id: 'censer',
    name: 'Censer',
    school: 'candle',
    traits: ['swing'],
    blurb:
      'A censer swings round you on its chain, trailing smoke. The dead in the smoke move at half speed.',
    leaves: [],
    uses: ['candlelight'],
    ranks: [
      '40% more damage',
      'A second censer swings opposite the first',
      '40% more damage, and the smoke hangs twice as long',
      'The chain lets out: the censers swing 50% wider',
    ],
    oath: {
      name: 'Ashes to Ashes',
      text: 'Anything that dies in the smoke bursts into a cloud of it.',
    },
    awakened: {
      name: 'Live Coals',
      text: 'Each turn, the censer flings a coal into the thickest crowd. It bursts into smoke.',
      needs: 'whetstone',
    },
    special: null,
    useText: {
      candlelight: 'The smoke catches fire in candlelight and burns the dead inside it.',
    },
  },
  'restless-hound': {
    id: 'restless-hound',
    name: 'Restless Hound',
    school: 'bone',
    traits: ['summon'],
    blurb: 'A bone hound guards your feet and drags the dead to you. It fetches soul shards too.',
    leaves: [],
    uses: ['grave', 'named'],
    ranks: [
      '40% more damage',
      'A second hound',
      '40% more damage, and the hound bites again as it lets go',
      'Each hound drags two more of the dead along with its prey',
    ],
    oath: {
      name: 'Marrow Pack',
      text: 'Whatever a hound kills gets up as one more hound for a single hunt.',
    },
    awakened: {
      name: 'Wild Hunt',
      text: 'The hounds stop dragging. Each hunt, a hound runs down eight of the dead in turn.',
      needs: 'black-ribbon',
    },
    special: null,
    useText: {
      grave: 'One more hound claws out of a fresh grave near you for each hunt.',
      named: 'The hound goes for the Named first and bites them twice as hard.',
    },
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
    useText: {
      candlelight: 'The coffin slams twice as hard in candlelight, and the toll makes it flare.',
      pinned: 'The coffin crushes the Pinned for three times the damage.',
      named: 'The toll rings again from where the Named stands.',
    },
  },
  'ossuary-choir': {
    id: 'ossuary-choir',
    name: 'Ossuary Choir',
    school: 'bone',
    traits: ['summon'],
    blurb:
      'Two skeletal choristers stand behind you. Each repeats your Candle skills a beat later, at half strength.',
    leaves: [],
    uses: [],
    ranks: [
      'The choir repeats at 75% strength, up from 50%',
      'A third chorister',
      'The choir repeats at full strength',
      'A fourth chorister',
    ],
    oath: null,
    awakened: null,
    special: 'vow',
    useText: {},
  },
  'carrion-verdict': {
    id: 'carrion-verdict',
    name: 'Carrion Verdict',
    school: 'bone',
    traits: ['summon', 'mark'],
    blurb:
      'The flock carries the name. All the ravens fall on the Named at once, then name the next.',
    leaves: ['named'],
    uses: ['named', 'pinned'],
    ranks: [],
    oath: null,
    awakened: null,
    special: 'union',
    useText: {
      named:
        'The whole flock dives at the Named together. When it dies, the next is Named at once.',
      pinned: 'The ravens hit the Pinned three times as hard.',
    },
  },
  'breaking-wheel': {
    id: 'breaking-wheel',
    name: 'Breaking Wheel',
    school: 'iron',
    traits: ['thrown'],
    blurb:
      'A wheel studded with coffin nails. It flings nails as it rolls out, then rolls back over what it pinned.',
    leaves: ['pinned'],
    uses: ['pinned'],
    ranks: [],
    oath: null,
    awakened: null,
    special: 'union',
    useText: {
      pinned: 'On the way back the wheel hits the Pinned three times as hard and breaks the pin.',
    },
  },
  'unmarked-grave': {
    id: 'unmarked-grave',
    name: 'Unmarked Grave',
    school: 'bone',
    traits: ['ground'],
    blurb:
      'A pit opens under the thickest part of the horde, drags the dead in and swallows the weak.',
    leaves: [],
    uses: [],
    ranks: [
      'The pit opens more often',
      'The pit is 30% wider',
      'The pit swallows anything under half its life, up from a third',
      'Two pits open at once',
    ],
    oath: null,
    awakened: null,
    special: 'vow',
    useText: {},
  },
  deathwatch: {
    id: 'deathwatch',
    name: 'Deathwatch',
    school: 'candle',
    traits: ['summon'],
    blurb:
      'A swarm of beetles hunts the nearest elite. The weaker it gets, the faster they tick and bite.',
    leaves: [],
    uses: [],
    ranks: [
      '40% more damage',
      'A second swarm, for the next elite or the crowd',
      '40% more damage',
      'The swarm bites twice as fast when the elite is below half life',
    ],
    oath: null,
    awakened: null,
    special: 'vow',
    useText: {},
  },
};

/** The skills that can be dealt as cards: the first build's nine, then wave 4's three. */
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
  'fence-line',
  'censer',
  'restless-hound',
];

export const STATE_NAME: Record<StateId, string> = {
  grave: 'Fresh graves',
  pinned: 'Pinned',
  candlelight: 'Candlelight',
  named: 'Named',
};

/** Skills dealt by a reliquary (union) or unlocked mid-night (vow), never by the normal pool. */
export const SPECIAL_SKILLS: readonly SkillId[] = [
  'funeral-march',
  'ossuary-choir',
  'carrion-verdict',
  'breaking-wheel',
  'unmarked-grave',
  'deathwatch',
];

/** The vows, in the order they are offered when more than one is earned. */
export const VOWS: readonly SkillId[] = ['ossuary-choir', 'unmarked-grave', 'deathwatch'];

/** True for a vow: it sits in its own slot, never one of the six. */
export function isVowSkill(id: SkillId): boolean {
  return SKILLS[id].special === 'vow';
}

/** What earns each vow, in plain words (the card kicker and the HUD line). */
export const VOW_DEED: Partial<Record<SkillId, string>> = {
  'ossuary-choir': 'Two Bone skills at rank 6',
  'unmarked-grave': 'Three open graves sealed',
  deathwatch: '90 s in candlelight with the dead close',
};

/** The two skills a union is made from (both at rank 6). The union takes the earlier slot. */
export const UNION_PARTS: Partial<Record<SkillId, readonly [SkillId, SkillId]>> = {
  'funeral-march': ['passing-bell', 'pallbearers'],
  'carrion-verdict': ['last-words', 'murder-of-ravens'],
  'breaking-wheel': ['coffin-nails', 'hearse-wheel'],
};

/** The union a dealt skill is part of, or null. */
export function unionOf(id: SkillId): SkillId | null {
  for (const [u, parts] of Object.entries(UNION_PARTS)) {
    if (parts?.includes(id)) return u as SkillId;
  }
  return null;
}

/**
 * The top rank a skill can reach through cards: 6 (the Oath) when it has one, otherwise 5.
 * A union arrives at 6 already. Past the top rank only endless ranks remain.
 */
export function maxRank(id: SkillId): number {
  if (SKILLS[id].special === 'union') return 6;
  return SKILLS[id].oath ? 6 : 5;
}

/** The chains: a state, and the skill that cashes it in (nine in the first build, three more in wave 4). */
export type ChainId =
  | 'nailed-and-broken'
  | 'crushed-in-place'
  | 'pecked-where-they-stand'
  | 'a-light-for-the-dead'
  | 'the-graves-hold'
  | 'toll-for-the-flame'
  | 'the-bell-knows-the-name'
  | 'carried-by-candlelight'
  | 'carrion-call'
  | 'smoke-and-flame'
  | 'up-from-the-grave'
  | 'run-to-ground';

export interface ChainData {
  id: ChainId;
  /** The short name the UI shows the first time the chain fires. */
  name: string;
  /** The state that is cashed in, and the dealt skill that uses it. */
  state: StateId;
  to: SkillId;
}

/**
 * The one table of chains. What each chain does is the using skill's `useText` for that state;
 * the skills that can leave the state are every skill whose `leaves` has it. The sim's `chain`
 * events carry these ids and names (rules/world.ts reads this table and nothing else).
 * Funeral March cashes in the same chains as the two skills it is made from.
 */
export const CHAINS: readonly ChainData[] = [
  { id: 'nailed-and-broken', name: 'Nailed and broken', state: 'pinned', to: 'hearse-wheel' },
  { id: 'crushed-in-place', name: 'Crushed in place', state: 'pinned', to: 'pallbearers' },
  {
    id: 'pecked-where-they-stand',
    name: 'Pecked where they stand',
    state: 'pinned',
    to: 'murder-of-ravens',
  },
  { id: 'a-light-for-the-dead', name: 'A light for the dead', state: 'grave', to: 'vigil-candles' },
  { id: 'the-graves-hold', name: 'The graves hold', state: 'grave', to: 'grasping-plot' },
  {
    id: 'toll-for-the-flame',
    name: 'Toll for the flame',
    state: 'candlelight',
    to: 'passing-bell',
  },
  {
    id: 'the-bell-knows-the-name',
    name: 'The bell knows the name',
    state: 'named',
    to: 'passing-bell',
  },
  {
    id: 'carried-by-candlelight',
    name: 'Carried by candlelight',
    state: 'candlelight',
    to: 'pallbearers',
  },
  { id: 'carrion-call', name: 'Carrion call', state: 'named', to: 'murder-of-ravens' },
  { id: 'smoke-and-flame', name: 'Smoke and flame', state: 'candlelight', to: 'censer' },
  { id: 'up-from-the-grave', name: 'Up from the grave', state: 'grave', to: 'restless-hound' },
  { id: 'run-to-ground', name: 'Run to ground', state: 'named', to: 'restless-hound' },
];

export const CHAIN_IDS: readonly ChainId[] = CHAINS.map((c) => c.id);

/** The chain a dealt skill fires when it uses a state, or null when it does not use it. */
export function chainFor(state: StateId, to: SkillId): ChainData | null {
  for (const c of CHAINS) if (c.state === state && c.to === to) return c;
  return null;
}

/** One link between two skills: `from` leaves `state`, `to` uses it. */
export interface ChainLink {
  from: SkillId;
  to: SkillId;
  state: StateId;
}

/**
 * Every chain between two different skills, in both directions, in state order. Empty when they
 * do not chain. Pure data from the leaves/uses table.
 */
export function chainLinks(a: SkillId, b: SkillId): ChainLink[] {
  const out: ChainLink[] = [];
  if (a === b) return out;
  const A = SKILLS[a];
  const B = SKILLS[b];
  for (const st of A.leaves) if (B.uses.includes(st)) out.push({ from: a, to: b, state: st });
  for (const st of B.leaves) if (A.uses.includes(st)) out.push({ from: b, to: a, state: st });
  return out;
}

/** True when the two skills chain in either direction. */
export function chains(a: SkillId, b: SkillId): boolean {
  return chainLinks(a, b).length > 0;
}

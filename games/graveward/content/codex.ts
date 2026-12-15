/**
 * The codex: the words the book says about the dead, and the names of its pages. Data only.
 * No numbers here: how fast a thing is and how hard it hits are read from the rules by the UI
 * (`ui/codex-model.ts`), so the book cannot disagree with the night.
 */
import type { EnemyKind, HurtAttack, StateId, Telegraph } from '../rules/types';

export interface DeadLore {
  /** What sort of thing it is, above the name. */
  rank: string;
  /** One grim line. */
  lore: string;
  /** What it does, in plain words. */
  does: string;
  /** How it hurts you. */
  hurts: string;
  /** How to handle it. */
  handle: string;
  /**
   * How the four states work on it, beyond what they do to everything (the yard page of each
   * says that). The codex adds the numbers (how long a pin holds it) from the rules.
   */
  marks: Partial<Record<StateId, string>>;
}

export const DEAD_LORE: Record<EnemyKind, DeadLore> = {
  shambler: {
    rank: 'The common dead',
    lore: 'Whoever they were, the ground did not keep them. There are always more.',
    does: 'Climbs out of the earth and walks straight at you. One is nothing. They come in hundreds.',
    hurts:
      'By touch. Each one that reaches you bites a little, again and again. Later in the night the buried dead also reach up through the ground under you.',
    handle:
      'Keep moving so they bunch up behind you, then lead them through whatever your skills leave on the ground.',
    marks: {
      pinned: 'Pinned, it cannot bite.',
      named: 'Rarely worth a name: there are always more.',
    },
  },
  wraith: {
    rank: 'The common dead',
    lore: 'A shroud with the grief still in it. It never learned to wait.',
    does: 'Thin and quick. It slips through the press of the others and is on you first. It stops, shows a lane on the ground, and lunges down it.',
    hurts:
      'By touch, lightly. The lunge hits far harder. At first it only lunges at you when you stand still. Later it lunges at anyone, and aims where you are walking to.',
    handle:
      'It dies to almost anything. When a lane is drawn on the ground, step sideways out of it: running straight away is the one thing that fails.',
    marks: {
      pinned: 'Pinned, it can neither bite nor lunge.',
    },
  },
  brute: {
    rank: 'The common dead',
    lore: 'Buried deep and in a hurry, under more stones than most. It took its time coming up.',
    does: 'Slow, broad and hard to put down. It shoves the smaller dead aside and shrugs off a nail sooner than they do. Later in the night it throws headstones at you from across the yard.',
    hurts:
      'By touch, and each blow is heavy and pushes you. A thrown headstone hits harder still. Where one will land is drawn on the ground first.',
    handle:
      'You can out-walk it. Do not let it wall you in while the quick ones close. Wear it down as you circle.',
    marks: {
      pinned: 'Pinned, it cannot bite, but its arms are free: it still throws.',
    },
  },
  'grave-knight': {
    rank: 'Elite',
    lore: 'He kept this yard once, as you do now. He was not let go either.',
    does: 'Walks you down, plants his feet and draws a wide arc on the ground. A moment later the blade comes through all of it. Keep your distance and he marks a lane to you and drives down it.',
    hurts:
      'The cleave lands on everything still inside the arc, and throws you back. The lunge hits whatever stands in its lane.',
    handle:
      'He stands still while he winds up. When the arc is drawn, walk out of it or behind him. When a lane is drawn, step sideways. He leaves a reliquary when he falls.',
    marks: {
      pinned:
        'Pinned, he cannot start a cleave or a lunge, and a lunge he is winding up is broken off.',
      named: 'Worth naming: the Named take more from everything, and he takes a long time to fall.',
      grave: 'A trench will not swallow him.',
    },
  },
  'bell-eater': {
    rank: 'The last of the night',
    lore: 'It swallowed the chapel bell so that dawn could not be rung. You can hear it in there.',
    does: 'Rises at dawn. It slams the ground, charges in a straight line and tolls a slow ring outward. Badly hurt, it calls up a ring of the dead and slams again and again.',
    hurts: 'Slam, charge and toll. Each is drawn on the ground before it lands.',
    handle:
      'Read the ground and step out of every shape. The toll stops: walk out past its edge. Kill it and the dawn bell rings.',
    marks: {
      pinned: 'Pins barely slow it, and it attacks through them.',
      named: 'The Named take more, but its hide lets only so much through each second.',
    },
  },
};

/** For a kind the book has no page for yet. */
export const UNKNOWN_DEAD: DeadLore = {
  rank: 'The dead',
  lore: 'The book has no words for this one yet.',
  does: 'It rises, and it comes for you.',
  hurts: 'By touch.',
  handle: 'Keep moving.',
  marks: {},
};

export function deadLore(kind: EnemyKind): DeadLore {
  return DEAD_LORE[kind] ?? UNKNOWN_DEAD;
}

/** The words for one kind of blow: one, many, and the short word under a hurt number. */
export interface AttackWords {
  one: string;
  many: string;
  /** Under the hurt number in the night ('' for a plain touch, which needs no name). */
  short: string;
}

/**
 * Every kind of blow that can hurt you (`HurtAttack`), as the report, the death line, the hurt
 * numbers and the codex say it. One table, so the four cannot disagree.
 */
export const ATTACK_WORDS: Record<HurtAttack, AttackWords> = {
  touch: { one: 'touch', many: 'touches', short: '' },
  cleave: { one: 'cleave', many: 'cleaves', short: 'Cleave' },
  slam: { one: 'slam', many: 'slams', short: 'Slam' },
  charge: { one: 'charge', many: 'charges', short: 'Charge' },
  toll: { one: 'toll', many: 'tolls', short: 'Toll' },
  stone: { one: 'thrown headstone', many: 'thrown headstones', short: 'Headstone' },
  earth: { one: 'hand from the earth', many: 'hands from the earth', short: 'Hands' },
};

/** Where one kind's blow has its own name: a wraith or a knight running at you is a lunge. */
const LUNGE: AttackWords = { one: 'lunge', many: 'lunges', short: 'Lunge' };
export const ATTACK_WORDS_BY: Partial<Record<EnemyKind, Partial<Record<HurtAttack, AttackWords>>>> =
  {
    wraith: { charge: LUNGE },
    'grave-knight': { charge: LUNGE },
  };

/** The words for a blow of `attack` by `by`. */
export function attackWords(by: EnemyKind, attack: HurtAttack): AttackWords {
  return ATTACK_WORDS_BY[by]?.[attack] ?? ATTACK_WORDS[attack];
}

/** One of the ways a kind of the dead hurts you, for its page in the book. */
export interface DeadAttack {
  attack: HurtAttack;
  /** How it is warned of, in a few words ('' when it is not: a touch is just a touch). */
  warn: string;
}

/**
 * Every way each kind hurts you, in the order the book lists them. A blow from the yard itself
 * (the hands from the earth) is listed under the kind the rules charge it to, the shambler.
 */
export const DEAD_ATTACKS: Record<EnemyKind, readonly DeadAttack[]> = {
  shambler: [
    { attack: 'touch', warn: '' },
    { attack: 'earth', warn: 'A ring on the ground first' },
  ],
  wraith: [
    { attack: 'touch', warn: '' },
    { attack: 'charge', warn: 'A lane on the ground first' },
  ],
  brute: [
    { attack: 'touch', warn: '' },
    { attack: 'stone', warn: 'A circle where it lands first' },
  ],
  'grave-knight': [
    { attack: 'cleave', warn: 'A wide arc on the ground first' },
    { attack: 'charge', warn: 'A lane on the ground first' },
  ],
  'bell-eater': [
    { attack: 'slam', warn: 'A circle on the ground first' },
    { attack: 'charge', warn: 'A long lane on the ground first' },
    { attack: 'toll', warn: 'A ring that grows, then stops' },
  ],
};

/** Every shape the ground shows before something lands (`Telegraph.kind`), in plain words. */
export const GROUND_SIGNS: Record<Telegraph['kind'], string> = {
  cleave: 'A wide arc in front of a Grave Knight: his blade comes through all of it.',
  charge:
    'A lane from one of the dead to you: a wraith, a knight or the Bell-Eater is about to run down it.',
  slam: 'A circle around you: the Bell-Eater is about to bring its fists down there.',
  toll: 'A ring around the Bell-Eater that grows outward and stops at its edge.',
  stone: 'A circle where a thrown headstone will land, with the Brute that threw it.',
  earth: 'A ring on bare ground: hands of the buried dead come up through it.',
  rise: 'Only with the Veiled Helm: where an elite is about to climb out.',
};

/** The short name of each warning shape, for the codex's list of them. */
export const SIGN_NAME: Record<Telegraph['kind'], string> = {
  cleave: 'Wide arc',
  charge: 'Lane',
  slam: 'Circle on you',
  toll: 'Growing ring',
  stone: 'Landing circle',
  earth: 'Ring on the ground',
  rise: 'Rising mark',
};

/** The opening words of the codex page on warnings. */
export const SIGNS_INTRO =
  'Every heavy blow is drawn on the ground before it lands. Read the shape, then step out of it.';

/** Harm that does not wait for the crowd. `rate` is its column in the night table. */
export interface HazardLore {
  id: 'stone' | 'earth';
  attack: HurtAttack;
  rate: 'stones' | 'earth';
  name: string;
  does: string;
  handle: string;
}

export const HAZARDS: readonly HazardLore[] = [
  {
    id: 'stone',
    attack: 'stone',
    rate: 'stones',
    name: 'Thrown headstones',
    does: 'A Brute in sight wrenches up a headstone and throws it at where you will be. Whoever is still in the circle when it lands is hurt and knocked back.',
    handle:
      'The circle is drawn the moment it is thrown. Turn, or stop: it aims ahead of your walk. Pinning a Brute does not stop its arms.',
  },
  {
    id: 'earth',
    attack: 'earth',
    rate: 'earth',
    name: 'Hands from the earth',
    does: 'The yard itself turns on you. A ring opens on the ground near you, then hands of the buried dead come up through it, hurt you and hold you fast for a moment.',
    handle:
      'Step off the ring before the hands come up. Later the rings open in rows across your way: go round the end.',
  },
];

/** What each state is, at length, for its page under "The yard". */
export const STATE_LORE: Record<StateId, string> = {
  grave:
    'A fresh grave is open earth where one of the dead was put back. It lasts a while, then fills in.',
  pinned:
    'A Pinned enemy is held where it stands. It cannot walk, and the common dead cannot bite while they are held. Big ones break free sooner.',
  candlelight:
    'Candlelight is lit ground. Skills that use it hit harder, or set fire, where the dead stand in it.',
  named: 'A Named enemy wears a crimson mark. The Named take more damage from everything you do.',
};

/** Places in the yard, by id. Number-free: the codex adds the numbers from the rules. */
export type PlaceId = 'font' | 'pyre' | 'storm' | 'open-grave' | 'reliquary' | 'gate';

export const PLACES: Record<PlaceId, { name: string; does: string }> = {
  font: {
    name: 'Font',
    does: 'A stone basin of still water. Step up to it when you are hurt and it heals you.',
  },
  pyre: {
    name: 'Pyre',
    does: 'A heap of old wood. Step up to it while an elite is near and it burns a beam into that elite.',
  },
  storm: {
    name: 'Storm shrine',
    does: 'A standing stone with the sky caught in it. Step up to it and it throws lightning at the dead around you for a while.',
  },
  'open-grave': {
    name: 'Open graves',
    does: 'Graves that will not stay shut. The dead keep climbing out of one until you stand on it long enough to seal it.',
  },
  reliquary: {
    name: 'Reliquary',
    does: 'A casket a Grave Knight leaves when he falls. Choose one of the gear inside to wear; the piece it replaces is salvaged for a reroll. When two skills that make a union both hold their Oath, a reliquary brings the union too.',
  },
  gate: {
    name: 'The gate at dawn',
    does: 'Kill the Bell-Eater and the night is won: leave with what you earned, or stay for more. If you stay, the gate opens again later.',
  },
};

export type CodexSection = 'dead' | 'skills' | 'things' | 'yard' | 'records';

export const CODEX_SECTIONS: readonly { id: CodexSection; name: string; blurb: string }[] = [
  { id: 'dead', name: 'The dead', blurb: 'Everything that has climbed out of the ground at you.' },
  { id: 'skills', name: 'Skills', blurb: 'What you carry, and what each one leaves and uses.' },
  {
    id: 'things',
    name: 'Finds',
    blurb:
      'Chains, keepsakes, gear, rites, unions and vows. Each is written in when a night first shows it to you.',
  },
  {
    id: 'yard',
    name: 'The yard',
    blurb: 'The four marks, the dangers, the places, who walks the night and how to play it.',
  },
  { id: 'records', name: 'Records', blurb: 'What your nights add up to.' },
];

export const CODEX_COPY = {
  title: 'Codex',
  unmet: 'Not yet met',
  unmetDead: 'Something you have not faced. It is written in when it first stands near you.',
  unseen: 'Not yet found',
  /** Why an unseen entry of each sort is blank, and how it gets filled. */
  unseenHow: {
    chain:
      'One skill leaves a state and another uses it. The first time this one fires, it is written here.',
    keepsake:
      'Keepsakes are dealt as cards when you level. This one has not been dealt to you yet.',
    gear: 'Gear lies in the reliquaries that elites leave. This piece has not turned up yet.',
    rite: 'Rites are sworn at dusk. This one has not been offered yet.',
    union: 'A union joins two skills that have both taken their Oath. A reliquary brings it.',
    vow: 'A vow is offered once two Bone skills have taken their Oath. You have not been offered this one.',
    awakened: 'Hidden until a night offers it to you.',
  },
  empty: 'No nights yet. The book is written as you play.',
} as const;

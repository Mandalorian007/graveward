/**
 * The codex: the words the book says about the dead, and the names of its pages. Data only.
 * No numbers here: how fast a thing is and how hard it hits are read from the rules by the UI
 * (`ui/codex-model.ts`), so the book cannot disagree with the night.
 */
import type { EnemyKind } from '../rules/types';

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
}

export const DEAD_LORE: Partial<Record<EnemyKind, DeadLore>> = {
  shambler: {
    rank: 'The common dead',
    lore: 'Whoever they were, the ground did not keep them. There are always more.',
    does: 'Climbs out of the earth and walks straight at you. One is nothing. They come in hundreds.',
    hurts:
      'By touch. Each one that reaches you bites a little, again and again. From about six minutes in, hands of the buried dead come up from the earth, in a circle drawn on the ground first.',
    handle:
      'Keep moving so they bunch up behind you, then lead them through whatever your skills leave on the ground.',
  },
  wraith: {
    rank: 'The common dead',
    lore: 'A shroud with the grief still in it. It never learned to wait.',
    does: 'Thin and quick. It slips through the press of the others and is on you first. Late in the night it stops, shows a lane on the ground, and lunges down it.',
    hurts: 'By touch, lightly. The lunge hits far harder.',
    handle:
      'It dies to almost anything. When a lane is drawn on the ground, step sideways out of it: running straight away is the one thing that fails.',
  },
  brute: {
    rank: 'The common dead',
    lore: 'Buried deep and in a hurry, under more stones than most. It took its time coming up.',
    does: 'Slow, broad and hard to put down. It shoves the smaller dead aside and shrugs off a nail sooner than they do.',
    hurts:
      'By touch, and each blow is heavy. From about five minutes in, it throws headstones. Where one will land is drawn on the ground first.',
    handle:
      'You can out-walk it. Do not let it wall you in while the quick ones close. Wear it down as you circle.',
  },
  'grave-knight': {
    rank: 'Elite',
    lore: 'He kept this yard once, as you do now. He was not let go either.',
    does: 'Walks you down, plants his feet and draws a wide arc on the ground. A moment later the blade comes through all of it.',
    hurts:
      'The cleave. It lands on everything still inside the arc, and throws you back. It also lunges down a lane marked on the ground.',
    handle:
      'He stands still while he winds up. When the arc is drawn, walk out of it or behind him. He leaves a reliquary when he falls.',
  },
  'bell-eater': {
    rank: 'The last of the night',
    lore: 'It swallowed the chapel bell so that dawn could not be rung. You can hear it in there.',
    does: 'Rises when the night is nearly done. It slams the ground, charges in a straight line and tolls a slow ring outward. Under half its life it calls up the dead and slams three times running.',
    hurts: 'Slam, charge and toll. Each is drawn on the ground before it lands.',
    handle:
      'Read the ground and step out of every shape. The toll stops: walk out past its edge. Kill it and the dawn bell rings.',
  },
};

/** For a kind the book has no page for yet. */
export const UNKNOWN_DEAD: DeadLore = {
  rank: 'The dead',
  lore: 'The book has no words for this one yet.',
  does: 'It rises, and it comes for you.',
  hurts: 'By touch.',
  handle: 'Keep moving.',
};

export function deadLore(kind: EnemyKind): DeadLore {
  return DEAD_LORE[kind] ?? UNKNOWN_DEAD;
}

export type CodexSection = 'dead' | 'skills' | 'things' | 'records';

export const CODEX_SECTIONS: readonly { id: CodexSection; name: string; blurb: string }[] = [
  { id: 'dead', name: 'The dead', blurb: 'Everything that has climbed out of the ground at you.' },
  { id: 'skills', name: 'Skills', blurb: 'What you carry, and what each one leaves and uses.' },
  {
    id: 'things',
    name: 'Finds',
    blurb:
      'Chains, keepsakes, gear, rites, unions and vows. Each is written in when a night first shows it to you.',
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

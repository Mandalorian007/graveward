/**
 * STOP-GAP, deleted at integration. A stand-in for the rules-build modules the hud lane reads:
 *
 *   content/cards.ts      cardText, unionText, CardText
 *   content/keepsakes.ts  KEEPSAKES, KEEPSAKE_MAX_RANK
 *   content/gear.ts       GEAR
 *   content/rites.ts      RITES
 *   content/skills.ts     UNION_PARTS, maxRank
 *   rules/build           canBanish
 *
 * Every export here has the same name, signature and return shape as the real one, and the words
 * are the rules-build words, so `ui/copy.ts` swaps its one import block and this file goes.
 * Nothing else in `ui/` may import this file.
 */
import { SKILLS } from '../content/skills';
import type {
  BuildState,
  Card,
  GearSlot,
  KeepsakeId,
  RiteId,
  SkillId,
  StateId,
  Trait,
} from '../rules/types';

// ------------------------------------------------------------ content/keepsakes

export const KEEPSAKE_MAX_RANK = 3;

export const KEEPSAKES: Record<
  KeepsakeId,
  { id: KeepsakeId; name: string; blurb: string; traits: Trait[]; ranks: [string, string, string] }
> = {
  whetstone: {
    id: 'whetstone',
    name: 'Whetstone',
    blurb: 'Blades and swings hit harder.',
    traits: ['swing', 'mark'],
    ranks: [
      'Swings deal 25% more damage. Carvings deal 15% more.',
      'Swings deal 50% more damage. Carvings deal 30% more.',
      'Swings deal 75% more damage. Carvings deal 45% more.',
    ],
  },
  'spare-nails': {
    id: 'spare-nails',
    name: 'Spare Nails',
    blurb: 'One more projectile on everything thrown.',
    traits: ['thrown'],
    ranks: [
      'One more projectile on everything thrown.',
      'Two more projectiles on everything thrown.',
      'Three more projectiles on everything thrown.',
    ],
  },
  tallow: {
    id: 'tallow',
    name: 'Tallow',
    blurb: 'Anything left on the ground lasts longer.',
    traits: ['ground'],
    ranks: [
      'Anything left on the ground lasts 25% longer.',
      'Anything left on the ground lasts 50% longer.',
      'Anything left on the ground lasts 75% longer.',
    ],
  },
  'black-ribbon': {
    id: 'black-ribbon',
    name: 'Black Ribbon',
    blurb: 'One more spirit or beast per summon.',
    traits: ['summon'],
    ranks: [
      'One more spirit or beast per summon.',
      'Two more spirits or beasts per summon.',
      'Three more spirits or beasts per summon.',
    ],
  },
};

// ----------------------------------------------------------------- content/gear

export const GEAR: Record<string, { slot: GearSlot; name: string; text: string }> = {
  'long-spade': {
    slot: 'weapon',
    name: 'The Long Spade',
    text: "Gravedigger's Arc reaches twice as far and swings 35% slower.",
  },
  'nailers-hammer': {
    slot: 'weapon',
    name: "Nailer's Hammer",
    text: 'Coffin Nails fly in one tight line instead of a fan, and every nail passes through everything in its way.',
  },
  'veiled-helm': {
    slot: 'helm',
    name: 'Veiled Helm',
    text: 'You see elites three seconds before they rise, and the first hit from each one misses.',
  },
  'epitaph-mask': {
    slot: 'helm',
    name: 'Epitaph Mask',
    text: 'Last Words names an elite first whenever one is near, and every Named enemy drops three extra shards.',
  },
  'mourning-plate': {
    slot: 'armor',
    name: 'Mourning Plate',
    text: '30% more life. Taking a hit lights a Vigil Candle at your feet, at most once every two seconds.',
  },
  'grave-shroud': {
    slot: 'armor',
    name: 'Grave Shroud',
    text: 'When your life falls below 30%, you sink into the earth for two seconds where nothing can touch you, and leave a fresh grave. Once a minute.',
  },
  'pallbearers-tread': {
    slot: 'boots',
    name: "Pallbearer's Tread",
    text: 'You move 12% slower, but nothing can push or pin you.',
  },
  'restless-boots': {
    slot: 'boots',
    name: 'Restless Boots',
    text: 'Skills come round 20% faster while you move and 25% slower while you stand still.',
  },
  'bell-ringers-rope': {
    slot: 'relic',
    name: "Bell-Ringer's Rope",
    text: 'Passing Bell tolls a second time, a moment after the first.',
  },
  'rosary-of-teeth': {
    slot: 'relic',
    name: 'Rosary of Teeth',
    text: 'Every chain that fires heals you 1 life, up to 5 a second.',
  },
};

// ---------------------------------------------------------------- content/rites

export const RITES: Record<RiteId, { id: RiteId; name: string; rule: string; detail: string }> = {
  salt: {
    id: 'salt',
    name: 'Rite of Salt',
    rule: 'Ground effects are twice as large and last half as long.',
    detail: 'Graves, candles and plots cover twice the ground but fade in half the time.',
  },
  'open-gate': {
    id: 'open-gate',
    name: 'Rite of the Open Gate',
    rule: 'Twice the dead, twice the shards.',
    detail: 'Twice as many of the dead rise all night, and every shard is worth twice as much.',
  },
  mourning: {
    id: 'mourning',
    name: 'Rite of Mourning',
    rule: 'Every elite you kill makes you permanently stronger tonight.',
    detail: 'Each elite you kill gives every skill 10% more damage and you 10% more life.',
  },
};

// --------------------------------------------------------------- content/skills

export const UNION_PARTS: Partial<Record<SkillId, readonly [SkillId, SkillId]>> = {
  'funeral-march': ['passing-bell', 'pallbearers'],
};

export function maxRank(id: SkillId): number {
  if (id === 'funeral-march') return 6;
  return SKILLS[id].oath ? 6 : 5;
}

/** `SKILLS[id].useText` in the real table: what a skill does with each state it uses. */
const USE_TEXT: Partial<Record<SkillId, Partial<Record<StateId, string>>>> = {
  'hearse-wheel': { pinned: 'The wheel hits the Pinned three times as hard and breaks the pin.' },
  'vigil-candles': { grave: 'A candle lights itself on every fresh grave you pass.' },
  'passing-bell': {
    candlelight: 'The toll makes candlelight flare, scorching everything in it.',
    named: 'The toll rings again from where the Named stands.',
  },
  pallbearers: {
    candlelight: 'The coffin slams twice as hard in candlelight.',
    pinned: 'The coffin crushes the Pinned for three times the damage.',
  },
  'grasping-plot': { grave: 'Plots rise from fresh graves, twice as wide.' },
  'murder-of-ravens': {
    named: 'The ravens dive at the Named first.',
    pinned: 'The ravens hit the Pinned twice as hard.',
  },
  'funeral-march': {
    candlelight: 'The coffin slams twice as hard in candlelight, and the toll makes it flare.',
    pinned: 'The coffin crushes the Pinned for three times the damage.',
    named: 'The toll rings again from where the Named stands.',
  },
};

interface ChainLink {
  from: SkillId;
  to: SkillId;
  state: StateId;
}

function chainLinks(a: SkillId, b: SkillId): ChainLink[] {
  const out: ChainLink[] = [];
  if (a === b) return out;
  const A = SKILLS[a];
  const B = SKILLS[b];
  for (const st of A.leaves) if (B.uses.includes(st)) out.push({ from: a, to: b, state: st });
  for (const st of B.leaves) if (A.uses.includes(st)) out.push({ from: b, to: a, state: st });
  return out;
}

// ------------------------------------------------------------------ rules/build

export function canBanish(card: Card): boolean {
  return card.kind === 'skill' || card.kind === 'keepsake';
}

// ---------------------------------------------------------------- content/cards

export interface CardText {
  /** The big line: a skill, Oath or keepsake name. */
  title: string;
  /** The small line above it: what kind of pick this is ("New skill · Iron", "Rank 3"). */
  kicker: string;
  /** What it does, one or two short sentences. */
  body: string;
  /** States this card's skill leaves and uses (empty for keepsakes and endless ranks). */
  leaves: StateId[];
  uses: StateId[];
  /** The gold line: how this card works with what you already own, or null. */
  chainLine: string | null;
}

const SCHOOL_NAME = { iron: 'Iron', candle: 'Candle', bone: 'Bone' } as const;
const CHOIR_REPEATS = 'Your Ossuary Choir repeats it.';

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function sentence(line: string): string {
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

function skillChainLine(id: SkillId, owned: readonly SkillId[]): string | null {
  const data = SKILLS[id];
  if (id === 'ossuary-choir') {
    const candles = owned.filter((o) => o !== id && SKILLS[o].school === 'candle');
    if (candles.length === 0) return null;
    return `Repeats your ${joinNames(candles.map((o) => SKILLS[o].name))}.`;
  }
  const links = owned.flatMap((o) => chainLinks(id, o));
  const choir = data.school === 'candle' && owned.includes('ossuary-choir');
  if (links.length === 0) return choir ? CHOIR_REPEATS : null;
  const names: string[] = [];
  const lines: string[] = [];
  for (const l of links) {
    const n = SKILLS[l.from === id ? l.to : l.from].name;
    if (!names.includes(n)) names.push(n);
    const line = USE_TEXT[l.to]?.[l.state] ?? '';
    if (!lines.includes(line)) lines.push(line);
  }
  const line =
    lines.length === 1 && lines[0] !== ''
      ? `With your ${joinNames(names)}: ${lines[0]}`
      : `Works with your ${joinNames(names)}.`;
  return choir ? `${line} ${CHOIR_REPEATS}` : line;
}

function keepsakeChainLine(id: KeepsakeId, build: BuildState): string | null {
  const k = KEEPSAKES[id];
  const boosted = build.skills
    .filter((s) => SKILLS[s.id].traits.some((t) => k.traits.includes(t)))
    .map((s) => SKILLS[s.id].name);
  const carried = build.keepsakes.some((x) => x.id === id);
  const wakes = carried
    ? []
    : build.skills.filter((s) => SKILLS[s.id].awakened?.needs === id && s.oath === null);
  const parts: string[] = [];
  if (boosted.length > 0) parts.push(`Boosts your ${joinNames(boosted)}.`);
  for (const s of wakes) {
    parts.push(
      `Unlocks an Awakened Oath for your ${SKILLS[s.id].name}: ${SKILLS[s.id].awakened!.name}.`,
    );
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

export function unionText(union: SkillId, build: BuildState): CardText {
  const s = SKILLS[union];
  const parts: readonly SkillId[] = UNION_PARTS[union] ?? [];
  const partNames = parts.map((p) => SKILLS[p].name);
  const oaths: string[] = [];
  for (const p of parts) {
    const o = build.skills.find((x) => x.id === p)?.oath;
    const name =
      o === 'awakened' ? SKILLS[p].awakened?.name : o === 'oath' ? SKILLS[p].oath?.name : null;
    if (name) oaths.push(name);
  }
  const cost =
    parts.length === 0
      ? ''
      : ` It replaces your ${joinNames(partNames)} and frees a skill slot. You give up both of their Oaths${
          oaths.length === parts.length ? `: ${joinNames(oaths)}` : ''
        }.`;
  const others = build.skills.map((x) => x.id).filter((id) => id !== union && !parts.includes(id));
  return {
    title: s.name,
    kicker: parts.length > 0 ? `Union · ${partNames.join(' + ')}` : 'Union',
    body: `${sentence(s.blurb)}${cost}`,
    leaves: [...s.leaves],
    uses: [...s.uses],
    chainLine: skillChainLine(union, others),
  };
}

export function cardText(card: Card, build: BuildState): CardText {
  const owned = build.skills.map((s) => s.id);
  if ((card.kind === 'keepsake' || card.kind === 'keepsake-rank') && card.keepsake) {
    const k = KEEPSAKES[card.keepsake];
    const rank = card.kind === 'keepsake' ? 1 : (card.rank ?? 2);
    return {
      title: k.name,
      kicker: card.kind === 'keepsake' ? 'New keepsake' : `Keepsake · Rank ${rank}`,
      body: sentence(k.ranks[rank - 1] ?? k.blurb),
      leaves: [],
      uses: [],
      chainLine: keepsakeChainLine(card.keepsake, build),
    };
  }
  const id = card.skill!;
  const s = SKILLS[id];
  const base = { leaves: [...s.leaves], uses: [...s.uses] };
  switch (card.kind) {
    case 'skill': {
      if (s.special === 'union') return unionText(id, build);
      if (s.special === 'vow') {
        const chainLine = skillChainLine(id, owned);
        return {
          title: s.name,
          kicker: 'Vow earned · Takes no skill slot',
          body: `${sentence(s.blurb)}${chainLine === null ? ' You own no Candle skills yet.' : ''}`,
          ...base,
          chainLine,
        };
      }
      return {
        title: s.name,
        kicker: `New skill · ${SCHOOL_NAME[s.school]}`,
        body: sentence(s.blurb),
        ...base,
        chainLine: skillChainLine(id, owned),
      };
    }
    case 'rank': {
      const rank = card.rank ?? 2;
      return {
        title: s.name,
        kicker: `Rank ${rank}`,
        body: sentence(s.ranks[rank - 2] ?? s.blurb),
        ...base,
        chainLine: skillChainLine(id, owned),
      };
    }
    case 'oath': {
      const awakened = card.id.endsWith(':awakened');
      const o = awakened ? s.awakened : s.oath;
      const needs = awakened && s.awakened ? ` · needs ${KEEPSAKES[s.awakened.needs].name}` : '';
      return {
        title: o?.name ?? s.name,
        kicker: `${awakened ? 'Awakened Oath' : 'Oath'} · ${s.name} rank 6${needs}`,
        body: sentence(o?.text ?? s.blurb),
        ...base,
        chainLine: skillChainLine(id, owned),
      };
    }
    case 'endless': {
      const owner = build.skills.find((x) => x.id === id);
      const n = (owner?.endless ?? 0) + 1;
      return {
        title: s.name,
        kicker: `Endless rank ${n}`,
        body: '10% more damage.',
        ...base,
        chainLine: null,
      };
    }
    default:
      return { title: s.name, kicker: '', body: sentence(s.blurb), ...base, chainLine: null };
  }
}

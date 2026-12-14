/**
 * Card copy for the hud lane: one function turns a `Card` (ids only) into the words on it.
 * Every line comes from the content tables, so the card, the HUD and the rules agree.
 */
import type { BuildState, Card, KeepsakeId, SkillId, StateId } from '../rules/types';
import { KEEPSAKES } from './keepsakes';
import { chainLinks, SKILLS, STATE_NAME, UNION_PARTS } from './skills';

/** Endless ranks (past the top rank): each one adds this much damage to that skill. */
export const ENDLESS_DAMAGE_PER_RANK = 0.1;

const SCHOOL_NAME = { iron: 'Iron', candle: 'Candle', bone: 'Bone' } as const;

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

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Rank lines in the tables have no full stop; on a card every body line ends with one. */
function sentence(line: string): string {
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

const CHOIR_REPEATS = 'Your Ossuary Choir repeats it.';

/** What a union changes that its parts' cards would not tell you. */
const UNION_NOTE: Partial<Record<SkillId, string>> = {
  // The Choir repeats Candle skills only, and the bell is Candle until it is merged.
  'funeral-march': ' It is a Bone skill: the Ossuary Choir does not repeat its toll.',
};

/**
 * The gold chain line for a skill card: how skill `id` works with the skills you own.
 * When every link does the same thing it reads as that full sentence; otherwise as a list of
 * names (the card's leaves/uses lines carry the detail).
 */
export function skillChainLine(id: SkillId, owned: readonly SkillId[]): string | null {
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
    const line = SKILLS[l.to].useText[l.state] ?? '';
    if (!lines.includes(line)) lines.push(line);
  }
  const line =
    lines.length === 1 && lines[0] !== ''
      ? `With your ${joinNames(names)}: ${lines[0]}`
      : `Works with your ${joinNames(names)}.`;
  return choir ? `${line} ${CHOIR_REPEATS}` : line;
}

/**
 * The gold line for a keepsake card: which of your skills it boosts, and (on a new keepsake) the
 * Awakened Oath it would unlock.
 */
export function keepsakeChainLine(id: KeepsakeId, build: BuildState): string | null {
  const k = KEEPSAKES[id];
  const boosted = build.skills
    .filter((s) => k.also.includes(s.id) || SKILLS[s.id].traits.some((t) => k.traits.includes(t)))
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

/**
 * The words for a union offered by a reliquary (`Pending.reliquary.union`). The body says plainly
 * what the merge costs: both parts become one skill, both of their Oaths are given up, and a
 * skill slot is freed. `build` is the build before the merge.
 */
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
        }.${UNION_NOTE[union] ?? ''}`;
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

/**
 * Everything printed on a card, from ids. `build` is the build the card is dealt to (for the
 * gold chain line and the Oath names a union gives up); it is only read.
 */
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
        // The vow sits in its own slot beside the six, so the card says it costs none. It only
        // repeats Candle skills, so it also says when you have none for it to repeat.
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
        body: `${Math.round(ENDLESS_DAMAGE_PER_RANK * 100)}% more damage.`,
        ...base,
        chainLine: null,
      };
    }
    default:
      return { title: s.name, kicker: '', body: sentence(s.blurb), ...base, chainLine: null };
  }
}

/** Plain words for a state list on a card: "Leaves: Pinned", "Uses: Candlelight, Named". */
export function stateList(states: readonly StateId[]): string {
  return states.map((st) => STATE_NAME[st]).join(', ');
}

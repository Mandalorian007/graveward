/**
 * Card copy for the hud lane: one function turns a `Card` (ids only) into the words on it.
 * Every line comes from the content tables, so the card, the HUD and the rules agree.
 */
import type { BuildState, Card, KeepsakeId, SkillId, StateId } from '../rules/types';
import { KEEPSAKES } from './keepsakes';
import { chainLinks, SKILLS, STATE_NAME } from './skills';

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

/**
 * The gold chain line for a skill card: how skill `id` works with the skills you own.
 * One link reads as a full sentence; several read as a list of names.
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
  if (links.length === 0) return choir ? 'Your Ossuary Choir repeats it.' : null;
  if (links.length === 1) {
    const l = links[0]!;
    const other = l.from === id ? l.to : l.from;
    const user = SKILLS[l.to];
    return `With your ${SKILLS[other].name}: ${user.useText[l.state] ?? ''}`.trim();
  }
  const names: string[] = [];
  for (const l of links) {
    const n = SKILLS[l.from === id ? l.to : l.from].name;
    if (!names.includes(n)) names.push(n);
  }
  if (choir) names.push('Ossuary Choir');
  return `Works with your ${joinNames(names)}.`;
}

/** The gold line for a keepsake card: which of your skills it lifts or awakens. */
export function keepsakeChainLine(id: KeepsakeId, build: BuildState): string | null {
  const k = KEEPSAKES[id];
  const lifted = build.skills
    .filter((s) => SKILLS[s.id].traits.some((t) => k.traits.includes(t)))
    .map((s) => SKILLS[s.id].name);
  const wakes = build.skills.filter((s) => SKILLS[s.id].awakened?.needs === id && s.oath === null);
  const parts: string[] = [];
  if (lifted.length > 0) parts.push(`Lifts your ${joinNames(lifted)}.`);
  for (const s of wakes) {
    parts.push(`Unlocks ${SKILLS[s.id].awakened!.name} for your ${SKILLS[s.id].name}.`);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * Everything printed on a card, from ids. `build` is the build the card is dealt to (for the
 * gold chain line and the "replaces" wording); it is only read.
 */
export function cardText(card: Card, build: BuildState): CardText {
  const owned = build.skills.map((s) => s.id);
  if ((card.kind === 'keepsake' || card.kind === 'keepsake-rank') && card.keepsake) {
    const k = KEEPSAKES[card.keepsake];
    const rank = card.kind === 'keepsake' ? 1 : (card.rank ?? 2);
    return {
      title: k.name,
      kicker: card.kind === 'keepsake' ? 'New keepsake' : `Keepsake · Rank ${rank}`,
      body: k.ranks[rank - 1] ?? k.blurb,
      leaves: [],
      uses: [],
      chainLine: keepsakeChainLine(card.keepsake, build),
    };
  }
  const id = card.skill!;
  const s = SKILLS[id];
  const base = { leaves: [...s.leaves], uses: [...s.uses] };
  switch (card.kind) {
    case 'skill':
      return {
        title: s.name,
        kicker:
          s.special === 'vow' ? 'Vow · Earned tonight' : `New skill · ${SCHOOL_NAME[s.school]}`,
        body: s.blurb,
        ...base,
        chainLine: skillChainLine(id, owned),
      };
    case 'rank': {
      const rank = card.rank ?? 2;
      return {
        title: s.name,
        kicker: `Rank ${rank}`,
        body: s.ranks[rank - 2] ?? s.blurb,
        ...base,
        chainLine: skillChainLine(id, owned),
      };
    }
    case 'oath': {
      const awakened = card.id.endsWith(':awakened');
      const o = awakened ? s.awakened : s.oath;
      const needs = awakened && s.awakened ? ` (${KEEPSAKES[s.awakened.needs].name})` : '';
      return {
        title: o?.name ?? s.name,
        kicker: `${awakened ? 'Awakened Oath' : 'Oath'} · ${s.name}${needs}`,
        body: o?.text ?? s.blurb,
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
      return { title: s.name, kicker: '', body: s.blurb, ...base, chainLine: null };
  }
}

/** Plain words for a state list on a card: "Leaves: Pinned", "Uses: Candlelight, Named". */
export function stateList(states: readonly StateId[]): string {
  return states.map((st) => STATE_NAME[st]).join(', ');
}

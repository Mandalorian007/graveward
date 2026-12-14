/**
 * Prints a seeded night of level-up deals as the player would read them.
 * `pnpm exec tsx games/graveward/rules/build/deal-print.ts [seed] [levels]`
 *
 * The picker is a simple stand-in for a player: Oaths and the vow first, then cards that chain,
 * then ranks, then the first card. It takes a keepsake that boosts something it owns ahead of a
 * plain rank, so printouts exercise keepsakes and Awakened Oaths too. Reliquaries open at the
 * levels an elite would fall (about every 90 s).
 */
import { cardText } from '../../content/cards';
import { GEAR, isGearId } from '../../content/gear';
import { KEEPSAKES } from '../../content/keepsakes';
import { RITES } from '../../content/rites';
import { SKILLS } from '../../content/skills';
import { createRandom } from '../rng';
import type { BuildState, Card } from '../types';
import {
  applyCard,
  applyGear,
  applyRite,
  applyUnion,
  availableUnion,
  createBuild,
  dealCards,
  dealRites,
  rollReliquary,
} from './index';

const RELIQUARY_LEVELS = new Set([7, 10, 13, 16, 19, 22]);

export function pickCard(cards: readonly Card[]): Card {
  const score = (c: Card) =>
    (c.kind === 'oath' ? 100 : 0) +
    (c.id.endsWith(':awakened') ? 10 : 0) +
    (c.skill === 'ossuary-choir' ? 90 : 0) +
    c.chainsWith.length * 20 +
    (c.kind === 'rank' ? 15 : 0) +
    (c.kind === 'skill' ? 12 : 0) +
    (c.kind === 'keepsake' ? 18 : 0) +
    (c.kind === 'keepsake-rank' ? 8 : 0);
  let best = cards[0]!;
  for (const c of cards) if (score(c) > score(best)) best = c;
  return best;
}

export function printNight(seed: string, levels: number): string[] {
  const rng = createRandom(seed);
  const cardsRng = rng.fork('cards');
  const relicRng = rng.fork('relic');
  const build: BuildState = createBuild('warden', rng.fork('build'));
  const lines: string[] = [];
  const rite = dealRites(rng.fork('rite'))[0]!;
  applyRite(build, rite);
  lines.push(
    `Seed ${seed}. Start: ${SKILLS[build.skills[0]!.id].name}. Rite: ${RITES[rite].name}.`,
  );
  for (let level = 2; level <= levels + 1; level++) {
    const hand = dealCards(build, level, cardsRng);
    const pick = pickCard(hand);
    lines.push(`L${level}:`);
    for (const c of hand) {
      const t = cardText(c, build);
      const mark = c === pick ? '>' : ' ';
      const gold = t.chainLine ? `  [gold] ${t.chainLine}` : '';
      lines.push(`  ${mark} ${t.kicker} | ${t.title}: ${t.body}${gold}`);
    }
    applyCard(build, pick);
    if (RELIQUARY_LEVELS.has(level)) {
      const items = rollReliquary(build, relicRng);
      const union = availableUnion(build);
      if (union) {
        applyUnion(build, union);
        lines.push(`  Reliquary: union! ${SKILLS[union].name}.`);
      } else {
        const id = items[0]!;
        if (isGearId(id)) {
          lines.push(
            `  Reliquary: ${items.map((i) => (isGearId(i) ? GEAR[i].name : i)).join(' / ')} -> ${GEAR[id].name}`,
          );
        }
        applyGear(build, id);
      }
    }
  }
  const skills = build.skills
    .map((s) => `${SKILLS[s.id].name} ${s.rank}${s.oath ? ` (${s.oath})` : ''}`)
    .join(', ');
  const keeps = build.keepsakes.map((k) => `${KEEPSAKES[k.id].name} ${k.rank}`).join(', ');
  const gear = Object.values(build.gear)
    .map((id) => (isGearId(id) ? GEAR[id].name : id))
    .join(', ');
  lines.push(`End: ${skills}. Keepsakes: ${keeps || 'none'}. Gear: ${gear || 'none'}.`);
  return lines;
}

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
if (argv[1]?.endsWith('deal-print.ts')) {
  console.log(printNight(argv[2] ?? '1', Number(argv[3] ?? 24)).join('\n'));
}

/**
 * Which state a chain carried: the one the source skill leaves and the target skill uses
 * (content/skills.ts, the pitch table). Pure: no engine imports.
 */
import { SKILLS } from '../content/skills';
import type { SkillId, StateId } from '../rules/types';

/** The state `from` hands to `to`, or null when the table names none (a union, a vow). */
export function chainState(from: SkillId, to: SkillId): StateId | null {
  const leaves = SKILLS[from]?.leaves;
  const uses = SKILLS[to]?.uses;
  if (!leaves || !uses) return null;
  for (const s of leaves) if (uses.includes(s)) return s;
  // A skill with no leaves (the wheel, the bell) can still be the source when the rules route a
  // chain through what it set off: fall back to the first state the target uses.
  return uses[0] ?? leaves[0] ?? null;
}

import { describe, expect, it } from 'vitest';
import { DEALT_SKILLS, SKILLS } from '../content/skills';
import { createRun } from '../rules/run';
import type { SkillId } from '../rules/types';
import {
  defaultYardPicks,
  setYardPick,
  skillTop,
  yardFrom,
  yardHasUnion,
  yardUnionNote,
  yardUnions,
} from './modes';

const awakenable = DEALT_SKILLS.find((id) => SKILLS[id].awakened) as SkillId;

describe('practice yard picks', () => {
  it('turns the sheet into the yard the rules play', () => {
    const p = defaultYardPicks();
    p.minute = 8;
    p.gear.weapon = 'long-spade';
    p.rites = ['salt'];
    setYardPick(p, 'skill', 'passing-bell', 6);
    setYardPick(p, 'skill', 'pallbearers', 6);
    const y = yardFrom(p);
    expect(y.startAt).toBe(480);
    expect(y.cantDie).toBe(true);
    expect(y.cards).toBe(false);
    expect(y.build.skills.find((s) => s.id === 'passing-bell')).toMatchObject({
      rank: 6,
      oath: 'oath',
    });
    expect(y.build.rites).toEqual(['salt']);
    expect(yardHasUnion(p)).toBe(true);
    const run = createRun({ seed: 3, classId: 'warden', mode: 'practice', yard: y });
    expect(run.hud().time).toBe(480);
  });

  it('keeps six skills at most', () => {
    const p = defaultYardPicks();
    let on = 0;
    for (const id of DEALT_SKILLS) if (setYardPick(p, 'skill', id, 1)) on++;
    expect(on).toBe(6);
    expect(yardFrom(p).build.skills).toHaveLength(6);
  });

  it('brings the keepsake an Awakened Oath needs, and keeps it', () => {
    const p = defaultYardPicks();
    expect(skillTop(awakenable)).toBe(7);
    setYardPick(p, 'skill', awakenable, 7);
    const needs = SKILLS[awakenable].awakened!.needs;
    expect(p.keepsakes[needs]).toBe(1);
    expect(setYardPick(p, 'keepsake', needs, 0)).toBe(false);
    const y = yardFrom(p);
    expect(y.build.skills.find((s) => s.id === awakenable)).toMatchObject({
      rank: 6,
      oath: 'awakened',
    });
  });

  it('names every union whose halves hold their Oaths, and seats the vow last', () => {
    const p = defaultYardPicks();
    setYardPick(p, 'skill', 'coffin-nails', 6);
    setYardPick(p, 'skill', 'hearse-wheel', 6);
    setYardPick(p, 'skill', 'last-words', 6);
    setYardPick(p, 'skill', 'murder-of-ravens', 6);
    expect(yardUnions(p)).toEqual(['carrion-verdict', 'breaking-wheel']);
    expect(yardUnionNote(p)).toContain('Breaking Wheel');
    p.vow = 'deathwatch';
    const y = yardFrom(p);
    expect(y.build.skills.at(-1)?.id).toBe('deathwatch');
    const run = createRun({ seed: 3, classId: 'warden', mode: 'practice', yard: y });
    expect(run.hud().time).toBe(0);
  });
});

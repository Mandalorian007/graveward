/**
 * No one skill runs the night. Over the thirty-two class-parity seeds the bot plays the Warden,
 * and for every skill and union two shares are taken per night and averaged over the nights:
 * its part of the night's damage (the tally's), and its part of the cards the bot took (a new
 * skill, a rank, an Oath, an endless rank, or joining a union).
 *
 * The bounds come from main before the unions landed (bot, these 32 seeds): Grasping Plot is the
 * top skill on both, at 44.2% of the damage (night to night it runs 20 points either way, so the
 * mean of 32 is good to 3.5) and 21.9% of the picks (Pallbearers next at 21.0; good to 1.5).
 * Each bound sits about two of those over it, so a new skill or union that takes more of the
 * night than the strongest one did then fails here. Grasping Plot itself is a balance lane's to
 * bring down; when it is, these bounds come down with it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PARITY_SEEDS } from './class-parity';
import type { Paced } from './pace-night';
import { nights as play } from './pace-pool';

/** Measured on main before the unions (Grasping Plot, the top skill on both). */
const DAMAGE_MEASURED = 0.442;
const PICK_MEASURED = 0.219;
/** The most of the night's damage, on average, any one skill or union may deal. */
const DAMAGE_MAX = 0.52;
/** The most of the bot's cards, on average, any one skill or union may take. */
const PICK_MAX = 0.26;

/** Each key's share of `per(night)`, averaged over the nights. */
function shares(nights: Paced[], per: (p: Paced) => Record<string, number>): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of nights) {
    const m = per(p);
    let total = 0;
    for (const v of Object.values(m)) total += v;
    if (total <= 0) continue;
    for (const [k, v] of Object.entries(m))
      out.set(k, (out.get(k) ?? 0) + v / total / nights.length);
  }
  return out;
}

const top = (m: Map<string, number>) =>
  [...m]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`)
    .join(', ');

describe('no one skill runs the night (bot, 32 seeds)', () => {
  let nights: Paced[] = [];
  beforeAll(async () => {
    nights = await play('bot', [...PARITY_SEEDS]);
  }, 1_800_000);

  it('no skill or union deals more than its bound of the damage', () => {
    const m = shares(nights, (p) => p.damage);
    for (const [k, v] of m) expect(v, `${k}; top: ${top(m)}`).toBeLessThan(DAMAGE_MAX);
    expect(DAMAGE_MAX).toBeGreaterThan(DAMAGE_MEASURED);
  });

  it('no skill or union takes more than its bound of the picks', () => {
    const m = shares(nights, (p) => p.picks);
    for (const [k, v] of m) expect(v, `${k}; top: ${top(m)}`).toBeLessThan(PICK_MAX);
    expect(PICK_MAX).toBeGreaterThan(PICK_MEASURED);
  });
});

/**
 * The bot's side of class parity (the kiter's is in class-parity-kite.test.ts): over thirty-two
 * seeded nights the Lamplighter and the Warden differ no more than chance allows (McNemar, as
 * in the kiter's test) when the bot plays both. Her own numbers (life, speed, the lantern's slow and mend) are the levers; the shared
 * skills are never tuned to pass this.
 */
import { expect, it } from 'vitest';
import { botInput } from './bot';
import { parity } from './class-parity';

it('the bot reaches dawn as often with the Lamplighter as with the Warden, no more than chance apart', () => {
  const p = parity(botInput, 'lamplighter');
  expect(
    Math.abs(p.wardenOnly - p.otherOnly),
    `warden ${p.warden}/32, lamplighter ${p.other}/32; only one saw dawn: ${p.wardenOnly} / ${p.otherOnly}`,
  ).toBeLessThanOrEqual(p.allowed);
}, 1_800_000);

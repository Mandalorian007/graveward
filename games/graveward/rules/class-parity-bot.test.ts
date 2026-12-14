/**
 * The bot's side of class parity (the kiter's is in class-parity-kite.test.ts): over sixteen
 * seeded nights the Lamplighter reaches dawn within one night of the Warden when the bot plays
 * both. Her own numbers (life, speed, the lantern's slow and mend) are the levers; the shared
 * skills are never tuned to pass this.
 */
import { expect, it } from 'vitest';
import { botInput } from './bot';
import { dawns } from './class-parity';

it('the bot reaches dawn as often with the Lamplighter as with the Warden, within one night', () => {
  const warden = dawns('warden', botInput);
  const lamp = dawns('lamplighter', botInput);
  expect(
    Math.abs(lamp - warden),
    `warden ${warden}/16, lamplighter ${lamp}/16`,
  ).toBeLessThanOrEqual(1);
}, 600_000);

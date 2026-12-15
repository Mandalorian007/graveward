/**
 * The bot's side of class parity (the kiter's is in class-parity-kite.test.ts): over thirty-two
 * seeded nights the Lamplighter reaches dawn within two nights of the Warden when the bot plays
 * both (±1 per sixteen). Her own numbers (life, speed, the lantern's slow and mend) are the levers; the shared
 * skills are never tuned to pass this.
 */
import { expect, it } from 'vitest';
import { botInput } from './bot';
import { dawns } from './class-parity';

it('the bot reaches dawn as often with the Lamplighter as with the Warden, within two nights', () => {
  const warden = dawns('warden', botInput);
  const lamp = dawns('lamplighter', botInput);
  expect(
    Math.abs(lamp - warden),
    `warden ${warden}/32, lamplighter ${lamp}/32`,
  ).toBeLessThanOrEqual(2);
}, 1_800_000);

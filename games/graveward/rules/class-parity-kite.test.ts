/**
 * The two classes are as hard as each other for the kiter (run a lap, never turn back): over
 * sixteen seeded nights the Lamplighter reaches dawn within one night of the Warden. Her own
 * numbers (life, speed, the lantern's slow and mend) are the levers; the shared skills are never
 * tuned for her. The bot's side is in class-parity-bot.test.ts.
 */
import { expect, it } from 'vitest';
import { kiteInput } from './bot';
import { dawns } from './class-parity';

it('the kiter reaches dawn as often with the Lamplighter as with the Warden (±1 of 16)', () => {
  const warden = dawns('warden', kiteInput);
  const lamp = dawns('lamplighter', kiteInput);
  expect(
    Math.abs(lamp - warden),
    `warden ${warden}/16, lamplighter ${lamp}/16`,
  ).toBeLessThanOrEqual(1);
}, 600_000);

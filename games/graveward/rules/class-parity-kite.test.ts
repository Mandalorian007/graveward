/**
 * The two classes are as hard as each other for the kiter (run a lap, never turn back): over
 * thirty-two seeded nights the Lamplighter reaches dawn within two nights of the Warden (±1 per
 * sixteen, with room for a pacing change elsewhere). Her own
 * numbers (life, speed, the lantern's slow and mend) are the levers; the shared skills are never
 * tuned for her. The bot's side is in class-parity-bot.test.ts.
 */
import { expect, it } from 'vitest';
import { kiteInput } from './bot';
import { dawns } from './class-parity';

it('the kiter reaches dawn as often with the Lamplighter as with the Warden (±2 of 32)', () => {
  const warden = dawns('warden', kiteInput);
  const lamp = dawns('lamplighter', kiteInput);
  expect(
    Math.abs(lamp - warden),
    `warden ${warden}/32, lamplighter ${lamp}/32`,
  ).toBeLessThanOrEqual(2);
}, 1_800_000);

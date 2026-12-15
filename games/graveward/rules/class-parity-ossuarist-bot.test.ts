/**
 * The Ossuarist against the Warden, when the bot plays both (as class-parity-bot.test.ts does for the
 * Lamplighter): over thirty-two seeded nights they differ no more than chance allows (McNemar).
 * His own numbers (life, speed, the Gravekeeper's reach, count and mend) are the levers; the
 * shared skills are never tuned for him. The kiter's side is in class-parity-ossuarist-kite.test.ts.
 */
import { expect, it } from 'vitest';
import { botInput } from './bot';
import { parity } from './class-parity';

it('the bot reaches dawn as often with the Ossuarist as with the Warden, no more than chance apart', () => {
  const p = parity(botInput, 'ossuarist');
  expect(
    Math.abs(p.wardenOnly - p.otherOnly),
    `warden ${p.warden}/32, ossuarist ${p.other}/32; only one saw dawn: ${p.wardenOnly} / ${p.otherOnly}`,
  ).toBeLessThanOrEqual(p.allowed);
}, 1_800_000);

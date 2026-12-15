/**
 * The Ossuarist against the Warden, for the kiter (as class-parity-kite.test.ts does for the
 * Lamplighter): over thirty-two seeded nights they differ no more than chance allows (McNemar).
 * His own numbers (life, speed, the Gravekeeper's reach, count and mend) are the levers; the
 * shared skills are never tuned for him. The bot's side is in class-parity-ossuarist-bot.test.ts.
 */
import { expect, it } from 'vitest';
import { kiteInput } from './bot';
import { parity } from './class-parity';

it('the kiter reaches dawn as often with the Ossuarist as with the Warden (no more than chance apart, over 32)', () => {
  const p = parity(kiteInput, 'ossuarist');
  expect(
    Math.abs(p.wardenOnly - p.otherOnly),
    `warden ${p.warden}/32, ossuarist ${p.other}/32; only one saw dawn: ${p.wardenOnly} / ${p.otherOnly}`,
  ).toBeLessThanOrEqual(p.allowed);
}, 1_800_000);

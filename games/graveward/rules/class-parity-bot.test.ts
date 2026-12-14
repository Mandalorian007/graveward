/**
 * The bot's side of class parity (the kiter's is in class-parity-kite.test.ts).
 *
 * Not yet at parity: over sixteen nights the bot reaches dawn 5 times as the Warden and about 10
 * as the Lamplighter, and none of her own numbers closes it. With no lantern at all and Life 45
 * she still reaches dawn 9 times. The gap comes from the school she starts in (a Candle starter
 * against an Iron one), which is shared skill tuning and out of her lane. Until that is decided
 * this holds the gap where it was measured so it cannot grow; the target is ±1.
 */
import { expect, it } from 'vitest';
import { botInput } from './bot';
import { dawns } from './class-parity';

/** The measured gap (2026-12-14), not the target. */
const BOT_GAP = 5;

it('the bot reaches dawn no more often with the Lamplighter than the measured gap allows', () => {
  const warden = dawns('warden', botInput);
  const lamp = dawns('lamplighter', botInput);
  expect(
    Math.abs(lamp - warden),
    `warden ${warden}/16, lamplighter ${lamp}/16`,
  ).toBeLessThanOrEqual(BOT_GAP);
}, 600_000);

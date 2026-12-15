/**
 * The two classes are as hard as each other for the kiter (run a lap, never turn back): over
 * thirty-two seeded nights the Lamplighter and the Warden differ no more than chance allows: of the nights only
 * one of them saw dawn, neither side may lead by more than two standard errors (McNemar). Her own
 * numbers (life, speed, the lantern's slow and mend) are the levers; the shared skills are never
 * tuned for her. The bot's side is in class-parity-bot.test.ts.
 */
import { expect, it } from 'vitest';
import { kiteInput } from './bot';
import { parity } from './class-parity';

it('the kiter reaches dawn as often with the Lamplighter as with the Warden (no more than chance apart, over 32)', () => {
  const p = parity(kiteInput, 'lamplighter');
  expect(
    Math.abs(p.wardenOnly - p.otherOnly),
    `warden ${p.warden}/32, lamplighter ${p.other}/32; only one saw dawn: ${p.wardenOnly} / ${p.otherOnly}`,
  ).toBeLessThanOrEqual(p.allowed);
}, 1_800_000);

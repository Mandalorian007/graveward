# Status

_Updated by the PM._

## Now
Graveward is live on GitHub Pages with Stormwatch on (D-013). Three classes (the Warden, the Lamplighter and the Ossuarist), unions and vows, gear, the codex, a full map of the yard, audio, and an upright-phone layout are all on main and published.

A polish lane is open: the end-of-night report fitting its box on long nights, the Gravekeeper's chains credited to him, and sounds for the Headsman's Axe and Mourning Plate. A final independent critic pass (hand-played, measured frame rate in a real window) follows.

## What is checked, and how
- `pnpm check`: about 1140 unit tests, including bot nights, the class parity test (D-009), colour guards on every class and state (D-010, D-014), readability bounds on light round the hero's feet, and copy-coverage tests that keep codex, gear and daily text honest to their data.
- `pnpm build` with `check-dist`: no dev routes ship, and the only off-origin address is the Stormwatch hub.
- `pnpm test:e2e`: 56 specs on headless WebGPU, including portrait, pad and codex flows.
- A check night on the live site: both Stormwatch events reached the hub and were stored.

## What nobody has tried
- A real phone, and Safari.
- A real Discord link from the live page (the hub's own smoke test passes).
- A long hand-played night on an integrated GPU since the latest merges.

## Workstreams
| Lane | Branch | State |
|---|---|---|
| polish (report fit, Gravekeeper credit, gear sounds) | ws/w8-polish | running |

# Status

_Updated by the PM._

## Now
M0 is done: the scaffold, the pitch record, the contracts as stubs, and a night scene that wires them all. The game boots to an empty dark night in which the hero (not drawn yet) can walk. Wave 1 is running.

## What is checked, and how
- `pnpm check` green at M0: typecheck, lint, boundaries, public, 16 unit tests.
- `pnpm build` green at M0.

## What nobody has tried
- Booting in a real browser (no e2e exists yet; the shell lane adds it).
- Any performance measurement.
- Touch, gamepad, Safari.

## Workstreams
| Lane | Branch | State |
|---|---|---|
| shell | ws/shell | wave 1 |
| rules-core | ws/rules-core | wave 1 |
| rules-build | ws/rules-build | wave 1 |
| art | ws/art | wave 1 |
| fx | ws/fx | wave 1 |
| hud | ws/hud | wave 1 |
| audio | ws/audio | wave 1 |

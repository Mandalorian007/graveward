# stormwatch (wave 6) · Branch: ws/w6-storm

**Owns:** `games/graveward/stormwatch/**`, `docs/stormwatch.md`, `tests/e2e/stormwatch.spec.ts`,
this log.

**Goal:** report nights to Stormwatch (the makers' Discord hub) the way Hearthwild and The Last
Rune do, built switched off: `STORMWATCH_HUB_URL` is `null`, so there is no UI and no request.
Contract and checklist: `docs/stormwatch.md`.

## Log

### 2026-12-14: the client, switched off

- `stormwatch/`: `config.ts` (the switch, `null`), `payload.ts` (pure: the two payloads from the
  night's start and its `RunResult`), `night.ts` (tells a night once each way), `client.ts`,
  `noop.ts`, `real.ts` (engine `createStormwatch` + `createEvents` outbox), `index.ts`
  (`installStormwatch`, the dev-only loopback `?sw_hub=`). Events only: Link Discord is not
  built (no UI was asked for; the settings panel is the UI lane's). Noted in the doc as a step
  before going live.
- Hooks, smallest possible, all skipped while off (`installStormwatch` returns `null`):
  - `scenes/night.ts`: `NightOptions.onBegun?(rite)`, called once on the first step after the
    dusk choices (the Rite sworn).
  - `game/shell.ts`: makes a report per night (`null` for the practice yard), passes `onBegun`,
    calls `report.ended(result)` on the night's end and on give-up.
- Fields: `tier` counts the `stay` marks in `result.stats.marks` (rules/run.ts marks one at each
  `tier++`; tally keeps room for every mark but level-ups). Checked against `run.view.tier` on a
  real yard night in `payload.test.ts`. No contract change.
- Event ids: the engine's `emit` makes each event's id and keeps it through retries; the game
  cannot set it. "One stable id per night" is a night id made at begin plus once-only guards, so
  each night is emitted at most once each way; the outbox and the hub's dedupe do the rest.
- Guards: `check:boundaries` rule 7 (network entries only in `stormwatch/`; `fetch` and kin
  banned in every game file; `rules/` may not import `stormwatch/`). `check-dist` now fails on
  any absolute address but `http://www.w3.org` and the hub origin, refuses `sw_hub` in the bundle,
  reads the switch from `config.ts`, and prints `Stormwatch is off`.
- Tests: `payload.test.ts`, `stormwatch.test.ts` (tripwire on `null`, off builds nothing and
  reads no host, outbox through an outage and a reload against a fake fetch), e2e
  `stormwatch.spec.ts` (a whole night on the production build: no request off origin, no keys, no
  text; a dev night against a local fake hub: begun then ended, once, with the right keys).

## Decision draft (for the PM to write in docs/DECISIONS.md)

> **D-xxx Stormwatch, built switched off.** Graveward reports nights to Stormwatch, the makers'
> Discord hub, through the engine's Stormwatch client and outbox (`games/graveward/stormwatch/`,
> `docs/stormwatch.md`). This amends non-negotiable 6 ("no runtime network calls"): the only
> network calls ever allowed go to the Stormwatch hub, and its URL (`STORMWATCH_HUB_URL`) ships as
> `null`, so no build makes any request until the user turns it on. Guarded by
> `check:boundaries` (network entries only under `stormwatch/`, `fetch` and kin banned elsewhere),
> `check-dist` (no address off the game origin but the hub's), a unit tripwire on `null` and an
> e2e that a whole night on the production build makes no request off its origin. Turning it on
> follows `docs/stormwatch.md` and needs its own decision. Practice-yard nights send nothing.

CLAUDE.md non-negotiable 6 would then read, for example: "No runtime network calls (fonts
included), except to the Stormwatch hub, whose URL ships as `null` (docs/stormwatch.md)."

## Requests

- **PM sign-off: `tier` from marks.** `night_ended.tier` is counted from the `stay` marks in
  `RunResult.stats.marks`, so `rules/types.ts` is untouched. If you would rather the contract say
  it outright, the alternative is an optional `RunResult.tier` set by rules/run.ts.
- **Shared files touched (additive):** `games/graveward/scenes/night.ts` (`onBegun`),
  `games/graveward/game/shell.ts` (the report), `scripts/check-boundaries.mjs` and its test
  (rule 7), `scripts/check-dist.mjs` (the address scan and the switch line).
- **Before going live:** Link Discord (a settings section from the UI lane), the DECISIONS entry
  and the CLAUDE.md wording above.

# rules-core (wave 1) · Branch: ws/rules-core

**Owns:**
- `games/graveward/rules/**`, except `rules/build/**` (rules-build), `rules/types.ts` and `rules/rng.ts` (PM)
- `docs/design/game-design.md`

**Contracts:** you own C6 (`createRun` in `rules/run.ts`) and C14 (`rules/bot.ts`); replace the stubs and keep the signatures. You produce C3 (`RunView`), C4 (`RunEvent`) and C5 (`RunHud`, `Pending`) exactly as typed. You call C13 (`rules/build/index.ts`) for everything about the build and read C16 (`content/skills.ts`).

**Goal:** the whole night as a pure, deterministic, fast sim: the game itself. When it merges, the night must be playable: the dead come, skills cast themselves, states land, chains fire, cards deal, elites drop reliquaries, and the Bell-Eater ends it. The design target is the pitch. Read every line of `pitch.md` "Chains", "Ranks, then an Oath" and "First build: locked scope".

## Items, in this order (commit after each)
1. **The world:**
   - Enemy storage as preallocated struct-of-arrays (cap ~600) with swap-remove and a stable `id`.
   - A uniform-grid spatial hash rebuilt each step.
   - Separation, so the dead crowd but don't stack.
   - The arena is a circle (`ARENA_RADIUS`, the iron fence) with the solid obstacles in `rules/yard.ts` (C17, PM-owned; art draws them at the same spots). Collide the hero and the dead with them.
2. **The dead:**
   - Shamblers (slow, many), wraiths (fast, fragile, drift through the crowd), brutes (slow, heavy, knock back).
   - The Grave Knight elite: a big HP bar, a telegraphed cleave, rises from the ground with an `elite-rise` event.
   - The Bell-Eater at 10:00: a boss with two or three telegraphed attacks and a phase at 50%.
   - Spawning rises from graves around the hero, off-screen-ish, with `phase` rising → active → dying for art.
3. **The director:**
   - A spawn budget that ramps over the night, waves and lulls.
   - Elite schedule (2:30, then ~90 s), the boss at 10:00, the dawn pending, exits at 15/20/25 with scaling (D-005).
   - Rite pick at 0:00 as the first pending.
4. **The hero:**
   - Move speed, life, hurt i-frames, contact and attack damage.
   - **Guard** (D-005): Iron skills grant damage reduction per nearby enemy, capped. Show it as `guard01`.
   - Death gives `Pending: ended`.
5. **Shards and levels:**
   - Kills drop shards; pickup radius from `Modifiers`; shards home when close.
   - The XP curve hits about 24 levels by 10:00 for the bot. Prove it in a sim test.
   - Each level sets `Pending: level-up` with `dealCards(...)`. Reroll, banish and pick call back into C13.
   - A kill that drops an elite's reliquary gives `Pending: reliquary` (`rollReliquary`, `availableUnion`).
6. **Nine skills,** each a small module in `rules/skills/<id>.ts`, cast automatically on a cooldown:
   - Each reads its rank, its Oath or Awakened Oath, and `Modifiers`.
   - Each emits `SkillActor`s and `GroundEffect`s for fx to draw, plus `cast` and `hit` events.
   - Ranks 2–5 alternate "hits harder" and "changes shape" (the pitch gives Arc, Candles and Pallbearers verbatim; rules-build writes the copy for the other six, so agree the shape through their `content/skills.ts` as it lands; if absent, follow the same pattern and note it).
   - Every Oath and the three Awakened Oaths are real behaviour, not +damage.
7. **States and chains** (the heart):
   - Graves are `GroundEffect`s left where the Arc kills.
   - Pinned, Candlelight and Named are per-enemy bits in `states` and/or ground (`STATE_BIT`).
   - Implement every leaves/uses pair in the pitch table. Each "use" is a visible, meaningful bonus (examples: the Wheel deals heavy bonus damage to Pinned and shatters the pin; Candles light on graves; the Bell's toll detonates candlelight and echoes on the Named; Pallbearers slam harder in candlelight and crush the Pinned; the Plot rises from graves; Ravens dive the Named first and the Pinned for crits).
   - Emit `state` events when a state lands, and a `chain` event when a use cashes one in, with `first: true` the first time each chain id fires this night.
   - Chain ids and names (short, evocative, sentence case, e.g. "Nailed and broken") go in `game-design.md`.
8. **Union and vow behaviour:**
   - Funeral March: the coffin carries the bell and every slam tolls.
   - Ossuary Choir: choristers repeat your Candle skills.
   - rules-build decides when they are offered or unlocked.
9. **Shrines:**
   - Fonts heal and are far apart.
   - The pyre gives a short beam that melts elites.
   - The storm gives arcs for a few seconds.
   - Open graves spawn the dead until you stand on them; standing seals them with a `grave-sealed` event.
10. **The bot** (`rules/bot.ts`): kites well enough to reach dawn on most seeds with an average build, and picks cards with a simple heuristic.
11. **Tests:**
    - Unit tests per skill, state and chain.
    - `rules/sim.test.ts`:
      - 20 seeded bot nights: no NaN, no stuck pending, an elite at about 2:30, about 24 levels by 10:00, the boss rises, deterministic per seed;
      - step cost at 400 enemies ≤ 2 ms (median, measured in the test, generous margin).
12. **`docs/design/game-design.md`:** every number (speeds, HP, damage, cooldowns, curves, spawn budget, Guard), every chain with its name, and a final "Mismatches for the PM" section.

## Done when
- `pnpm check` and `pnpm build` pass.
- The night at `/?seed=1` is playable with the M0 stubs for art/fx (art and fx draw nothing yet). Verify by sim tests and by `window`-free reasoning, since visuals are not your lane.
- Commits are small.

## Log

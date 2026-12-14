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

### What landed
- **The night plays end to end in the sim.**
  - The dead rise around you (shamblers, then wraiths from 0:45 and brutes from 2:30) in waves that swell and ebb.
  - A Grave Knight rises at 2:30 and about every 90 s after, with a telegraphed cleave.
  - The Bell-Eater rises at 10:00 with three telegraphed attacks (slam, charge, toll) and an enraged phase below half life. Beating it is dawn: leave, or stay for exits at 15, 20 and 25 minutes with harder dead.
  - The Rite is the first choice of the night.
- **All nine skills cast themselves,** with ranks 2–5, each Oath and the three Awakened Oaths as real behaviour. Funeral March (union) and Ossuary Choir (vow) work too.
- **The four states land and all nine chains fire.** Each chain sends `first: true` the first time it fires in a night.
- **Shrines and open graves:**
  - two fonts heal;
  - the pyre melts elites;
  - the storm stone throws arcs;
  - open graves spill the dead until you stand on them and seal them (`grave-sealed`).
- **Levels and choices:**
  - shards home in and level you about 24 times by 10:00;
  - each level deals cards (reroll, banish, pick) through C13;
  - each elite kill opens a reliquary.
- **Guard:** Iron skills give damage reduction for each of the dead pressed against you, up to a cap.
- **The bot** kites, dodges telegraphs, drinks at fonts, seals graves and picks cards. It beats the Bell-Eater on about 12 of 20 seeds.
- **Docs:** every number, the chains table and the mismatches are in `docs/design/game-design.md`.

Commits on `ws/rules-core`:
- `a648acb`: the world, the grid, motion and the nine skills.
- `14928e1`: elites and boss, the director, shrines, the hero, levels and the bot.
- `d9a70f9`: tests and tuning.
- The last commit: Mourning Plate and the docs.

### How to see it
- Run `pnpm test games/graveward/rules`.
  - `skills/skills.test.ts` covers each skill, each state, each chain, the union and the vow.
  - `sim.test.ts` plays twenty bot nights and runs the step-cost bench.
- The browser route `/?seed=1` runs this sim once scenes wire it. Art and fx stubs draw nothing yet.

### Contracts (signatures)
- `createRun(opts: RunOptions): Run` (`rules/run.ts`) implements `Run` from `types.ts`.
  - `step(input, dt)` clamps `dt` to 0–0.1.
  - `choose(choice)` answers the current `pending`.
  - `drainEvents(out)` and `hud()` are as in the contract.
  - `practice` runs the practice yard: 60 of the dead at 5:00 toughness, no rite, no elites, no boss, and you are healed below 25%.
- `RunView` carries extra fields until the contract has them. Read them with `readExtra(view): RunExtra` (`rules/extra.ts`):
  - `telegraphs: Telegraph[]`, where a telegraph is `{ id, enemyId, kind: 'cleave' | 'slam' | 'charge' | 'toll', x, z, yaw, r, arc, len, t, grow }`;
  - `shrineFx: ShrineFx[]`, where a shrine effect is `{ id, kind: 'beam' | 'arc', x, z, x2, z2, t }`;
  - `bossPhase` (0, 1 or 2), `stormT`, `pyreT` and `tier`.
- `botInput(run, out: RunInput): void` and `botChoice(run): Choice | null` (`rules/bot.ts`).
- `SkillActor.part` per skill:
  - Gravedigger's Arc: `swing`, `swing-half`;
  - Coffin Nails: `nail`, `nail-fall`;
  - Hearse Wheel: `wheel`;
  - Passing Bell: `bell`, `ring`, `echo`, `knell`;
  - Last Words: `epitaph`;
  - Pallbearers and Funeral March: `coffin`, `bearer`, `slam` (Funeral March adds `ring`);
  - Murder of Ravens: `raven`;
  - Ossuary Choir: `chorister`, `ring`;
  - Vigil Candles and Grasping Plot draw through ground only (`candle`, `fire-wall`, `plot`, `trench`).
- `ChainId` and `CHAIN_NAME` (`rules/chains.ts`). There are nine chains; the table is in `game-design.md`.
- `xpToNext(level)` (`rules/run.ts`).
- `PRACTICE.crowd` (`rules/director.ts`) is mutable for the step-cost test.

### Verified vs assumed
- **Verified by tests:**
  - each skill casts, deals damage and grows with rank;
  - each Oath and Awakened Oath works at rank 6;
  - all four states land;
  - all nine chains fire with `first: true` exactly once, and never without the skill that leaves the state;
  - Funeral March has two coffins; the Choir sends `vow` and echoes;
  - twenty nights pass with no NaN and no stuck pending;
  - the first elite comes at 2:30 ± 10 s;
  - the median level at 10:00 is between 20 and 30;
  - the boss rises at 10:00 on every night that lives that long;
  - the bot beats the boss on 10 or more of 20 nights;
  - the sim is deterministic per seed;
  - the median step is under 2 ms with 400 of the dead (it measures well under 0.2 ms).
- **Assumed:**
  - The C13 build stub's cards and neutral `Modifiers`. Real rules-build numbers will move the level curve and win rate; the sim thresholds are set with some margin.
  - Rank and Oath copy for six skills (see Mismatches).
  - Nothing has been seen in a browser (not my lane).

### Proposed decisions
1. "Twice the shards" under Open Gate means twice the dead, not twice per kill.
2. rules-core applies the Rite of Salt.
3. The hero regenerates 0.5 life per second.
4. The Bell-Eater has 12000 life, a 4 s grace on rising, and thins the field to 40% while it stands.
5. The practice yard holds the dead at 5:00 toughness.
6. When the Last Words carve kills, the name passes on.

### Open issues
- **The bot loses about 40% of nights,** mostly in the first minute of the boss fight with a weak build, or before 10:00 on a few seeds. The rules are not at fault; the bot is a simple kiter.
- **Some boss fights run 3–4 minutes** with builds that have little single-target damage.
- **Hit events are not pooled.** Each `hit` event is a fresh object. That is fine at today's cost, but it is an allocation in the step.
- `Enemies.find` is O(n) with a hint.
- The Veiled Helm's "see elites before they rise" is for fx; the rising phase is in the view.

### Requests
1. **`.gitignore`:** change `build/` to `/build/`. Today it hides `games/graveward/rules/build/` (C13), so the build stub is not tracked on main. I used a local copy, and a clean checkout cannot compile `run.ts`.
2. **`types.ts`:** add `telegraphs`, `shrineFx`, `bossPhase`, `stormT`, `pyreT` and `tier` to `RunView` (today they are in `rules/extra.ts`).
3. **`types.ts`:** add a `boss: 'rage'` event phase, so art and audio can mark phase two.
4. **rules-build:** keep gear and rite flag ids as `readFlags` reads them (`long-spade`, `veiled-helm`, `mourning-plate`, `pallbearers-tread`, `bell-ringers-rope`, or with a `gear:` prefix). Do not apply Salt in `computeModifiers`.
5. **rules-build:** make the rank and Oath copy in `content/skills.ts` match `game-design.md` for Nails, Wheel, Bell, Last Words, Plot and Ravens, or tell me what to change.
6. **C13:** add `applyRite` and salvage helpers. Today `run.ts` writes `build.rites` and `rerolls++` itself.

### 2026-12-14 · Join pass

The sim now runs on the real build system, and the notes above this entry are history. Where they disagree with this entry or with `docs/design/game-design.md`, they are out of date. In particular: `rules/extra.ts` and `readExtra` are gone (the fields are on `RunView`), `rules/chains.ts` is gone (the nine chains are `CHAINS` in `content/skills.ts`), and the parts `nail-fall` and `knell` no longer exist.

**Joined**
- `run.ts` calls C13 for everything: `dealCards`, `applyCard`, `rerollCards`, `banishCard`, `canBanish`, `salvageReliquary`, `applyRite`, `rollReliquary`, `applyGear`, `applyUnion`, `vowReady`, `skillSlotsUsed`, `endlessMultiplier`. Its own copies are deleted.
- `Modifiers` are folded with `computeModifiersInto` only when the build changes (and when Mourning counts an elite).
- Rites reach the sim through `Modifiers` only. Salt is applied once.
- Every gear flag and `params` value, keepsake effect and rite field is read from `content/` and does what its card says.
- Ranks, Oaths and Awakened Oaths were rewritten to the copy in `content/skills.ts`. The old rules-core ideas that the copy never had (Iron Rain, Black Carriage and the rest) are gone.

**Tests added**
- `rules/promise.test.ts`: one measured check per card in content (skills, ranks, Oaths, use lines, keepsake ranks, gear, rites, the union, the vow). A card with no check fails.
- `rules/review.test.ts`: telegraph fairness with a 0.5 s reaction at the slowest hero speed, the step (long and broken `dt`, a pending choice holds the night), the fence and obstacles, the bell striking once, the Bell-Eater (rises at 10:00 with and without the Veiled Helm, rages once and says so, takes instant kills as a heavy blow), the end of the night (death cause, `dawnAt`), and the reroll button.
- `rules/sim.test.ts`: twenty nights with the real build; thresholds re-measured (13 wins of 20, level 19 to 26, first chain inside three minutes on 18 of 20, three different chains at the median).

**Bugs fixed in this lane**
- A rank-5 bell pushed the dead faster than its own ring moved, so one toll struck the same enemy up to three times. Each toll now strikes each enemy once.
- Last Ride's six-leap cap never counted, so the wheel could leap for ever among the Pinned.
- Fresh graves ignored the Rite of Salt's size.
- The Veiled Helm's warning used to delay the elite; it now starts early, and the Bell-Eater still rises at 10:00.
- Death Knell and Here Lies could one-shot an elite or the Bell-Eater.
- Rage was silent; it is now a `boss: rage` event and `bossPhase` 2.

**Retune (measured on forty bot nights; table in `game-design.md`)**
- Arc 16→21, Nails 9→11, Wheel 20→11 with cooldown 3.2→3.6, Bell radius 7→5.5, Pallbearers 30→44, Ravens 13→24 with cooldown 2.0→1.7, Last Words 24→40 and it carves the Named again when nobody new is in reach.
- The dead: life ramp ×5 linear → ×8 curved (`hpRamp` 7, `hpCurve` 1.3); damage ramp 0.4→0.6. XP square term 0.38→0.55 (level 22 at dawn, was 24).
- The bot picks deep before wide.

**Requests**
- **fx:** part and ground strings are final in `game-design.md` ("What fx draws"). New: `wheel-leap`, telegraph kind `rise`. Gone: `nail-fall`, `knell`. Read `view.telegraphs`, `view.shrineFx`, `view.bossPhase`, `view.stormT`, `view.pyreT` and `view.tier` straight from the view.
- **audio:** `boss: rage` has no cue of its own yet; `route.ts` borrows the rise cue at a higher rate.
- **hud:** use `RunHud.canReroll`, `hp` and `hpMax`, the elite plate in `boss` (`boss: false` for elites), the `hurt` event's `by`, `attack`, `x`, `z`, and `RunResult.death.text` and `dawnAt` on the end screen.
- **PM:** a `HeroView` field for the Grave Shroud's two seconds under the earth; today nothing in the view says the hero is untouchable.

**Open worries**
- The union did not appear in forty bot nights and the vow in five.
- Six Feet Under does not swallow elites; Unkindness needs a Named enemy; Honor Guard blocks one blow every 6 s.
- The win rate is the bot's, not a person's.

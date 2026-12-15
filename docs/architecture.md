# Architecture

## Folders

```
index.html                    <main id="app">, loads games/graveward/main.ts
games/graveward/
  main.ts                     boot: createGame, first scene (shell)
  game/                       ctx type, flow, save, settings, input bindings, touch, pause audio (shell)
  scenes/                     night.ts (the run), title, pause, end (shell); scenes/dev/<lane>.ts galleries (each lane)
  rules/                      pure sim: run.ts, world, director, enemies, elites, skills, ground, bot (rules-core)
    build/                    cards, ranks, oaths, keepsakes, gear, rites, union, vow, modifiers (rules-build)
    types.ts, rng.ts          shared vocabulary and seeded RNG (PM only)
  content/                    data + copy: skills and the nine chains, keepsakes, gear, rites, card text (rules-build)
  art/                        yard, props, hero, the dead, lights, fog, post look (art)
  fx/                         skill visuals, ground effects, state marks, shards, hits, chains (fx)
  ui/                         HUD, level-up cards, reliquary, rite, dawn, end, pause, title panels (hud)
  audio/                      procedural sound + music (audio)
scripts/                      check-boundaries, check-public, (check-dist, gate: shell)
tests/e2e/                    Playwright (shell; later the tester lane)
```

## Layering rules (enforced by `pnpm check:boundaries`)
1. `rules/` imports nothing from the engine, DOM, `art/`, `fx/`, `ui/`, `scenes/`, `game/` or `audio/`, directly or indirectly.
2. `content/` imports only `content/` and `rules/types.ts`.
3. `rules/` never reads the clock or uses unseeded randomness. It uses `rules/rng.ts` and `dt`.
4. The engine is imported only through `@thunderclap-engine/engine[/<subpath>]`.
5. Nothing but the engine save store touches `localStorage`.

## The frame (who calls whom)

```
scenes/night.ts  update(dt = 1/60):
  input ─▶ RunInput (camera-relative) ─▶ run.step(input, dt)
  run.drainEvents(events) ─▶ fx.onEvents · hud.onEvents · sound.onEvents
  run.pending? ─▶ ui.openChoice(pending, choose) ─▶ run.choose(choice)    (the run is frozen meanwhile)
render(frame, camera, alpha):
  camera follows run.view.hero ─▶ art.draw(view) ─▶ fx.draw(view) ─▶ hud.update(run.hud())
```

The run is the single source of truth. Art, fx, HUD and sound only read the run's view and events; they never decide outcomes. A visual that disagrees with the rules is a bug in the visual.

## Contracts

Every contract is code. It sits in the named file, and each stub was written at M0 with its final signature. The owning lane replaces the stub's body; changing a signature needs the PM.

| # | Contract | File | Owner | Consumers |
|---|---|---|---|---|
| C1 | Ids: `SkillId`, `StateId`, `KeepsakeId`, `GearSlot`, `RiteId`, `EnemyKind`, `Trait` | `rules/types.ts` | PM | all |
| C1b | Seeded RNG `createRandom(seed).fork(label)` | `rules/rng.ts` | PM | rules |
| C2 | Build state: `BuildState`, `OwnedSkill`, `Modifiers` | `rules/types.ts` | PM | rules, ui |
| C3 | Per-frame view: `RunView` (struct-of-arrays `EnemyView`, `GroundEffect[]`, `SkillActor[]`, `ShardView` (with `xp`: each shard's worth, more once shards have gathered), `Shrine[]`, `HeroView` (with `untouchableT`: seconds left of the Grave Shroud's time under the earth, 0 when not), and `telegraphs: Telegraph[]`, `shrineFx: ShrineFx[]`, `bossPhase`, `bossHide01` and `bossAbsorbT` (the Bell-Eater's hide: how much it will still let through, and seconds since it last turned damage away; both optional), `stormT`, `pyreT`, `tier`) | `rules/types.ts` | PM | art, fx |
| C4 | Events: `RunEvent` union (cast, hit, kill, state, chain with where the state was cashed in `x`, `z` and the other end of the arc `sx`, `sz`, hurt with `by`, `attack`, `x`, `z`, shard, level, elite-rise, shrine, grave-sealed, union, vow, boss with phase `rise`, `rage` or `dead`, dawn, death, `ward` with `by: WardBy` when a guard, nail, helm or honour turns a blow, and `gear` with `gear: GearProc` when the Headsman's Axe or Mourning Plate fires) | `rules/types.ts` | PM | fx, hud, audio |
| C5 | HUD model + choices: `RunHud` (with `dawnAt`, `hp`, `hpMax`, `chainsFired` so far, `canReroll`, per-slot `endless` ranks, and `boss` as the plate for the Bell-Eater or the nearest elite), `Card`, `Pending`, `Choice`, `RunResult` (with `dawnAt`, `chainsFired` (every chain that fired, where `chainsSeen` is the kinds) and, on a death, `death: { by, attack, text }` with an optional `detail: DeathDetail` (elite or not, where, how many of the dead in reach and on screen, the fall of life and what dealt the blows of the last 10 s); an optional `stats: RunStats` (per-skill damage, kills and chains started/finished, kills by kind, shards, chains by kind, best moment, the timeline of life and dead on screen, and marks for level-ups, elites, reliquaries, the boss and the death); `Run.result?()` gives the same result for a night still in progress, for a night given up) | `rules/types.ts` | PM | ui, shell |
| C6 | `createRun(opts): Run` with `step`, `drainEvents`, `pending`, `choose`, `hud()` | `rules/run.ts` | rules-core | shell |
| C7 | Constants: `ENEMY_KINDS`, `STATE_BIT`, `STATE_COLOR`, `UI_GOLD` | `rules/types.ts` | PM | all |
| C8 | `GwCtx`, `Action` | `game/ctx.ts` | shell | art, fx, ui, audio |
| C9 | `createWorldArt(ctx): WorldArt { draw(frame, camera, view, alpha, time) }` | `art/index.ts` | art | shell |
| C10 | `createFx(ctx): Fx { onEvents, update, draw }` | `fx/index.ts` | fx | shell |
| C11 | `createHud(ctx): Hud`, `openChoice(ctx, pending, choose): close` | `ui/index.ts` | hud | shell |
| C12 | `createSound(ctx): Sound { onEvents, setIntensity, setMood, ui }` | `audio/index.ts` | audio | shell, ui |
| C13 | Build rules: `createBuild`, `dealCards`, `applyCard`, `rerollCards`, `canReroll`, `banishCard`, `canBanish`, `skillSlotsUsed`, `computeModifiers`, `computeModifiersInto`, `endlessMultiplier`, `rollReliquary`, `applyGear` (returns the piece it replaced, which pays `SALVAGE_REROLLS`; a reliquary cannot be turned down: `Choice` has no `salvage`), `applyRite`, `availableUnion`, `applyUnion`, `vowReady`, `dealRites` | `rules/build/index.ts` | rules-build | rules-core |
| C14 | Bot: `botInput(run, out)`, `botChoice(run)` | `rules/bot.ts` | rules-core | shell, tests |
| C15 | Dev scenes: `scenes/dev/<name>.ts` default-exports `(ctx) => Scene`; opened by `?scene=<name>` in dev | `main.ts` | shell | every lane |
| C17 | Yard layout: `ARENA_RADIUS`, `YARD_OBSTACLES` (crypt, trees, monuments, braziers) | `rules/yard.ts` | PM | rules-core, art |
| C16 | Skill data and copy: `SKILLS`, `DEALT_SKILLS`, `STATE_NAME`, and the nine chains (`CHAINS`, `chainFor`) | `content/skills.ts` | rules-build | rules-core, ui |

### Notes on the contracts
- **The rite before the night (additive, pacing pass).** `RunOptions.rite?: RiteId` starts the night with that rite applied and no `rite` pending at 0:00. It must be one of `ritesFor(seed)` (`rules/run.ts`), which returns the same rites the in-night choice would have offered; anything else is ignored and the choice opens as before. Leaving it out changes nothing.
- **What the player can see (additive, pacing pass).** `rules/view.ts` mirrors the night camera (`VIEW`: distance, pitch, yaw, field of view, 16:9) so the director can raise the dead just past the edge of the screen and tests can count the dead on screen (`onScreen`, `screenReach`, `edgeDistance`). If the night scene's camera changes, change `VIEW` with it.
- **The real screen (additive, D-017).** `Run.setView?(shape: ViewShape)` with `ViewShape { aspect, pull }` tells the run the window's shape; `scenes/night.ts` calls it on every resize. `rules/view.ts` builds a `Footprint` from it, read through `World.frame` by the director, the crowd count and the stones. Unset, nonsense, or unpulled within 1% of 16:9 is the reference, so seeds are unchanged.
- **Classes (D-015).** `ClassId` is `'warden' | 'lamplighter' | 'ossuarist'`. A new class also needs the Stormwatch hub told first (it is the `class` field of both events). `HeroView.lanternMend?` is set while the Lamplighter's lantern mends her, for audio.
- **The plan of the night is data.** `content/night.ts` holds the ten stages and the set pieces (`NIGHT_STAGES`, `NIGHT_EVENTS`); `rules/director.ts` plays them. `NIGHT.aliveCap` is the one cap on the dead alive.
- **C17 grew.** `ARENA_RADIUS` is 40 (was 30), with eight more obstacles in the new outer band. Read the bound from `rules/yard.ts`; do not repeat the number.
- **C17 is a map, not a disc (2026-12-14).** The yard is the union of seven district discs (`YARD_DISTRICTS`: court, gate, vaults, rows, wood, mere, field), about 32,800 m², roughly 240 m across. `ARENA_RADIUS` (121) is now only the bounding radius; nothing may clamp or spawn by it. Use `yardDepth(x, z)` (metres inside the edge, negative outside), `clampToYard`, `yardClearWalk`, `districtAt` and `obstaclesNear`. Obstacle kinds grew: `mausoleum`, `obelisk`, `tower`, `pool`. Map coordinates (east = screen right, north = screen up) convert with `mapX/mapZ/mapE/mapN`. `YARD_SHRINES` spread over the districts.
- **Allocation-free hand-off.** `drainEvents(out)` clears and refills a caller-owned array. `EnemyView` is preallocated typed arrays; `count` says how many are live. `id` follows an enemy across swap-removes, so `InstanceList.setKey(i, id)` keeps LOD and history.
- **Gear and rite effects** reach skills in two ways. Numeric effects are fields on `Modifiers`. Rule-breaking effects are string `flags` (for example `'long-spade'` or `'rite:salt'`). `build-design.md` lists every flag and what it does; rules-core implements the consumers.
- **Card copy:** `Card` carries ids only. UI reads the title, body and leaves/uses lines from `content/` by id, so the card's "leaves / uses" lines and the gold chain line (`card.chainsWith`) come from one source of truth.
- **`BuildState.skills` is not the slot count.** The vow (Ossuary Choir) sits in its own slot and is always last; the union is owned as one rank-6 skill in place of its two parts. Count slots with `skillSlotsUsed(build)`.
- **Pooled objects.** Telegraphs, shrine fx, skill actors and drained events are reused by the run. Read them in the frame you get them; copy what you need to keep.
- **Modifiers are folded when the build changes,** not per step (`computeModifiersInto` into one cached object). Rites reach the sim through `Modifiers` only, once.
- **The run is frozen while `pending` is set.** The scene opens the panel once; reroll and banish call `choose` and the run sets a fresh `pending`, which the scene re-opens.

## Scene flow (target for wave 1, shell lane)

```
boot ─▶ title ─▶ night ──(pending)──▶ choice panel (overlay, run frozen)
                   │  ├─ Esc ─▶ pause (transparent; resume / settings / give up)
                   │  └─ death or dawn-leave ─▶ end (summary: time, level, kills, build, chains seen) ─▶ title / again
```

## Input
- Movement is the only verb: WASD, arrows, the left stick, or the touch stick.
- Movement is camera-relative: up on screen is up on screen.
- Choices are made by pointer, number keys 1–3, or pad. `R` rerolls and `B` arms a banish.
- `Esc` / `P` / Start pauses. Swallow the held Esc on resume until it is released (a Hearthwild gotcha).

## Dev routes (DEV builds only)
- `?scene=<name>`: a lane's gallery scene (C15).
- `?seed=<s>`: a seeded night.
- `?bot=1`: the bot plays (shell wires `rules/bot.ts`).
- `window.__gw`: the test handle (shell). It exposes run state for e2e: time, level, kills, pending kind, and `choose()`.

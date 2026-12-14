# ui (wave 3) · Branch: ws/w3-ui

**Owns:** `games/graveward/ui/**`, `scenes/title.ts`, `scenes/pause.ts`, `scenes/end.ts`, `game/styles.ts`, and the gallery `scenes/dev/hud.ts`. For the dusk step the PM also allowed a minimal change in `scenes/night.ts`.

**Goal:** every screen and the HUD at a standard we would ship. A new player learns "you only move, skills cast themselves, states chain" in the first 30 seconds with no manual.

## Safe bands (for fx, art and anyone who draws over the yard)

The HUD owns these parts of the frame. Do not put text, banners or long-lived marks in them.

| Band | 720p and up | Short frames (height ≤ 520 px) | CSS variable |
| --- | --- | --- | --- |
| Top (clock, carried things, boss or elite plate) | 0 to 20% | 0 to 24% | `--gw-band-top` |
| Banner (the one line, the chain tag), middle only | 20% to 32% | 24% to 40% | `--gw-band-banner-bottom` |
| Bottom (orbs, slots, xp), middle only | 79% to 100% | 73% to 100% | `--gw-band-bottom` |
| Half-width of "middle" | 30% each side of centre | 36% | `--gw-band-centre` |
| Toast (what you just gained), right edge | right 27%, 10% to 30% | right 34%, 25% to 52% | `--gw-band-toast-top`, `--gw-band-toast-bottom`, `--gw-band-toast-width` |

- Constants: `HUD_BANDS`, `HUD_BANDS_COMPACT`, `bandsFor(viewHeight)`, `inBands(x01, y01, bands)` in `ui/bands.ts`, re-exported from `game/styles.ts` so fx can import them without touching `ui/`.
- The CSS variables are set on `.tc-overlay` and `.gw-hud`.
- The banner band is only taken while a line or a chain tag is up. The HUD's own damage numbers check that.
- The engine's floats cannot be clipped or re-parented, so the HUD culls a number at birth: it projects the start and the end of the rise and drops it if either is in a band.

## What changed, as the player sees it

**HUD**
- Damage numbers: one number per target (hits inside 0.1 s merge, the same target speaks again after 0.45 s), at most 11 born a second and 14 up at once, small grey chips for small hits, none over the bands or over the Warden. The blow that sets off a chain is the one number in a state colour, and the biggest.
- Carried things: no "Keepsakes / Gear" labels on empty rows. A row shows when you hold something, each chip has its name under it, and a toast says once what a new thing does.
- Skill slots: bigger, with a cooldown shade that drains, a flash when the skill casts, its name over the slot for its first two casts, and a gold ring on both slots plus a bracket between them when they chain, with the state's mark.
- Chain line and tag: sit in the banner band under the plate, larger, in the state's colour. The first time, a second line says which skill sets it up and which sets it off.
- Guard: not drawn until Guard reaches 5% and no teaching prompt is up. Then it shows "27% less hurt", fills to the cap, dims when nothing is close, and one line explains it once.
- First night teaching (`ui/teach.ts`): three prompts in the yard, each goes away by itself. "Move" (ends when you have moved), "Your skills cast themselves" (after the first cast), "<Skill> leaves <state>" (after the first kill). Shown while the save has fewer than two nights.
- DOM cost: every write is behind a cache; flashes use Web Animations with shared keyframes; cooldown and bars use transforms; no `innerHTML` and no forced layout in the loop. The test "writes nothing to the DOM when nothing changed" still holds.

**Panels**
- Dusk: the first rite is its own step before the night. The HUD is away, the yard is still, and each rite card ends with one line on what kind of night it makes. The night starts when you pick.
- Level-up: the chain foot names your skill with its glyph in pale gold; the state chips carry colour and mark; number keys become A / X / Y on a pad.
- Reliquary and dawn: no move key answers a panel. Salvage is the next number after the cards; Leave is 1, Stay is 2. A held key never picks (repeat is ignored and the panel is deaf for 350 ms).
- End: "Chains fired" and "Kinds found (n of N)" are two named numbers.

## Round 2 (after the merge of fx, the rebuilt dead and the new yard)
- `main` merged into this branch (that direction only).
- Boss hide: the Bell-Eater's plate has a thin pale bar under its life (`RunView.bossHide01`). When the hide turns a blow (`bossAbsorbT` under 1.2 s) the line over its name reads "Its hide is closed. Blows glance off." and the life bar dulls. `Hud.update(hud, camera, run.view)` takes the view as an optional third argument; `scenes/night.ts` passes it.
- `RunResult.chainsFired` (contract, authorised): summed from `World.chainCount` in `rules/run.ts`, documented in `docs/architecture.md` (C5), read by the end screen. The UI no longer counts. A night given up builds its result in `scenes/night.ts`, where only chain events are visible: that count is the rate-limited events, lower than the rules' count (see Requests).
- Toasts have their own band at the right edge under the kills; numbers are not born there while one is up.
- Pad: X salvages (reliquary), A leaves (the lit button) and Y stays (dawn). The key caps show the button. X and Y arrive as R and B through `game/pad-keys.ts`, so R and B on a keyboard do the same; neither is a move key.
- Pause and settings: the same full-screen veil as the dusk step, no box. Pause has the three numbers, the build and the four marks side by side. Settings has two groups and drawn sliders.
- What the new yard, dead and fx exposed, and the fixes: the clock and the boss name washed out over pale stone, fire pools and the lit crowd, so the top band and the bottom-centre band now sit on a soft dark fade (stronger while a boss plate is up); chain payoffs landed in a pile ("184 92 92"), so one payoff number speaks for a burst (0.75 s apart); the rite chosen at dusk no longer repeats as a toast in the first second; life read "111 of 110" because the two figures rounded differently.

## Requests
1. **Save flag for teaching** (shell): today the prompts show while `best.nights < 2`. A `taught` flag in the save would be exact.
2. **RunResult.chainsFired**: done in round 2.
3. **Rite at dusk** (PM, rules): the run still opens with `pending = rite` at time 0; the scene shows it as dusk. If the rite should be an option of `createRun`, that is a contract change. Not needed for the player.
4. **fx**: keep banners, rings' labels and any text out of the bands above.
5. **Chains fired on a night given up** (PM, contract): `Run` does not expose the count before the night ends, so `giveUpResult()` uses chain events. A `chainsFired` on `RunHud`, or a `run.result()` for a night in progress, would make it exact.

## Upstream asks (engine)
- `ui.floats`: a clip rectangle or an "avoid" list, so a game does not have to project and cull by hand. Workaround: cull at spawn (above).

## Before / after
All under `docs/design/screens/local/w3-ui/` (git-ignored): `before/` (HUD states and panels at 1280x720, 1920x1080, 667x375; first 30 s at hd), `after/` (the same, plus `first30-*` and `night-*` from a seeded night), `r4/` and `r5/` (round 2 on merged main: gallery, panels, first 30 s and the boss at 1280x720 and 667x375). The critic's frames are in `docs/design/screens/local/critic/`.

## Not verified
- A real gamepad and a real phone: pad mode was driven by setting the input mode, touch by Chromium's mobile emulation.
- "Before" frames of the boss in a real night were not captured before the changes; the gallery's `before/hud-boss-*` and the critic's `night1/t570.jpg` stand in.
- The hide line ("Its hide is closed") was seen in the gallery state `?scene=hud&boss=1&hide=1`, not caught in a frame of a real boss fight; the thin hide bar was.
- Salvage, Leave and Stay on the pad are unit-tested through the mapped keys, not pressed on a pad.

## Answers to fx requests
Done in `ui/hud.ts`: numbers merge per target, are rate-limited (11 a second, at most 14 live, 7 chips), chips are small and grey, chain payoffs are larger in the state colour, and nothing is born inside the bands or over the hero.

## Gate
Round 2: `NODE_ENV=development pnpm check`: 30 files, 535 tests pass. `pnpm build`: ok. `pnpm test:e2e`: 22 pass.

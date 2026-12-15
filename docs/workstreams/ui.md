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

## Round 3 (gear cannot be skipped, the off-screen pointer)
**Gear offers.** The only way out of a reliquary without a piece was Salvage: its button, its number key, and pad X (which arrived as keyboard R). Esc, a click outside, pause (the shell refuses while a modal is up), tabbing away and time never closed it. Salvage is gone. A reliquary ends only by choosing.
- Rules (authorised): `Choice` has no `salvage`; `salvageReliquary` is removed; `applyGear` returns the piece it replaced and pays `SALVAGE_REROLLS` (1) when it replaced a different one. `rules/build/reliquary.ts`, `rules/build/index.ts`, `rules/run.ts`, `rules/types.ts`, `rules/bot.ts`; tests in `rules/build/build.test.ts`, `rules/review.test.ts`, `rules/promise.test.ts`. `docs/architecture.md` C13 and C5; the salvage lines in `docs/design/build-design.md` and `docs/design/game-design.md`.
- Panel: every piece says "You gain" (what it does, and "Does nothing until you own ..." when it needs a skill you lack) and "You give up" (the worn piece by name, what it did, "Salvaged: +1 reroll", or "Nothing: your <slot> slot is empty"). No state hue, no gold.
- Level-up cards cannot be skipped either (the rules take a card, a reroll or a banish; Esc only leaves banish mode). Left as they are.
- Gallery: `?scene=hud&panel=gear` (one replaces, one empty), `gearswap` (both replace), `gearnew` (both empty, one idle), `reliquary` (with a union).

**Pad and keyboard.** Pad X and Y still arrive as R and B from `game/pad-keys.ts`, but untrusted; `padCode` (ui/panels.ts) turns those into `PadX` / `PadY`, so R and B on a keyboard no longer stay at dawn. Reroll and Banish still answer R and B (and X / Y).

**Chains on a night given up.** `RunHud.chainsFired` (contract, authorised), summed from `World.chainCount`; `scenes/night.ts` reads it and no longer counts events.

**Chip numbers** at the boss: lighter bone (`#c2bba8`), a little larger and longer lived.

**Off-screen pointer** (`ui/pointer.ts`). One bone-on-iron mark at the edge of the play area, toward the nearest ready objective that is out of view: an arrow, its name, metres (whole near, fives beyond 30 m). Hidden when the thing is in view, within 6 m, or a panel is up. It keeps out of the top, bottom and toast bands, steps aside from the chain name, and fades while the one-off line is up. Placed 15 times a second; DOM writes only on change; no allocations.

### Proposed field (map lane, PM)
`RunView.objectives?: readonly { kind: string; x: number; z: number; ready01?: number; label?: string }[]`
- one entry per thing worth walking to (shrines, world reliquaries if they become objects, a gate); `ready01 < 1` means spent and not pointed at; `label` overrides the name (`OBJECTIVE_NAME` in `ui/pointer.ts` names `font`, `pyre`, `storm`, `reliquary`, `bell`, `gate`).
- Until it exists the pointer reads `RunView.shrines` (same shape), so it is already live in a night. `?scene=hud&pointer=<bearing>` fakes one 60 m away.
- District names on entering one are not built: they need `districtAt` from the map lane.

## Requests
1. **Save flag for teaching** (shell): today the prompts show while `best.nights < 2`. A `taught` flag in the save would be exact.
2. **RunResult.chainsFired**: done in round 2.
3. **Rite at dusk** (PM, rules): the run still opens with `pending = rite` at time 0; the scene shows it as dusk. If the rite should be an option of `createRun`, that is a contract change. Not needed for the player.
4. **fx**: keep banners, rings' labels and any text out of the bands above.
5. **Chains fired on a night given up** (PM, contract): `Run` does not expose the count before the night ends, so `giveUpResult()` uses chain events. A `chainsFired` on `RunHud`, or a `run.result()` for a night in progress, would make it exact.

6. **Chains fired on a night given up**: done in round 3 (`RunHud.chainsFired`).
7. **Pitch** (PM): `docs/design/pitch.md` line 145 still says "choose one of two items, or salvage both for a reroll". Proposed: "choose one of two items; a piece it replaces is salvaged for a reroll". A DECISIONS entry for "gear cannot be declined" is yours to write.
8. **Pacing** (rules): a replaced piece now pays a reroll every time, so late reliquaries give more rerolls than salvage did. The sim tests pass unchanged; worth a look.
9. **Shell**: `game/pad-keys.ts` could dispatch `PadX` / `PadY` itself; the UI then drops the `isTrusted` test.

## Upstream asks (engine)
- `ui.floats`: a clip rectangle or an "avoid" list, so a game does not have to project and cull by hand. Workaround: cull at spawn (above).

## Before / after
All under `docs/design/screens/local/w3-ui/` (git-ignored): `before/` (HUD states and panels at 1280x720, 1920x1080, 667x375; first 30 s at hd), `after/` (the same, plus `first30-*` and `night-*` from a seeded night), `r4/` and `r5/` (round 2 on merged main: gallery, panels, first 30 s and the boss at 1280x720 and 667x375). The critic's frames are in `docs/design/screens/local/critic/`.

## Not verified
- A real gamepad and a real phone: pad mode was driven by setting the input mode, touch by Chromium's mobile emulation.
- "Before" frames of the boss in a real night were not captured before the changes; the gallery's `before/hud-boss-*` and the critic's `night1/t570.jpg` stand in.
- The hide line ("Its hide is closed") was seen in the gallery state `?scene=hud&boss=1&hide=1`, not caught in a frame of a real boss fight; the thin hide bar was.
- Leave and Stay on the pad are unit-tested through the mapped keys, not pressed on a pad.
- Round 3: the pointer was seen in the gallery only, against a fake view, not walked in a real night on the larger map. Chip numbers were seen in the gallery boss state, not in a real boss fight.

## Answers to fx requests
Done in `ui/hud.ts`: numbers merge per target, are rate-limited (11 a second, at most 14 live, 7 chips), chips are small and grey, chain payoffs are larger in the state colour, and nothing is born inside the bands or over the hero.

## Gate
Round 2: `NODE_ENV=development pnpm check`: 30 files, 535 tests pass. `pnpm build`: ok. `pnpm test:e2e`: 22 pass.

Round 3: `NODE_ENV=development pnpm check`: 34 files, 581 tests pass. `pnpm build`: ok. `pnpm test:e2e`: 25 pass.

## Wave 4: end-of-night report (2026-12-14)
Branch `ws/w4-summary`. The end of a night is now a report: `scenes/end.ts` opens `ui/report-view.ts` in place of the old end panel (`endPanel` in `ui/panels.ts` is left as it was, unused by the scene).

**What the player sees**
- Top: the banner, one sentence on what killed you ("A Brute's touch killed you", "An elite Grave Knight's cleave killed you"), then where, among how many and how fast ("You were out in the open yard, surrounded by 46 dead. Life fell from 26 to 0 in 8 s. Dawn was 02:25 away."), then what dealt the blows of the last 10 seconds, three at most, each with a bar.
- Five tiles: time, level, slain, chains fired, shards. A beaten record turns gold with "New best" and "Was 01:12"; an unbeaten one says "Best 99". Nothing on a first night.
- The night: one chart of life (line) and the dead on screen (area), with marks for level-ups, elites, reliquaries, the Bell-Eater rising, dawn, staying on, and the death. Drawn as SVG and HTML, no image files.
- Your build: a row a skill with rank or Oath, share of damage (bar), damage, kills, chains started and finished. Skills spent in a union stay listed as "Joined into …". Keepsakes, gear and the rite sit in a strip under it.
- The dead by kind, best moment (most slain in 5 s), biggest chain (most in one second), elites put down, life lost, and the chains found with counts; a kind of chain never seen on an earlier night is tagged "New" in gold.
- "Another night" (focused, Enter / A) and "Title" (Esc). On a phone the sheet scrolls and the buttons stay at the foot.

**Where the numbers come from** (rules, deterministic, preallocated)
- `rules/tally.ts` (new) and `rules/tally.test.ts`: the `Tally` on `World`. Fixed arrays; the timeline samples every 2 s and halves itself when full (512 samples); a ring of the last 64 blows taken.
- `rules/types.ts` (contract, additive): `RunResult.stats?: RunStats`, `RunResult.death.detail?: DeathDetail`, `Run.result?()`, and the types they need. Nothing renamed or removed.
- `rules/run.ts`: fills both in `result()`, samples the timeline, marks reliquaries, staying on and the death.
- The UI reads only `RunResult` and content data (`ui/report.ts` is the pure model, `ui/report-chart.ts`, `ui/report-view.ts`, `ui/report-style.ts`).

**Files touched outside the lane** (each small and additive)
- `rules/world.ts`: a `tally` field and five one-line hooks, in `emit`, `hit`, `kill`, `chain` and `hurt`. No rule changed.
- `game/flow.ts`: `EndInfo.prev?: BestNight`, the records as they stood before this night, read before `recordNight`. No save schema change.
- `scenes/night.ts`: `giveUpResult()` uses `run.result?.()` when the run has it, so a night given up has the same stats and the rules' own chain count (this closes Request 5 above).
- `docs/architecture.md`: C5 names the new optional fields.
- `rules/review.test.ts`: one assertion on `result.death` went from `toEqual` to `toMatchObject`, because `death` now also carries `detail`.

**Requests**
1. ~~(rules) Every fresh grave is owned by `gravediggers-arc`.~~ Done in the port below: graves carry their owner.
2. (rules) Damage with no skill (`hit(…, null)`) is shrines only today; the report says "Shrines did the other n%". If another source appears, it needs its own name.
3. (codex lane) "New" on a chain reads `best.chainsSeen`; if the save gains per-skill or per-kind records, the tiles can show them with no change to the rules.

**Proposed DECISIONS.md text** (for the PM)
> The end of a night is a report built from `RunResult.stats` and `RunResult.death.detail`, both optional and counted in the rules by `rules/tally.ts`. The UI does no counting. `Run.result()` gives the result of a night in progress; a night given up uses it.

**Screens** (git-ignored, `docs/design/screens/local/w4-summary/`): `stand3-*` (death at about 01:12), `mid2-*` (death at 07:35), `boss8-*` (death at 09:37), `win1-*` (dawn), `giveup3-*`, `second2-*` and `worst8-*` (a second night, with records beaten and new chains), each at 1366x768, 1920x1080, 667x375 and 390x844.

**Not verified**
- A death to the Bell-Eater and a death after staying past dawn were not seen in the browser (the bot left at dawn in every capture). The marks and words for both are unit-tested.
- A real pad and a real phone: keyboard and Chromium's touch emulation only.
- A build with more than eight skill rows plus beaten records may run a few pixels past one screen at 1366x768; the sheet then scrolls and the buttons stay in view. The largest seen (eight rows, records beaten) fits with 14 px to spare.
- The cost of the tally in a frame was not profiled; it is a handful of array writes a hit and allocates nothing after the run is made.

**Gate** `NODE_ENV=development pnpm check`: 41 files, 630 tests pass. `pnpm build`: ok. `pnpm test:e2e`: 26 pass (two new in `tests/e2e/report.spec.ts`: a death, and a dawn that must fit one screen at 1366x768 and 1920x1080).

## Wave 4: report ported onto main (2026-12-14)
Branch `ws/w4-summary2`: `31e6989` cherry-picked onto main after the Ossuary, pacing round 3, impact fx, audio and perf merges.
- The report carries the Ossuary's remembrance line ("+41 remembrance. 41 to spend in the Ossuary.") as a quiet line under the tiles, in `.gw-rnotes > .gw-end-note` (the Ossuary e2e's hook). `ReportPanelOptions.notes` is a list of `{ text, key, value? }`; after main merged the codex, its "N new in the codex" is the second entry (`data-codex-new`, the codex e2e's hook) in place of the codex's own line inserted into the old panel's DOM.
- `RunResult` keeps both `elitesSlain` (Ossuary) and `stats.elitesKilled` (report); they count the same thing.
- Grave owner (rules, additive): `World.addGrave(x, z, owner = 'gravediggers-arc')`. Potter's Field digs as `grasping-plot`, the Grave Shroud as `null` (no skill). `World.chain` takes an optional `credit` (default `from`) that only the tally reads; the chain event's `from` is unchanged, so the HUD still links the chain's own two skills. `GroundPool.removeOldest(kind, skill?)`: absent skill means any owner, so the grave cap holds for every grave. Tests in `rules/tally.test.ts`.
- `fx/hero.test.ts` negative control ("with the rule off, the same night covers him") failed on main after pacing round 3: seed 1's late night went quiet (3 frames over a tenth with the guard off and on). A scan of seeds 1-5 at 545 s and 598 s: seed 4 at 545 s gives off 41 frames vs on 35, light 3.61 vs 1.08. The control now reads seed 4; the assertions are unchanged.

- `rules/codex.test.ts > counts the slain by kind, the same as the kill events` (red on main after the codex merge): not a rules bug. The codex's count matched `w.kills` (742); the test's slow reader (drain every 7th frame) never read the events of the last few frames, and after pacing round 3 there were kills in them. The test now drains once more at the end; the assertion is unchanged. `rules/tally.test.ts` checks the report's kills by kind equal the codex's.

**Gate** see the commit's report.

## Wave 4: codex and bestiary (2026-12-14)

**What the player gets.** A Codex button on the title (under Begin) and on the pause menu. It opens a full-screen book with four pages: The dead, Skills, Finds, Records.

- **The dead.** Five entries. The selected one stands on a lit plinth, drawn by the same crowd rig the night uses (`createCrowd`), turning slowly, shuffling on the spot and reaching now and then. Drag to turn it by hand. Beside it: name, a line of lore, speed / toughness / blow as five pips each with a word, what it does, how it hurts you, how to handle it, and your record (slain, killed you, first met). An unmet entry is a black silhouette against a lit wall, and reads "Not yet met".
- **Skills.** Every skill in `content/skills.ts` (new skills appear by themselves): school, the states it leaves and uses as state chips, ranks, Oath, Awakened Oath (hidden until a night offers it), the chains it joins, and nights carried / best rank / dawns won.
- **Finds.** Chains (the two skills and the state between them, times fired), unions, vows, keepsakes, gear and rites. Unknown until first seen in a night.
- **Records.** Nights, dawns, longest night, highest level, most dead, most chains, total slain, and slain by kind.
- The end screen adds one line, "N new in the codex", when the night wrote anything in. New entries carry a "New" tag until the book is next closed.

**How it works.**
- Rules: `RunResult.codex?: NightCodex` (met, slain, cards offered, gear, rites, unions, chains fired), filled by `nightCodex(run)` in `rules/run.ts`. "Met" means it came within `MET_RANGE` of you, or you killed it. Tests in `rules/codex.test.ts`.
- Save: version 2 adds `codex`; migration 1 builds it from a version 1 `best`. `game/codex-save.ts` holds the shape, repair and `recordCodex`; a test loads an old save.
- Scene: `scenes/codex.ts` is an opaque scene with its own room, lights and a lens shift so the model sits in the middle of the DOM stage whatever the layout. Opened from pause it sits on top of the pause scene, hides the HUD and the menu, and puts the night's look and projection back when it closes.
- Keys: Up/Down or W/S entries, Left/Right or Q/E pages, Esc back. Pad: d-pad entries, bumpers pages, B back. Touch: tap tabs and entries, drag the model.
- Dev: `__gw.toCodex()` and `__gw.seedSave('some' | 'all')` (`game/codex-seed.ts`).

**Shared files touched (all additive).** `rules/types.ts` and `rules/run.ts` (authorised), `scenes/night.ts` (give-up result carries the codex), `scenes/end.ts` (the one line), `scenes/title.ts`, `scenes/pause.ts`, `ui/menus.ts` (+ test: optional `onCodex`, one button on each menu), `game/flow.ts` (+ test: `codex` state, `toCodex()`, `EndInfo.codexNew`), `game/shell.ts`, `game/dev.ts`.

**Proposed DECISIONS text (for the PM).** "The codex records what a night shows you, not what the game contains. An enemy is met when it stands within 14 units of you or you kill it; a card, gear piece or rite when it is offered; a chain or union when it happens. Skills are always listed; only the Awakened Oath text is hidden. The save is version 2 and carries a `codex` block; version 1 saves migrate."

**Requests.**
- The game canvas is letterboxed to 16:9 on a phone held upright, so the model window there is a short band and the title wordmark clips. The codex fits the model to the band; a real portrait layout is a shell/engine question.
- New enemy kinds need a `DEAD_LORE` entry in `content/codex.ts` (a test fails until they have one).

**Not verified.** A real gamepad or phone (stand-in pad and touch emulation only). Frame time on an integrated GPU (one model and a room; nothing allocates per frame by design, not measured). The three skills another lane is adding were not present in this worktree.

**Port onto main with the Ossuary (2026-12-14).** Cherry-picked onto main after `ws/w4-ossuary`. Both features kept whole:
- Title: Begin the night, The Ossuary (after the first night), Codex, Settings. End screen: the remembrance line, then "N new in the codex".
- Save: one schema, version 2, `{ settings, best, ossuary, codex }`. Main's Ossuary was added inside version 1 (repaired when missing), so `MIGRATIONS[1]` spreads the old save and adds the codex: a v1 save with or without an Ossuary keeps it. Tests: v1 without Ossuary, v1 with Ossuary (round-trips both halves through v2), and the flow writes both at a night's end.
- `RunResult` has `elitesSlain`, `bossSlain` and `codex`; `RunOptions.unlocks` is untouched.
- From pause the book folds tonight so far (`night.giveUpResult()` through `recordCodex`) into a copy for the page only; nothing is saved until the night ends. The pause menu's dark backdrop is hidden behind the book.
- The wall behind the plinth is coursed stone with dark joints, dimmer toward the edges, and flagstones under the plinth. The wall takes no shadow (the model's shadow aliased into stripes there). The dead on the plinth show main's surface texture (same material as the night).

**Still wrong.**
1. Unmet silhouettes show glowing eyes and the Bell-Eater's lit bell: emissive in the dead material, which the codex cannot turn off without an art/dead.ts hook.
2. The Bell-Eater fills about half the window on a tall stage because its plinth sets the width.
3. Unmet silhouettes keep a faint pale edge from the rig's own rim light.
4. The lit wall is a plain grey; it could carry more of the yard's mood.

## Wave 4: modes (2026-12-14)

**What the player gets.** Two buttons under "Begin the night" on the title: "Daily night" (with "N days in a row" beside it while a streak of 2+ is going) and "Practice yard".

- **Practice yard.** A full-screen sheet with the heading "Learn a skill or a union" and the line "Nothing is kept here: no remembrance, no codex, no records." There are three columns: the night (start minute 0:00-9:00, Can't die (on by default), Level-up cards (off by default), the three rites), skills (Off, Rank 1-5, Oath, Awakened, six at most), and keepsakes (0-3, four at most) plus one gear slider per slot. A box under the sheet says what the focused pick does. When Passing Bell and Pallbearers both hold their Oaths, it says the union comes as the night opens, and the reliquary does arrive first thing. An Awakened Oath brings the keepsake it needs. The night starts at the chosen minute with that minute's spawn table, knights and open graves. With Can't die on, a killing blow leaves you whole and a toast says "You would have fallen. Can't die is on." The end screen says "Practice: nothing was kept…" and "You would have fallen N times", and the button reads "Practice again", which repeats the yard. The sheet is remembered for the session only.
- **Daily night.** The sheet shows today's date (local), "One night, the same for everyone today. It pays remembrance.", the starting skill (glyph and blurb), tonight's rule, today's best and streak, and a note that the Ossuary's gifts stay home. It is one seed per local date: FNV hash of the date key through `rules/rng.ts`, no network. There are five rules, data in `content/daily.ts`: the fonts are dry, the dead are quicker (x1.2), two reliquaries per knight, a crowded yard (x1.25), and the knight comes early (1:30). It pays remembrance and fills the codex like a normal night. The end screen adds a gold "Today's best: …" line when the best is beaten (or on the day's first try), with the streak, and "Try again".

**How it works.**
- Rules: `RunOptions.mode / yard / rule`; `RunResult.falls` and `RunHud.falls` (additive). `Director.startAt()` skips past events and holds knights and graves 20 s after a late start. `World.rule` holds the night rule multipliers. Tests are in `rules/modes.test.ts` (14).
- Save: version 3 adds `daily {days, streak, last}` (newest 60 dates kept). `MIGRATIONS[2]` adds it, and a test loads a v2 save. `recordDaily` keeps a best per date (won, then time, then kills). The streak goes up on consecutive dates, resets after a gap, and ignores a clock moved back.
- Flow: `practice(yard)` and `daily(date)` set a plan that `again()` repeats. Practice writes nothing.
- UI: `ui/modes.ts` (pure `yardFrom` / `setYardPick` with tests). The game reads local dates in `game/today.ts`.
- E2E: `tests/e2e/modes.spec.ts` covers a practice night from 8:00 with the union to its end, a daily night to death, and both sheets plus the title at 1366x768 and 390x844.

**Shared files touched (additive).** `rules/types.ts`, `rules/run.ts`, `rules/director.ts`, `rules/world.ts`, `rules/shrines.ts`, `game/save.ts` (+test), `game/codex-save.test.ts` (version assert relaxed to `>= 2`), `game/flow.ts`, `game/shell.ts`, `game/dev.ts` (`saveData()`, `mode()`), `scenes/night.ts` (`run`, `onFall`), `scenes/title.ts`, `ui/menus.ts`, `scenes/end.ts` (`modeLines`, a function appended at the end). `ui/style.ts` (title buttons wrap on a short screen, since five did not fit 667x375), `tests/e2e/codex.spec.ts` (the walk down from Begin passes the two new buttons).

**Proposed DECISIONS text (for the PM).** "Two more modes. The practice yard plays any build from any minute and keeps nothing (no remembrance, codex, bests or daily). The daily night is one seed per local calendar date, hashed from the date with no network. It starts with one dealt skill and one rule from `content/daily.ts`, ignores Ossuary gifts so everyone starts alike, pays remembrance and records the codex, and keeps a best per date and a streak (save version 3)."

**Requests.**
- Save version clash: any other lane that bumps `SAVE_VERSION` needs to chain after 3 when merged.
- `scenes/night.ts` still passes `classId: 'warden'` after `...opts.run`. When class select lands, the class should come through `run` (or win over it).
- The end-report rewrite (`scenes/end.ts`) needs to keep `modeLines` or carry its two lines: practice "nothing was kept" / falls, and daily "Today's best".

**Not verified.** No real pad or phone; pad arrows on sliders were only exercised through keyboard arrows. The first-time Awakened slider was tested in unit tests only. Frame time with a late start was not measured. The title wordmark clips at 390 wide; it looks like the pre-existing 16:9 letterbox noted above, not checked against main.

**Gate.** `pnpm check`: typecheck, lint, boundaries and public all pass. Unit tests: 759 of 761 pass. Two fail, and they fail the same way at main b366bbc without this branch:
- `rules/codex.test.ts` "counts the slain by kind" (665 vs 660 shamblers)
- `fx/hero.test.ts` "with the rule off" (3 > 3)

`rules/codex.test.ts` "is in the result…" and `build.test.ts` "the vow…" timed out once, under load from other worktrees. `pnpm build` passes. `pnpm test:e2e`: 37 of 37 pass, with none skipped.

## Wave 6: menu and panel polish (2026-12-14)

I swept every menu and panel at 390x844, 844x390, 1366x768 and 1920x1080. Screenshots are in `docs/design/screens/local/w6-polish/` (`before/`, `after/`), which is git-ignored.

**Fixed.**
- At 390 portrait, card hands (level up, rite, reliquary) ran off both edges of the screen, so the first card could not be reached. On phones held upright they now stack as one full-width column, with tighter cards and a deal-up intro. Three level-up cards, the Reroll and Banish buttons and the hint fit in 844.
- The title wordmark is capped at `(100vw - 32px) / 8.8`, so all of GRAVEWARD fits at 390.
- At 390, settings, pause and the other two-column sheets (`.gw-cols`) stack into one column. Sliders no longer overlap their labels.
- The daily night is now one centred block capped at about 860 units, not a sheet stretched to the corners. Back and Begin sit right-aligned at 844x390.
- The end panel's build grid uses two columns at 390, so names are no longer cut off.
- `docs/design/ossuary.md`: "The Warden's hand" is now "The gravedigger's hand", and "the warden" in the intro is now "you".

**Left.** On scroll areas, the ossuary at 1920 cuts its last shelf mid-row, and the codex record tiles at 1366 do the same. The dot on the codex Finds tab sits slightly off. On wide phones, the letterboxing comes from the scene, not the UI. The two-card gear offer at 390 sits centred, with an empty band above it.
## Wave 7: codex complete and true (2026-12-14)

**Audit, and what was wrong.**
- Wraith lore said it lunges "late in the night". In fact it lunges from 1:00 at a warden who stands still, and at anyone from 6:00.
- Lore hardcoded "about six/five minutes" and the Bell-Eater's "under half / three times". These are now computed from `NIGHT`, `NIGHT_STAGES`, `LUNGE` and `BOSS`.
- Wraith and Grave Knight lunges were called a "charge" in the death line, the end report and the HUD hurt word. They now say "lunge" everywhere, through `attackWords(by, attack)` in `content/codex.ts`. The Bell-Eater keeps "charge".
- The daily rule "dry fonts" said "The two fonts". The yard now has many fonts, so it says "The fonts will not heal you tonight."
- The four states, the hazards, the warning shapes, the shrines, open graves, the reliquary, the gate, the classes and the modes had no codex page.

**What was added.**
- Each of the dead has a page with:
  - "How it hurts you": each blow by name, with how hard it lands (from its damage over hero life) and its warning.
  - "When it comes": computed from the night tables.
  - "The marks on it": how long a pin holds it (from `pinMul`), the `HEAVY_BLOW` cap on elites, and the state behaviours from the rules.
- A fifth codex section, "The yard", always known:
  - the four marks (who leaves each, and what each user does with it)
  - warnings on the ground (all seven telegraph shapes)
  - thrown headstones and hands from the earth
  - fonts, pyre, storm shrine, open graves, reliquary and gate
  - the classes
  - a night, the daily night (every rule listed), the practice yard and the Ossuary (earning rates from `EARN`)
- All numbers come from the rules and content. Lore and marks carry no digits, and a test enforces this.

**Coverage test.** `ui/codex-coverage.test.ts` reads `HurtAttack`, the Telegraph kinds, `StateId`, `ClassId` and `NightRuleId` from `rules/types.ts?raw`. It fails if any of the following lacks codex words or a report noun: an enemy kind, a blow, a warning shape, a shrine kind, a skill, union or vow (plus `useText` for each state it uses), a chain, keepsake, gear piece, rite, class or daily rule. It also checks that the tally's `ATTACKS` matches `HurtAttack` and fits in 3 bits. It builds a death by every blow of every kind, elite and not, through `buildReport`.

**Shared files touched.**
- `rules/run.ts` (`deathText` uses `attackWords`)
- `rules/tally.ts` (`ATTACKS` exported)
- `ui/report.ts` (`ATTACK_NOUN` replaced)
- `ui/copy.ts` (`ATTACK_WORD` derived from the codex; the death tip)
- `ui/hud.ts` (`hurtFlash` takes `by`; this adds no allocation)
- `content/daily.ts` (the dry-fonts text)
- `tests/e2e/codex.spec.ts`

**Requests.**
- Gear copy still hardcodes numbers that `params` do not hold (Headsman's Axe "10% slower", Mourning Plate "30% more life"). The gear lane should move them into `params`.
- The unions lane: new unions and vows need `blurb` and `useText`, and the coverage test will say so.

## Wave 7: codex follow-up (2026-12-14)
- The wraith's "When it comes" no longer says "From 1:00" twice. A test checks that no page says the same time twice.
- State pages in the yard section now have a proper heading (the state's name), with the mark chip under it.
- Gear copy is now written from each piece's own `params` and `mods` in `content/gear.ts`. `SOURCE` entries take `text`/`cost` as functions, and `GEAR` resolves them to strings, so consumers are unchanged and the resolved strings are byte-identical to before. The coverage test now fails when gear copy says a number (digits, percents, or words like "twice", "a third", "ten") that the piece's data does not hold.
- Not done: the daily rule copy ("a fifth faster", "1:30") still hardcodes its numbers.
- Branch was not merged with main: auto mode blocks `git merge main`. This work is on top of 4120982.

## Wave 8: copy fixes (2026-12-14)
- Chain banner: a union that cashes in its own state no longer names itself twice ("Breaking Wheel sets it up. Breaking Wheel sets it off."). The line comes from `chainHalvesLine` in `ui/copy.ts`, which names the two skills the union joins ("Coffin Nails and Hearse Wheel, joined, set it up and set it off."). A unit test runs every union and vow against every skill, on both ends, and fails if a line names one skill twice.
- Daily rules: `content/daily.ts` writes each line from its own `params` (and `PLAIN_FIRST_KNIGHT`, held equal to the director's `firstElite` by a test). The coverage test now also reads daily copy, including clock times such as "1:30" and "a fifth", and fails on any number the rule's data does not hold.
- `tests/e2e/codex.spec.ts`: the pad press is held and released across animation frames, not 120 ms of wall clock.
- `index.html`: an inline SVG favicon (a bone headstone on iron, bronze ground line), so the site no longer asks for `/favicon.ico`.
- Shared files touched: `ui/hud.ts` (calls `chainHalvesLine`), `content/daily.ts`, `index.html`, `tests/e2e/codex.spec.ts`.

## Wave 8: polish, report fit, keeper credit, gear sounds (2026-12-14)
**The report fits.** `ui/report-style.ts`:
- The sheet's height is capped at the window minus the safe area, not `100vh - 12px` inside the host's modal padding. The host keeps only the safe-area padding top and bottom (a second selector outranks the engine's touch-size host padding). Before this, the sheet sat 2 px past the bottom of a phone screen.
- Wide screens (`min-width: 1001px` and aspect ≥ 3:2, so 1366x768, 1280x720 and 1920x1080) pack closer, and the fullest possible dawn fits on one screen. Before, it ran 99 px past at 1366x768.
- Chains get a wider column and the skill share bar a narrower one, so no chain or skill name is cut short with an ellipsis. Before, "The bell knows the name" and "Carried by candlelight NEW" were cut.
- Phones (844x390 and 390x844) scroll inside the sheet, and the buttons stay fixed on screen.

`tests/e2e/report-fixture.ts` builds the fullest report: a real seed-7 night, with every slot, union, vow, gear piece, keepsake, rite, chain kind, record and note. `tests/e2e/report-layout.spec.ts` shows it through the real panel host at 1366x768, 1280x720, 1920x1080, 844x390 and 390x844. At each size it fails if:
- anything runs past the sheet across;
- any text is cut short;
- the sheet leaves the window;
- the desktop sizes do not fit on one screen;
- either button is not fully on screen.

Where the sheet scrolls, it checks that the last line can be scrolled to above the buttons.

**Gravekeeper credit.**
- Graves the Ossuarist's Gravekeeper digs are marked `keeper` (in `rules/pools.ts`).
- Chains from them count in a new `RunStats.keeperChains`, not in any skill's row. Before, they were credited to nobody, and the report showed them as "Fresh graves".
- The report adds the line "Your Gravekeeper's graves started N chains."
- The "Fresh graves" row now says what really dug them: the Sexton's Ledger, or "your other skills".

**Gear sounds.**
- The rules emit `{ type: 'gear', gear: 'headsmans-axe' | 'mourning-plate', x, z }`. The axe's emit is folded to one per 0.1 s.
- In audio:
  - `gear.axe` is a swish, chop and thud. Payoff tier, gate 0.25 s with a burst of 3.
  - `gear.plate` is a knock and a warm flare. Must tier, event gate.

**Contract additions for the PM** (`rules/types.ts`, additive):
- the RunEvent `gear`;
- `type GearProc`;
- `RunStats.keeperChains?: number`.

**Shared files touched.**
- `rules/types.ts`, `rules/world.ts`, `rules/run.ts`, `rules/tally.ts`, `rules/pools.ts`
- `rules/skills/{hound,plot,candles}.ts`
- `rules/promise.test.ts`, `rules/tally.test.ts`
- `audio/bank.ts`, `audio/route.ts`, and their tests

**Not verified.** I have not heard the two new sounds by ear. They follow the bank's recipes and pass the bank and route tests.
## Wave 9: one panel at a time, places, chain payoffs (2026-12-15)
- **Stacked panels.** A panel under another (its host made inert by the engine stack) is hidden, so the top one reads alone over its scrim. Under any panel the HUD's words and the damage numbers are hidden (the frame stays dimmed). A level-up, rite or reliquary choice that comes due while the pause menu is open waits until it closes (`openChoice` in `ui/index.ts`).
- **Text overflow guard.** `ui/overflow.ts` (`textOverflows`) flags headings, titles and buttons whose text runs past their own box or their card. `window.__gwOverflows()` now returns layout and text overflows together, so every e2e fails on clipped words. The class card name scales with its card (container units, title case) and fits at 360 px. `tests/e2e/class.spec.ts` checks every name at 360x800 and 390x844.
- **Edge arrows.** The first time the mark points at a Font, Pyre, Storm shrine or reliquary in a session, it says what the place is for under its name for 9 s (`OBJECTIVE_WHY`). The pause menu has an "Arrows at the edge" line naming all three shrines. Damage numbers keep out of the mark's box. The mark gives way to the first-night prompts low in the middle.
- **Chain payoffs.** All the hits a chain's second skill deals near where it fired, within 0.45 s, are one number in the chain's state colour (the only hue it uses, per D-010). Its size grows with that sum against the running average hit, in four tiers (`payTier`), from a little bigger than a hit to the biggest number on the screen.
- **Smaller.** A greyed Banish with banishes left says "Only new skills and keepsakes". "Vow earned" says the skill "is offered when you next level up". The daily night names who walks it ("The Lamplighter starts with ...", "You walk as the Lamplighter, the class you chose last."). Card focus and hover is a bone ring at every size; gold on a card means a chain only. On touch screens a sticky hover no longer rings a second card.
- **Shared files touched.** `game/dev.ts` (`__gwOverflows` adds text overflows), `game/shell.ts` (passes `heroClass` to the daily panel), `tests/e2e/class.spec.ts`.
- **Requests.** Dev `__gw.pause()` should respect `stack.hasModal`, as the shell does. The UI now defers a choice over pause either way.

## Wave 11: the Bell-Eater seen on a phone, quieter numbers, no white blots, axe level (2026-12-15)
- **Boss framing while it winds up (phone only).** `scenes/framing.ts` `frameWarning` (pure, allocation-free, tested) works out how far across and how far out the camera must go to hold the Warden, the Bell-Eater and its warning area (slam disc, toll ring, the far end of a charge lane) inside 88% of the screen width. `scenes/night.ts` eases into it while a boss telegraph winds up and out after (8/s in, 1.2/s out), on top of the w9/w10 boss framing. Pull is capped at 1.3 x the boss distance. It only runs when the phone pull is above 1, so desktop is unchanged.
- **Edge arrow.** If the attack still cannot fit (or sits under the boss plate), `ui/warn-arrow.ts` puts an ash-white arrow at the screen edge, pointing from the Warden to the attack, named "Charge" or "Toll" (codex words). Bone-white and soot like the telegraphs (D-010): no state hue, no gold. It beats gently (off with reduced motion) and hides under panels.
- **Measured** (seed 4242, 390x844, a script holding arrow keys to kite the bot away during the boss): Warden charge windups off screen went from 38 of 130 samples, none pointed at, to 1 of 145, and that one had the arrow. Lamplighter: 0 of 119. Without kiting the bot keeps the boss in view at both sizes, before and after.
- **Numbers under the Bell-Eater.** While it is up, hit, crit and chip numbers are smaller and greyer (`BOSS_HIT_FLOAT` 0.75, `BOSS_CRIT_FLOAT` 0.95, no crit pop or glow; crits were 1.6 x with both), and at most 8 are live (14 away from it). Chain payoffs stay in their state colour, the one exception, at 0.9 to 1.0 x (they were 1.35 to 2.6 x, with the crit pop), so never bigger than a normal hit away from the boss. Normal play is untouched.
- **White blots.** The bright patch at 5:00 on a Lamplighter night was a volley of crits on a packed crowd: 12 bone-white sparks (3 x bright, bloom) per crit plus a star each, stacked on one spot. `fx/index.ts` now has a white-patch budget at all times: our own white sparks (hit, silver, storm, shard) within 2 m of a recent burst share 30 particles, draining over 0.3 s; a crit's star shows only if its sparks did. One crit, or crits apart from each other, keep their whole burst. Test: `fx/white-patch.test.ts`.
- **Gear sounds (rendered offline, peak / RMS / loudest 50 ms, dBFS).** `gear.axe` was -6.6 / -23.2 / -18.9: louder than every chain cue (-7.4 to -8.9 peak) and level with the boss's charge warning, and up to 3 a second. Now gain 0.4, gate 0.35 s with a burst of 2: -9.4 / -26.0 / -21.7, 0.42 s. `gear.plate` (-9.4 peak, 0.55 s, at most one per 0.3 s) was fine and is unchanged.
- **Boss fps** (headed, 1366x768 DPR 2, seed 4242, Warden, 30 s of frames once the Bell-Eater is up): before 60.0 fps, p95 18.0 ms, p99 18.6 ms; after the same.
- **Shared files touched.** `scenes/night.ts`, `scenes/framing.ts` (+test), `ui/hud.ts` (+test), `ui/index.ts` (`Hud.root`, optional), `ui/style.ts` (`.gw-warnarrow` rules), `fx/index.ts` (+`fx/white-patch.test.ts`), `audio/bank.ts`. New: `ui/warn-arrow.ts` (+test).
- **Still wrong (not mine).** At 390 the boss kicker "Its hide is closed. Blows glance off." overlaps the "Rite of Mourning" line top left. A tier-4 chain payoff away from the boss (e.g. "168") is still the biggest thing on a phone screen.

**Proposed DECISIONS text (for the PM).**
> D-0xx Boss warnings stay in view. While a Bell-Eater attack winds up, the camera holds the Warden, the boss and the attack's area in view on a narrow screen (up to 1.3 x pull); if it cannot, an ash-white edge arrow names the attack and points at it. Desktop framing is unchanged. While the boss is up, damage numbers are small and grey, and a chain payoff is never bigger than a normal hit; the warnings are the loudest thing. Our own white sparks share a fixed budget per patch of ground at all times, so no burst can white out the dead under it.

## Wave 12: choices that wait for a wind-up, one card selected, gold for the best fit (2026-12-15)
- **Level-up waits for a wind-up.** `rules/hold.ts` (pure, tested): a level-up or reliquary choice that comes due while an elite's or the Bell-Eater's wind-up (or an elite's rise mark) is pending within 8 m of the hero waits for it to land, up to 2.5 s. It also waits 1.5 s after an elite or the Bell-Eater rises, so their warning is seen first. The night keeps running while it waits. The common dead never delay a choice (that shifted the pace tests). `rules/run.ts` `openNext(dt)` calls `holdChoice`; the dawn and the midnight rite are not held. Deterministic: same seed, same moment.
- **One card selected.** On desktop the mouse moves focus (`showPanel` pointermove), and only the focused card or button wears the ring. Hover has no look of its own. On a touch screen no card is shown as chosen before it is touched.
- **Gold is the best fit only.** Of a hand, only the card whose line names the most of your skills is gold (a new skill beats a rank, and a rank beats a keepsake, on a tie). Its foot says why ("Best fit: works with 3 of your skills."). Other cards that fit keep their line in plain parchment. The lede says "Gold marks the best fit for your skills." (`bestMatch`, `fitCount`, `bestWhy` in `ui/panels.ts`).
- **Copy.**
  - Whetstone said "Carvings deal X% more". It now says "Skills that mark an enemy deal X% more."
  - The Ossuarist was called "hard to kill", which is untrue with life 105 against the Warden's 100. He is now "Slow. Buries the dead around him, then mends and fights from their graves."
  - The mend tag by the life orb said "+N". It now says "+N life from shards" until the one-time line has explained it, then "+N life".
- **End screen.** After a plain night the screen offers "Again as the Warden" (or whichever class you played), "Choose class" (the title, opened on the class choice) and "Title". A practice or daily night keeps its own buttons.
- **Touch.** Key caps (1 to 3, R, B, Esc) are hidden on touch screens unless a pad is in use.
- **Layout.**
  - The edge arrow and its words used to sit inside the banner band. When they would, they now sit just under it, so the chain name never covers "Font".
  - On a phone held upright, the elite or boss plate takes its own row under the top line, so "Its hide is closed. Blows glance off." no longer runs over the rite's name.
- **Shared files touched.**
  - New `rules/hold.ts` (+test). Changed `rules/run.ts` (the choice hold) and `rules/promise.test.ts` (Whetstone copy).
  - `content/keepsakes.ts` and `content/content.test.ts` (Whetstone), and `content/classes.ts` (Ossuarist).
  - `game/flow.ts` (`toClasses`, `title({ choose })`, +test) and `game/shell.ts` (the 'classes' end action).
  - `scenes/title.ts` (`choose` opens on the class choice) and `scenes/end.ts` (the buttons).
  - `ui/shared.ts` (the `onEnd` action gains 'classes').
  - `tests/e2e/night.spec.ts` and `tests/e2e/report.spec.ts`: the end button is matched as "Another night" or "Again as …".

**Audio: the mix keeps its own budget (PM asked, w12).** `audio/night.test.ts` counted 27 sounds in one second once the hold moved the seeded night; the cap of 26 is a real limit, so the mixer now enforces it instead of the test hoping. `StartCap` (in `audio/limit.ts`) allows at most `STARTS_PER_SECOND` = 26 one-shots in any sliding second. Each sound leaves room for what matters more (`CAP_RESERVE` in `audio/index.ts`): the yard's noises go first, then states, blows, deaths, casts, the ground hazards landing, the payoffs, the rest of what must be heard. A warning (`warn.*`) leaves no room and, when a second is full, waits in `Deferred` and starts the moment there is room. It is never dropped, and nothing else starts while one waits. Tests: `StartCap` and `Deferred` in `limit.test.ts`; in `index.test.ts`, a flood of every sound keeps every second at 26 or fewer and plays the same warnings as a quiet yard, each less than a second late, and the warning gates fit the queue.

**Proposed DECISIONS text (for the PM).**
> D-0xx Choices wait for warnings. A level-up or reliquary choice never opens over a pending elite or Bell-Eater wind-up near the hero, nor in the 1.5 s after an elite or the Bell-Eater rises. It waits up to 2.5 s, with the night running. Gold on a level-up card marks the one best fit for your skills, with a plain reason. Other fits are told in plain colours.

## Wave 13: nothing over the hero, gold that leans to the class, a quieter HUD (2026-12-15)
- **Nothing stands over the hero.** New `ui/keepout.ts` projects the hero's 1 m pocket, 2.3 m tall, into a padded screen box (`heroKeep`).
  - Pointer to places: in the middle column, above the HUD band and below the banner band, the mark slides to the side the way leans. If it would still meet the hero (a narrow frame, long words), it waits hidden until it would not.
  - Grave Knight and Bell-Eater names: the name hangs under the great one's feet when the hero is above it on screen, so its run at you never comes up through the words. Otherwise it goes over its head. Names keep off the hero, the pointer and each other. They step up or down to the nearest free place, keep between the top and bottom bands (clear of the boss and elite plates), and slide in from the side of the frame. A moved name drops its tail. With nowhere free, the name waits. Edge marks step along the edge off the pointer.
  - Banner line and chain tag: each has a top home under the top band and a low home just over the skill bar. When the top home would cover the hero, the line takes the low home (`data-low`), and so does the chain tag (it prefers the low home). Neither takes the low home while a first-night prompt stands there.
- **Gold leans to the class.** `matchScore` adds a bonus to a rank of the skill the night began with (`FIT_OWN` 6), a card that works with it (`FIT_WITH_START` 3) and a skill of its school (`FIT_SCHOOL` 1). The foot says why, truthfully: "Best fit: grows Hearse Wheel, the skill you began with." or "Best fit: works with Gravedigger's Arc, your first skill, and 2 more."
  - Sim (rules `pace` + `plainDriver`, 8 seeds per class, a bot that always takes gold). Columns are the first skill's share of damage, then the mean night length:

    | Class | No lean | 5/3/1 | 8/4/2 | 13/5/2 |
    |---|---|---|---|---|
    | Warden | 8% / 413 s | 35% / 406 s | 34% / 394 s | 77% / 355 s |
    | Lamplighter | 34% / 566 s | 39% / 575 s | 41% / 575 s | 45% / 600 s |
    | Ossuarist | 20% / 535 s | 36% / 515 s | 37% / 483 s | 46% / 444 s |

    The strong lean made gold a trap: the Warden and Ossuarist died sooner. The light lean gives every class's first skill about a third of the damage at little cost. Shipped 6/3/1, between the two light rows, so a rank of the first skill beats a new skill that fits only one other skill.
- **HUD noise.**
  - The "+N life" tag shows only for a real mend: at least 3 life and 3% of your life, and at most once in 5 s. The life orb still glows for smaller mends.
  - No browser tooltips in play: skill slots, gear and keepsake chips and the rite now carry `aria-label`, not `title`.
  - Reliquary with an empty slot: "Nothing: your armor slot is empty" (and the lede no longer promises a salvage that cannot happen).
  - Class cards: each stat chip has a small bar scaled across the three classes, and its aria-label gives the reference ("Life 80, the least of the three").
- **Phone stick.** The ring is 76 px with a faint thin border and no fill. The knob is 30 px at a quarter alpha and travels 30 px.
- **Choose, then begin (the user's ask).** The class choice no longer starts the night on a click. A click, a tap, a number key, the arrows or the stick only select. The figure in the yard turns to that class, and its card takes the gold border; the others dim a little. One gold button, "Begin the night", starts the night as the selected class. Enter or a pad's A presses it, and a double-click on a card (mouse only) also begins. A tap never begins. Esc and Back go back. The choice opens on the class picked last, already selected, so returning players press Enter once. On a phone the button sits under the cards, 48 px tall and most of the width. On a short landscape screen it stays fixed at the lower left. Its key cap (Enter / A) replaces the old hint line. Hovering no longer moves the focus, so the figure only turns on a choice. Unit tests are in `ui/classes.test.ts`. The e2e tests are `beginNight` in `tests/e2e/helpers.ts` and `tests/e2e/class.spec.ts`, which adds a phone test: a tap selects, a second tap does not begin, and the button is under the cards and in view.
- **Damage-number colours (D-022) audited, no change.** Ordinary hits are ash (`HIT_COLOR` #d9cfb8, crit #fffaf0, chip #c2bba8). Only chain payoffs (`PAY_FLOAT`, `BOSS_PAY_FLOAT`) take a state's colour, which D-022 allows. The critic's blue 169/74 and orange 16/1196 were payoffs.
- **Shared files touched.**
  - `scenes/night.ts`: the pointer's box is passed to the threat marks.
  - `ui/index.ts`: `Hud.pointerBox`.
  - `game/styles.ts` and `game/touch.ts` (shell lane): the stick look and its drawn travel only (`STICK_DRAW_RADIUS`); the input radius is unchanged.
  - `tests/e2e/threat.spec.ts`: a knight's name may now be 'under'.
  - `scenes/title.ts`: `onFocus` became `onSelect` (choosing turns the figure); `onPick` still begins.
  - `tests/e2e/helpers.ts` and `tests/e2e/class.spec.ts`: they now press "Begin the night" after choosing.
  - `tests/e2e/ossuary.spec.ts`: a skill slot's name is now read from `aria-label` (tooltips are gone).
- **Level-up on a phone held sideways.** The best-fit reason is now a line longer, which pushed Reroll 3 px off a 667x375 screen. On short screens the level-up panel now sets the gold box tighter, with a smaller heading and gap, which leaves 14 px to spare (5 px before).
- **Screens.** In `docs/design/screens/local/w13-ui/`: nights at 1366x768 and 390x844 for the Warden and the Ossuarist, the level-up and reliquary panels, and the class choice before and after the change (`before-*-classes.png`, `after-*-classes*.png`). Read cold: the banner line and the chain tag clear the hero in every frame, and so does the pointer. One frame showed a knight's name cut at the left edge; it is now kept in.

**Requests.**
- Art lane: on a phone held upright, the camera should leave more room south of the hero. The stick, the skill bar and the low banner home all live there, and the lunge lanes run into it.
- Shell lane: please review the stick look in `game/styles.ts` and `game/touch.ts` and take it over.
- The teaching card ("Your skills cast themselves") sits in the low middle; it is not this lane's to move, but it can cover a crowd coming up from the south.

**Proposed DECISIONS text (for the PM).**
> D-0xx The hero's ground is kept. No label (pointer, great one's name, chain banner or chain tag) is drawn over the hero, his 1 m pocket, or the space above him. Labels move to the side or to the band over the skill bar, keep clear of each other, and wait when there is nowhere free. A great one's name hangs under it when the hero is above it on screen. Gold leans lightly to the class: a rank of your first skill, a card that works with it, and its school count for more, and the reason line says so. Choosing a class only selects it and turns the figure; one gold "Begin the night" button (or Enter, or a pad's A) starts the night. A tap never begins.

# shell (wave 1) · Branch: ws/shell

**Owns:**
- `index.html`
- `games/graveward/main.ts`
- `games/graveward/game/**`
- `games/graveward/scenes/*.ts` (night, title, pause, end; not other lanes' `scenes/dev/*.ts`)
- `tests/e2e/**`, `playwright.config.ts`
- `scripts/check-dist.mjs`, `scripts/gate.*`, `scripts/e2e-lock.*`
- `.github/**`
- `package.json` (scripts and dependencies)
- `docs/testing.md` (add detail, keep the table)

**Contracts:** you own C8 (`GwCtx`, `Action`) and C15 (dev scenes). You consume C6 (`createRun`), C9–C12 (`art`, `fx`, `ui`, `audio`) and C14 (bot).

**Goal:** the frame of a finished game. Boot, title, a night, pause, end, and again, all solid on keyboard, pad and touch. Behind it sits the test and ship machinery every other lane relies on. Graveward must feel like a product from the first click, even while the other lanes' parts are still stubs.

## Items
1. **Boot** (`main.ts`):
   - `createGame` options: `crash: true`, plus `installCrashScreen` for throws outside it (see last-rune `main.ts`).
   - The no-WebGPU path (`?nogpu` in dev forces it).
   - Fonts via `@fontsource` (bundled; no network). Suggested: Cinzel for display and Alegreya Sans for body. Add the dependencies. Expose them as CSS vars for the hud lane (`--gw-font-display`, `--gw-font-body`).
2. **Flow** (`game/flow.ts`): one object that owns every scene change and every save write. Title → night → end → title/again. Held input must not cross a scene change.
3. **Title scene:**
   - A slow camera drift over the yard (art draws it; use `createWorldArt` with an empty `RunView`).
   - "Begin the night", Settings, and a version stamp (`__APP_VERSION__`).
   - Title text comes from the hud lane's panel when it merges; until then a minimal DOM panel via `ctx.ui.stack.push`.
4. **Night scene** (`scenes/night.ts`, already wired at M0):
   - Keep the wiring; harden it.
   - Camera: follow with a slight look-ahead and a smoothed follow; resize-safe.
   - Choice panels open via `openChoice`; reroll and banish re-open with the new pending.
   - The game freezes while a panel is up (`run.pending`).
   - Death or dawn-leave goes to the end scene with `RunResult`.
5. **Pause:**
   - A transparent scene with one panel: resume, settings, give up.
   - Pause audio with `ctx.audio.pause()`.
   - Pause on tab hide.
   - Swallow the held Esc on resume until it is released (Hearthwild `game/ctx.ts` has the pattern).
6. **Input and touch:**
   - Bindings live in `game/input.ts`.
   - Touch: a left-half floating stick via `createTouchZones` (or Hearthwild's `ui/touch.ts` pattern), feeding the same actions.
   - Choices are tappable.
   - Keep a keep-out area for the HUD and expose it as CSS vars.
7. **Settings and save** (`createSaveStore`):
   - Settings: master/music/sfx volume, screen shake on/off, damage numbers on/off, reduced flashes.
   - Best night: longest time, highest level, chains seen (the codex seed for vows later).
   - Show `persistent === false` honestly in settings.
8. **Dev:**
   - `?seed=`, `?bot=1` (drive the run with `botInput`/`botChoice` from `rules/bot.ts`), `?speed=4` (sim speed).
   - `window.__gw`: `{ scene, time, level, kills, hp, pending: kind|null, choose(choice), seed }`, all behind `import.meta.env.DEV`.
   - The overflow probe `window.__gwOverflows` ships in every build (see Hearthwild).
9. **Gates and tests:**
   - Port Hearthwild's `playwright.config.ts` (two servers: prod preview and dev with `NODE_ENV=development`), `tests/e2e/ports.ts` (hashed ports, 5300–5399), `fixtures.ts` (fail on a console error or overflow) and `helpers.ts` (`tap` held across frames).
   - Specs:
     - `boot.spec.ts`: prod boots to title, no errors.
     - `night.spec.ts`: a seeded bot night at `?speed` reaches a level-up, a reliquary and the end; every pending is answerable by keyboard.
     - `dev-scenes.spec.ts`: each `scenes/dev/*.ts` opens without errors.
   - `scripts/check-dist.mjs` (port Hearthwild's, rename the handles to `__gw`) goes into `pnpm build`.
   - `scripts/e2e-lock`: a machine-wide lock file so only one Playwright run at a time uses the browser. The specs or the config acquire it, with a wait queue and a stale-lock timeout.
   - `pnpm gate`: build + check + the e2e suite under the lock.
10. **CI and Pages:** `.github/workflows/ci.yml` (check + build on push/PR) and `pages.yml` (build and deploy `dist/` on push to `main`). They do nothing until the repo has a GitHub remote; the PM decides that.

## Done when
- `pnpm check` and `pnpm build` (with `check:dist`) pass.
- Your three specs pass once under the lock.
- Screenshots of title, night, pause and end at 1280×720 and 667×375 are read cold.
- Commits are small, and nothing is left uncommitted.

## Log

### What shipped
- **Title:** the yard drifts behind "Graveward", the tagline, Begin the night and Settings, and
  the best night. A version stamp sits bottom right. Enter begins.
- **Night:**
  - Smoothed isometric follow with a little look-ahead.
  - Shake on a hit, an elite's rise and the Bell-Eater's rise. Off with Screen shake off, halved
    with Fewer flashes.
  - Choices go to `openChoice`, and the run holds while one is open.
- **Pause** (Esc, P, pad Start, the touch pause button, or leaving the tab):
  - Resume, Settings, or Give up the night, which asks first.
  - Esc resumes, and the held key does not reopen it.
  - Music keeps playing under the menu.
- **End:**
  - Three titles: Dawn (won), The dead took you (died) and You left the yard (gave up).
  - A plain line on why it ended, and stats for time, level and the dead put down, each with
    "New best".
  - The chains seen this night.
  - Another night (focused) and Title.
- **Settings:**
  - Volume, Music and Sounds sliders.
  - Screen shake, Damage numbers and Fewer flashes toggles.
  - An honest note when the browser does not keep saves.
  - Two columns on a phone.
- **Touch:**
  - A floating stick anywhere below the top band (`--gw-keepout-top`).
  - A round pause button, shown only in a night on a touch device.
- **Save:** settings and best night (longest time, highest level, chains seen) through the
  engine save store. Toasts appear when saves are not kept or were recovered.
- **Crash:** `installCrashScreen` on a boot error, and the engine's own message when there is
  no WebGPU.
- **Dev** (inert in production; `check:dist` proves it):
  - Routes: `?seed`, `?bot=1`, `?speed=1..64`, `?scene=night|<dev scene>` and `?nogpu`.
  - The `window.__gw` handle.
- **Gates:**
  - The e2e lock, hashed ports and the guard fixtures.
  - `pnpm gate` and `check:dist` (inside `pnpm build`).
  - Three specs (9 tests).
  - `ci.yml` (check + build), `pages.yml` (deploy `dist/` on push to main) and `e2e.yml` (by
    hand only).

### For other lanes
- `ctx.settings?.get()` returns `{ screenShake, damageNumbers, reducedFlashes }`. Its
  `onChange(fn)` fires on every change.
- Attributes for CSS:
  - `#app` and the overlay root (`ctx.ui.root`): `data-scene` (`title` | `night` | `end`).
  - `#app`: `data-paused` while the pause menu is open.
  - The overlay root: `data-touch` on a touch device, `data-damage-numbers="off"`,
    `data-screen-shake="off"` and `data-reduced-flashes` when those settings are set.
- `--gw-keepout-top` (a fraction of the frame height) is the top band the stick never starts
  in. Put the HUD's clock and bars there.

### Requests
1. **`.gitignore`:** `build/` also ignores `games/graveward/rules/build/`, so
   `rules/build/index.ts` is not in git and a fresh checkout fails typecheck. Please change it
   to `/build/` and commit that file. I copied it in locally and did not commit it.
2. **RunResult `dawnAt`:** please add `dawnAt` (or export `DAWN`), so the end screen can say
   "3:12 before dawn" without a magic 600. Today the end screen gives only the time.
3. **RunResult death cause:** please add an optional cause (for example "the Bell-Eater" or
   "a Grave-knight's charge"). Pillar 2 asks that the player knows why they died, and the end
   line is generic today.
4. **Level-ups and reliquaries in e2e:** on this branch the M0 rules stub raises neither, so
   `night.spec.ts` proves the bot night reaches the end and that `__gw.choose(__gw.botPick())`
   exists, but not the level-up or reliquary panels. Once rules-core lands, add
   `expect.poll(state.levelUps).toBeGreaterThan(0)` to the bot test, and add a keyboard pick
   test against `openChoice`.
5. **Night screenshots:** the art and hud lanes are stubs here, so `night-*.png` show the sky
   only. Read them again after merge.

## Wave 2 (2026-12-14)

### What changed
- **Menus are the HUD lane's panels.** Title, pause, settings and the end screen open through
  `showPanel` / `openChoice` with `titlePanel`, `pausePanel`, `settingsPanel` and the `ended`
  choice. The shell's own panel DOM and CSS are gone (`game/panels.ts` keeps only
  `openSettings`; `game/styles.ts` keeps the theme vars and the touch stick). `configureUi` is
  called once at boot and again on every settings change (`sound`, `onPause`, `onEnd`,
  `damageNumbers`, `reducedFlashes`).
- **Settings** speak the panel's values: Volume (master), Music, Sounds (the `sfx` and `ui`
  buses together), Screen shake (0 to 100%), Damage numbers, Fewer flashes. The save's
  `screenShake: boolean` became `shake: number`; an old save's `false` reads as 0.
- **One `Sound` for the session.** `defineSounds` at boot, `createSound` on first use,
  `setMood('title' | 'dawn' | 'silent')` from the title and end scenes, `sound.ui` to the
  panels through `configureUi`, `ctx.audio.pause()/unpause()` around the pause menu.
  `setIntensity` runs only while the night steps.
- **Art owns lights and post.** No `Lights` in the shell. `game/post.ts` (`applyNightLook`) is
  the one place the post stack is set: `NIGHT_POST` with god rays off and the mist thinned
  (`density 0.15, top 0.85, bottom 1, lightScatter 0`). The title and end backdrops hide the
  Warden.
- **Night:** every `Pending` kind goes to `openChoice`; shake on hurt, elite rise, boss rise
  and boss rage, scaled by the Screen shake slider and halved by Fewer flashes; the camera
  pulls back (22 to 27) while the Bell-Eater is up; gamepad X / Y send R / B while a choice is
  open (`game/pad-keys.ts`).
- **Fonts:** four woff2 files only (Cinzel 600 and 800, Alegreya Sans 400 and 700, latin),
  written as our own `@font-face` rules; the packages' woff fallbacks and the unused 500 no
  longer ship (dist fonts 78 kB, was about 190 kB).
- **Dev:** `?bot=walk`, `__gw.speed(n)`, and the probe's `rites`, `chains`, `elites`, `boss`,
  `death`. `vite.config.ts` ignores only this checkout's own `.claude` dir, so a worktree dev
  server hot-reloads.
- **e2e:** 21 specs green (see `docs/testing.md`). Audio was not listened to (headless only).

### For other lanes
- `ctx.settings.get()` now returns `{ shake, screenShake, damageNumbers, reducedFlashes }`
  (`shake` is 0..1; `screenShake` is `shake > 0`).

### Requests
1. **ui: end panel.** It has no line for the cause of death, for a night given up, or for a new
   best. `scenes/end.ts` adds one `p.gw-lede[data-shell-note]` after the panel's first lede as
   a shim. Please take `RunResult.death`, a `gaveUp` flag and the new bests into `endPanel`,
   and drop "The dead took you at m:ss" when the player gave up (today both lines show).
2. **ui: title best line.** Only time, level and won. The save also has kills, dawns and
   nights. At 667x375 the best line and the move hint are hidden.
3. **ui: level-up lede** reads "Level 1. Choose one." at the first level-up; it should name
   the level reached.
4. **ui: pad glyphs.** The shell sends R / B for pad X / Y; the reroll and banish buttons show
   only the keyboard keys.
5. **ui: title panel** is a boxed panel over a heavily dimmed yard; the pitch title sits on the
   scene. The Pause button also shows on desktop.
6. **art / fx: the Warden is hard to find** at 60 s and in the 300 s crowd: small and dark, with the
   fx rings around it brighter than the hero (`night-060-1280`, `night-300-1280`, `night-300-667`).
7. **art: the yard is very dark** behind the title and end panels.
8. **rules: the Bell-Eater falls in a few seconds** to the bot's level-30 build (seed 1), and
   standing still on seed 3 kills in 19 s.
9. **upstream ask (engine):** a `Draw with a vertex count of 0 is unusual` console warning
   on the first frames of a night (an empty instanced draw). Harmless; not an error.

## Wave 2 integration (2026-12-14)

The four wave-2 lanes (ui, shell, fx, art) joined on `ws/w2-join`. Gate: `pnpm check` 27 files /
509 tests, `pnpm build` clean, `pnpm test:e2e` 22 specs green twice.

### What was reconciled
- **End screen (ui + shell).** One panel. The shell shim (`data-shell-note`) is gone;
  `openChoice` takes `{ gaveUp, newBests }` and the ui panel writes the cause, the given-up
  line and the new bests. A night given up never says the dead took you (e2e).
- **Dawn (art + shell).** `setDawnLook` in `game/post.ts` eases `grade.exposure` by up to +0.15
  with `art.dawn`. A won end screen shows the yard at dawn with the Warden in it, under a
  thinner veil.
- **Contracts.** `SlotView.endless` (endless rank per slot) and `ShardView.xp` are in
  `rules/types.ts` and `docs/architecture.md` (C3, C5).
- **Level-up lede** names the level reached (the HUD is refreshed before the panel opens).
- **Title (ui).** Lettering over the yard, no box; the Warden stands in it. The best-night line
  and the move hint show at 667x375 (e2e).
- **Pause button** is for touch only (`any-pointer: coarse`); two e2e cases.
- **Pad glyphs.** Reroll and banish show X and Y once a pad button is pressed, and go back to
  R and B on a key or a click.
- **Warden (art).** A see-through ghost pass and a soft halo drawn after the bodies, so the
  Warden reads through a crowd and behind trees. The art draw budget went from 12 to 14.
- **Braziers (art).** Fires are pale tallow, far from Candlelight and Named in hue and chroma
  (the palette test now holds this), and dimmer, so they no longer tint the dead.
- **fx.** Materials were checked against the opaque bodies (all additive or alpha, depth
  tested): no change. fx draws no ward, so nothing doubled with art.
- **Rules and clutter.** See the proposals below. Shards at 600 s went from 1200 to about 160,
  graves from 36 to at most 14.

### Proposed for DECISIONS (PM to write)
1. **Boss hide.** The Bell-Eater takes at most 3.5% of its life a second (1.5 s of burst
   saved up), and has 9000 life, not 12000. Boss fights with a sensible build: 28 to 308 s,
   median 56 s (was 11 to 139 s).
2. **Soft start.** The first 50 s spawn at a quarter rate easing up. Standing still no longer
   dies before 30 s (60 seeds: 42 s soonest, 80 s median).
3. **Shards gather.** Past 90 loose shards the oldest merge into worth-more shards; hard
   ceiling 220. Worth shows as size and glow.
4. **The dealer leans to unions and vows** (weights 2.5 and 3; parents get a lean), and a
   union's reliquary is owed at once. Union offered in 8 of 40 sensible nights (all 8 that
   held both parents); vow taken in 26 of 40.

### What is left, by lane
- **ui:** damage numbers and the "Bell-Eater wakes" banner draw over the top HUD rows and
  the boss bar in a crowd. Card numbers on a pad show no glyph (only reroll and banish do).
- **fx:** past the boss hide a hit shows no number; the view has no field that says the hide
  is full, so the player cannot see why the bar slows. Late-night rings (Pinned blue) cover
  most of the screen at 560 s; the chain name tag is small beside them.
- **art:** the Bell-Eater is hard to pick out of the crowd when it rises; it needs the same
  kind of lift the Warden got.
- **rules:** about 30% of standing-still nights last past 150 s. The slowest boss fights
  (300 s) are weak builds held by the hide.
- **shell:** nothing open.
- **Not verified:** audio by ear, a real gamepad, frame rate on a real integrated GPU.

### Upstream ask (engine)
- A panel cannot be larger than 90% of the view; the title overrides `.tc-panel` size with
  `:has()`. A per-panel `fullscreen` option would remove the override.

## w6-flaky: the phone e2e that missed its pause (2026-12-14)

**Symptom.** "the night, a choice, pause and the end fit a phone held sideways" failed once under
load: Esc did not open the pause.

**Cause: a test race, not a game bug.** The test lets the night level and choose for itself
(`autoPick`, every 30 ms), checks `pending === null`, then presses Esc. A level-up can open in
between. While a choice panel is up the engine blocks input (kit input: blocked while
`hasModal`), and a key held through the block reads as held, never as pressed, after it lifts. So
an Esc that overlaps a choice panel is dropped, by design (`ui/panels.ts`: Esc is not read on a
choice). Shown deterministically: Esc down with the level-up up, the pick lands, Esc up gives no
pause in 5 of 5. The earlier `speed=16` → `speed=2` change only made the window rarer, and a
faster pacing would bring it back.

**Fix.** `pauseFreeNight(page)` (tests/e2e/helpers.ts) waits frame by frame for a moment with no
modal up and calls the same `pause()` the key calls in that same script turn, so no choice can
land in between. The pause keys stay covered by the `bot=1` tests, where no panel can open. The
phone test also gets a 60 s budget: it measured 23.5 s of the 30 s default on a loaded machine,
and all 7 failures of the 4-worker baseline were that budget running out.

**Sweep.** Every other key press or Pause click on a running night is in a `bot=1` night (the run
answers its own choices, so no panel ever opens) or on an armed panel. Nothing else needed.

**Repeats.** Before: 7/30 failed (4 workers, loaded; all timeouts), 0/40 and 0/30 at 2 workers
(the window is narrow). After: 0/40 failed (2 workers, 4 CPU burners plus `pnpm check`), 0/30
failed (4 workers, 4 burners).

## w7-portrait: the upright phone plays full screen (2026-12-14)

**Cause.** `game/shell.ts` gave the engine a 1920x1080 design and left the surface on its default
`contain` fit. A 390x844 phone drew the night in a 390x219 strip at y=312, with the HUD and the
touch stick squeezed into that strip. A sideways phone (844x390) had 75 px bars on each side.

**Fix.**
- `game/shell.ts`: `surface: { fit: 'fill', maxDpr: 2, maxPixels: 2560 * 1440 }`. The window is the
  canvas. The backbuffer caps match the old ones (a 3x phone draws at 2x: 780x1688).
- `scenes/framing.ts` (new, with a test): `framePull(aspect, 22)` moves the night camera back until
  the short axis shows 8.5 m of ground each side of the focus. Every window from 16:9 down to
  1.06:1 keeps 22 m. An upright phone pulls 2.3x (about 50 m). The reason for 8.5 m: a wraith lunges
  from at most 8 m after a 0.9 s brace, so the whole brace is on screen, longer than the 0.5 s
  `REACTION`. That is 1.85 s of a wraith's walk. Up and down the screen the phone shows about 33 m
  ahead of the focus and 18 m behind (16:9: 14 m ahead, 8 m behind). The Warden is about 22 CSS px
  per metre: 13.7 in the old strip, 48 on a 1366 laptop.
- `scenes/night.ts`: applies the pull to the follow, boss and rise distances and the far plane, and
  moves the fog out by the same distance so the hero's surroundings are lit as before.
- `ui/style.ts`: a `max-aspect-ratio: 3/4` block. The two orbs sit in the bottom corners and the
  skill bar gets its own row. Gear shows its pictures only. The gain note is wider and shorter. The
  banner line wraps.
- `ui/classes.ts`: removed the 1.9x canvas scale. It blew up the class choice once the canvas
  filled the screen. `scenes/backdrop.ts`: on a tall canvas the class close-up stands at 9.5 m, so
  the whole figure stands between the heading and the cards.
- Title wordmark (`ui/style.ts`): the font size is capped at `(100vw - 40px) / 10.2`, down from
  `(100vw - 32px) / 8.8`. That leaves room for a wide fallback face before the display font loads.
  At 360, 390 and 430 the letters sit 49, 52 and 55 px in from the edges (Georgia: 39, 41, 44).
  1366 is unchanged at 111 px. Headless Chromium never clipped it, even before the change; the
  reported "RAVEWAR" crop was not reproduced.
- `tests/e2e/portrait.spec.ts`: at 390x844 the canvas fills the viewport, the backbuffer is at most
  2x, the HUD blocks stay clear of the Warden's projected box early and at 1:30, and a thumb drag on
  the skill-bar row walks him. At 844x390 the canvas fills the screen. At 360x780 the wordmark's letters stay inside the screen.

**Known and left.**
- The director spawns just past the 16:9 footprint (`rules/view.ts`). On an upright phone some of
  the dead rise in view at the top and bottom of the screen. That is true to the fiction, since
  they rise from graves, but it is not the 16:9 behaviour. A shape-aware spawn edge would need a
  rules contract change (PM).
- Floats under the wider portrait gain note are not culled. `bands.toastWidth` stays 0.27.
- Not seen on a real phone. The headless fps figure (about 18) comes from throttled rAF and is no
  measurement. Boss-rise framing in portrait was not checked by eye.

### Requests
- PM: the portrait spawn edge above. `ui/bands.ts` could use a portrait toast width (hud lane).

## w8-portrait2: the dead rise out of sight on an upright phone (2026-12-14)

**Cause.** The rules' idea of the screen (`rules/view.ts`) was a fixed 16:9 footprint at 22 m. An
upright phone's camera stands about 50 m back and shows 33 m ahead of the focus and 18 m behind,
but only 8.5 m to each side. So the director's "just past the edge" (14 m ahead, 8 m behind) was
inside the phone's view: in a bot night on seeds 13 and 21, 921 of 2496 and 962 of 2454 of those
rises in the first five minutes landed on the phone's screen. The same footprint sank "strays"
13 m behind a walking hero and raised them ahead, which emptied the band below him.

**Fix.**
- `rules/view.ts`: a `Footprint` class (one per window shape: `reach`, `onScreen`, `edgeDistance`,
  `edgeRange`). `REFERENCE_FOOTPRINT` is the old 16:9 table, built the same way, so the old free
  functions (`screenReach`, `onScreen`, `edgeDistance`, `edgeRange`) return the same numbers. A
  pulled window gets a finer edge table (`ceil(pull)` squared times 96 directions). With 96 the
  phone's long thin corners let 9 of 2548 rises cut inside.
- `rules/world.ts`: `World.frame`, the current footprint (the reference one by default).
- `rules/director.ts`: every edge and in-sight count reads `w.frame`. That covers edge rises,
  packs, rings, strays and the in-sight floor. `rules/hazards.ts`: a brute's stone ("only from on
  screen") reads it too. `rules/run.ts`: the crowd-on-screen tally reads it, and `setView` is here.
- `scenes/night.ts`: on every resize, `run.setView({ aspect, pull })` with the same `pull` the camera
  uses (`framePull`). Dev only: `__gwCam.shape` is what was last sent.
- `ui/hud.ts`: the toast band follows the real gain note. When the note shows (and on a resize while
  it shows), its rect is measured once, and a single `live` bands object takes
  `max(toastWidth, its width)` and `max(toastBottom, its bottom)`. Floats and the boss pointer
  use `live`. The cost is one layout read per gain, none per frame. `ui/bands.ts` is unchanged.

**Contract addition (PM: please fold into architecture.md C6/C2).** In `rules/types.ts`:
```ts
export interface ViewShape { aspect: number; pull: number }
interface Run { /* ... */ setView?(shape: ViewShape): void }
```
- `aspect` is width / height. `pull` is the camera's distance over its usual distance (>= 1).
- When it is never called, the night is the reference 16:9 screen, exactly as before.
- A bad shape (not finite, aspect <= 0, pull < 1) also means the reference screen.
- It is pure: the same steps and the same `setView` calls give the same night.
- Proposed DECISIONS text: "D-0xx: The scene tells the run the window's shape (`Run.setView`).
  The director raises the dead just past the edge of the player's real screen, so an upright phone
  never sees them rise at its top and bottom. Unset is the 16:9 reference, and seeds and tests
  are unchanged."

**Proof.**
- `rules/frame.test.ts`:
  - The reference table equals a freshly built 16:9 one.
  - Seed 13 for 150 s gives the same night step for step with no call, with the default shape, with
    `{16/9, 1}` and with a nonsense shape.
  - At 390x844 (seeds 13 and 21, 300 s), 0 of about 2400 edge rises land on the phone's screen. Told
    nothing, the same nights put over 30% there.
- Bot fingerprints (seeds 1, 7, 13 and 21, full nights, every enemy position folded) are
  byte-identical before and after when nothing is told.
- Bot nights at phone shape against the reference, seeds 1 to 12: 9 against 8 reached dawn, with
  similar kills. In the lower band of the phone (6 m or more behind the focus), the dead on
  screen went from 11.8, 15.5 and 11.9 to 21.1, 20.4 and 15.5 (seeds 13, 21 and 5).
- `ui/hud.test.ts`: under a measured 72%-wide note, a number at (0.7, 0.4) is not drawn. Unmeasured,
  it is.
- `tests/e2e/portrait.spec.ts`: at 390x844 the rules were told an aspect of 0.46 and a pull over 2.
- An unpulled window within 1% of 16:9 (1366x768 is 1.7786) counts as the reference screen, so
  desktop nights are the nights they were. Without that snap, seed 7 at 1366x768 became a different
  night, and its dawn report ran 12 px past its box (`report.spec.ts` "a dawn"). The report sheet can
  overflow on a long enough night at 1366x768. That is a report layout weakness for its owner, and
  this lane does not fix it. Landscape phones (844x390) now use their real aspect and see a little
  more at the sides. Their rises move by up to a metre, still just past the real edge. The shots
  look the same.

**Hero framing upright (considered, left as it is).** The Warden stands at y 0.50. That is the
middle of the HUD-free band (`bands` 0.20 to 0.79; the middle is 0.495). From him there is 11.6 m of
open ground down to the bottom HUD, 16.9 m up to the top band, and 8.5 m at the sides. Moving him
down to fill the space below breaks the 8.5 m rule. At 3 m down there would be 8.6 m below and
8.2 m at the sides, so the camera would have to pull back and he would shrink. Moving him up makes
the band below larger. The band was empty because of the 16:9 footprint (rises at 9 to 11 m, strays
sunk at 13 m), not because of the framing. With the fix, the dead walk in from 18 m or more behind.

**Known and left.**
- In-sight rises (rings, the floor's rim) are on screen by design. On a phone the rim's top edge is
  near the top HUD.
- Boss-rise framing is the scene's own and the rules do not model it (as before).
- Not seen on a real phone.

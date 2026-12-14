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

# Testing

| Layer | Where | Proves | Who runs it |
|---|---|---|---|
| Rules unit | `games/graveward/rules/**/*.test.ts` | each skill, state, chain, card rule, modifier; determinism per seed | every lane (`pnpm check`) |
| Sim | `rules/sim.test.ts` (rules-core) | the bot plays whole seeded nights: no NaN, no stuck pending, pacing (≈24 levels by 10:00), elites on schedule, the Bell-Eater rises, rules step cost | every lane (`pnpm check`) |
| Content | `content/*.test.ts` (rules-build) | ids unique and referenced, every card has copy, leaves/uses match the pitch table | every lane |
| Render (fake GPU) | `art/**/*.test.ts`, `fx/**/*.test.ts` | builds without validation errors on `@engine/testing`'s fake device; draw-call budgets | every lane |
| UI (happy-dom) | `ui/**/*.test.ts` | panels render cards with leaves/uses and the gold chain line; keyboard picks | every lane |
| e2e | `tests/e2e/*.spec.ts` (shell, later tester) | boot with no console errors; each dev scene opens; a seeded bot night reaches dawn; choices by keyboard and pointer; no layout overflow | lane: own specs only; full suite: PM/tester on `main` |

## e2e rules (from Hearthwild's lessons)
- Headless Chromium with `--enable-unsafe-webgpu` (and `--use-angle=metal` on macOS).
- Ports are hashed per worktree (`tests/e2e/ports.ts`, 5300–5399) with `--strictPort`. Never reuse another worktree's server.
- Start servers with `NODE_ENV=development` for dev-route specs.
- Wait on state (`expect.poll` on `window.__gw` or `data-*` attributes), never on sleeps or frame counts. Hold keys across two frames.
- A fixture fails any test on a console error or a layout overflow.
- **One browser run at a time on this machine:** specs take the e2e lock (shell lane builds it). If the lock is held, wait; never kill another lane's browser.
- Browser e2e is local-only. CI runs `check` and `build` (software WebGPU on CI runners timed out for both sibling games). `.github/workflows/e2e.yml` runs the suite by hand only, for spot checks.

## The e2e lock
`scripts/e2e-lock.mjs` holds one browser run at a time across every checkout on the machine.
`playwright.config.ts` takes it when it loads, before the build and the servers start, so a
second run waits in the queue (and says who it is waiting for every 30 s). The lock lives at
`<tmpdir>/graveward-e2e.lock`. A dead holder, a lock older than 45 minutes or a half-written file
is taken over. The lock is released when the run exits.

- `node scripts/e2e-lock.mjs status`: who holds it, and for how long.
- `node scripts/e2e-lock.mjs run -- <cmd>`: wait for a turn, run `<cmd>` inside it.
- `E2E_NO_LOCK=1` skips it (CI only). `E2E_LOCK_WAIT_MINUTES` / `E2E_LOCK_STALE_MINUTES` tune it.

## The gate
`pnpm gate` is everything a branch must pass before it merges: `pnpm build` (typecheck, vite
build, `scripts/check-dist.mjs`), then `pnpm check`, then the Playwright suite against that
build inside the lock. It stops at the first failure and prints a summary. Extra arguments go to
Playwright (`pnpm gate tests/e2e/boot.spec.ts`).

`scripts/check-dist.mjs` (also `pnpm check:dist`, and the last step of `pnpm build`) fails a
build that keeps dev-only code (the `__gw` handle, dev route query reads, dev scene paths), leaves
a build-time global such as `__APP_VERSION__` unreplaced, or fetches fonts from the network.

## Servers and ports
Two web servers per run: `vite preview` of the production build (what players get) and the dev
server with `NODE_ENV=development` (dev routes). Ports come from `tests/e2e/ports.ts`: base
5300 (preview) and 5301 (dev), plus an offset that is 0 for the main checkout and a stable hash
of the path for a worktree, moved on to the first free pair. `E2E_PORT_OFFSET` forces one.
`E2E_SKIP_BUILD=1` reuses `dist/`. Run e2e from a shell with the machine's default env: the
config sets `NODE_ENV=development` for the dev server only, and a dev-mode `pnpm build` would
not be the build players get.

## The kit (`tests/e2e/fixtures.ts`, `tests/e2e/helpers.ts`)
- `test` from `fixtures.ts` fails a test on any console error, page error, `[layout]` warning or
  `window.__gwOverflows()` hit (an element that spills out of its box).
- `boot(page, query?, { dev })` opens the preview build, or the dev server with `dev: true`, and
  waits for `#app[data-ready="true"]`.
- `gw(page)` reads `window.__gw.state()` (dev only): scene, paused, seed, time, level, kills,
  hp, pending kind, and the night's counts so far: `levelUps`, `reliquaries`, `rites`, `chains`
  (chain events), `elites` (risen), `boss` (0, or the Bell-Eater's phase), `death` (the cause, or
  null).
- `screen(page)` is `#app[data-scene]` (`title`, `night`, `end`, `dev:<name>`).
- `panel(page, kind)` is the open `[data-panel="<kind>"]` (`title`, `pause`, `settings`, `end`,
  `rite`, `level-up`, `reliquary`, `dawn`). `armed(page, kind)` waits until that panel answers
  input: a panel ignores keys and clicks for a moment after it opens (`data-arming`), so always
  go through `armed` before a key or a click. `button(page, name)` is a button by its words.
- `autoPick(page)` answers every choice with the bot's pick until the night ends (for
  `?bot=walk`).
- `tap(page, key)` holds a key across two frames. `shot(page, name)` writes
  `docs/design/screens/local/<name>.png` (git-ignored) for reading cold.

## Dev routes (dev server only; inert in production)
- `?seed=<n>`: the night's seed. `?bot=1`: the bot moves and answers every choice (no panel
  opens). `?bot=walk`: the bot only moves, so choice panels open and a test can answer them.
  `?speed=<1..64>`: rules steps per frame. `?scene=night` opens straight into a night.
- `?scene=<name>`: loads `games/graveward/scenes/dev/<name>.ts` (owned by its lane) and marks
  `#app[data-scene="dev:<name>"]`. `dev-scenes.spec.ts` opens every file there with no errors.
- `?nogpu=1`: forces the "no WebGPU" message.
- `window.__gw`: `{ state(), ctx, begin(seed?), pause(), toTitle(), choose(choice), botPick(),
  speed(n) }`. `__gw.choose(__gw.botPick())` answers an open choice; `__gw.speed(n)` changes
  the steps per frame mid-night.
- A second Vite dev server will not start while one runs for the same checkout, so stop your
  own dev server before `pnpm test:e2e`.

## Shell specs
| Spec | Server | Covers |
|---|---|---|
| `boot.spec.ts` | preview | title boots with a version stamp, focus on Begin and no dev handle; dev routes inert; nothing fetched from another origin and all four font faces load; settings opens and closes (Back, Esc); a setting applies at once and survives a reload; Up and Down walk settings; Enter begins; a night given up shows as the best night, and its end never says the dead took you; the title and settings fit 667x375 with the move hint on screen |
| `night.spec.ts` | dev | a seeded night at speed (bot walks, the test picks): the rite, a level-up by keyboard, chains, an elite, and an end that says dawn or what killed you; standing still dies and the end names the killer; R rerolls and B banishes, each spending one; Esc and P pause and resume with time frozen; settings over pause; the HUD pause button is hidden on a desktop and opens the menu on a touch screen; give up asks first, then ends; night, a choice, pause and end fit 667x375 |
| `dev-scenes.spec.ts` | dev | each `scenes/dev/*.ts` opens with no errors |

## Frame time (measured by hand, in a real window)

Headless Chromium has no vsync and no real GPU load, so frame time is measured in a headed
window. Nothing here runs in the gate; run it before and after any change that could cost frames.

- **The meter** (`game/perf.ts`, dev only): `?perf=1` shows it on screen; `window.__gw.perf`
  has `reset()`, `report()` and `overlay(on)`. It reports the frame interval (p50/p95/p99/max,
  frames over 1.5 refreshes), the game's own work per frame split into sim, art, fx, ui and
  engine, how many sim steps each frame ran (0/1/2/3+), GPU time per pass when timestamp queries
  are there, the backbuffer size and the render scale. `window.__gw.quality` is the detail
  governor (`quality.line`, `quality.scale`, `quality.governor.set(n)`).
- **The matrix** (`scripts/perf-night.mjs`): start a dev server, then
  `node scripts/perf-night.mjs --label after --out after.json`. It opens Chromium headed at
  device pixel ratio 2, lets the bot play seeds 1 to 3 at 1440x900 and 1920x1080, fast-forwards
  to 30/150/300/450/560 s and the Bell-Eater, and at each point reads the meter over 8 s of
  real-time play, once plain and once with the CPU throttled 4x. `--shed N` holds the picture N
  governor steps down to show what each step buys; `--alloc` adds a sampled allocation profile.
- **The hitch hunt** (`scripts/perf-hitch.mjs`): `node scripts/perf-hitch.mjs --seed 1` plays a
  whole night at real speed and prints every frame over 50 ms with the game's work in it, the
  browser's long tasks, and every GPU object made just before it. The bar is no frame over
  50 ms in any 20 s of the night. It prints the machine's load average beside each one and how
  late the frame callback itself was: a late frame with no game work, on a loaded machine, is
  the machine's. It ends with the whole night's frame interval p50/p95/p99 and worst, the
  count over 20/33/50 ms, and the dead on the field. Use `--until 690` to include the
  Bell-Eater (it rises at dawn, 600 s).
- **The Bell-Eater's rise** (`scripts/perf-rise.mjs --runs 10`): fresh headed browsers, the
  night fast-forwarded to 588 s, then real speed through the rise; a rise is clean with no
  frame over 50 ms from half a second before it to 2.5 s after. Long frames elsewhere in the
  watch are printed as the background rate to judge it against.
- **The crowd's GPU cost** (`scripts/perf-crowd.mjs --count 480`): the dev art scene's horde,
  still, at full detail; prints the scene pass and GPU p50/p95 as the least and median of
  several short windows (the least is the cleanest reading on a busy machine). `--shot` and
  `--clip` take matching crops for a before/after look.
- `perf-night.mjs --shed 0` pins full detail (turns the governor off) so a comparison is not
  confounded by the picture stepping down.
- **The alive cap**: `node scripts/perf-night.mjs --rite open-gate --seeds 1 --sizes 1920x1080
  --at 60,150,300,400,450,500,560` takes the Open Gate rite at dusk (twice the dead).
- **The blend check** (`scripts/perf-blend.mjs <seconds|boss> [vsync]`): runs the night with the
  frame rate uncapped, so there are many drawn frames per step, and reads what was drawn
  (`perf.motion()`): the Warden, the camera focus and distance, and one of the dead should each
  move at an even speed from frame to frame, and the Warden should not saw back and forth
  against the camera.
- **The detail governor** (`scripts/perf-governor.mjs <shots dir> <WxH>`): forces every step
  both ways and times the frames around each switch, then pretends the GPU is late
  (`__gw.quality.pretend = { intervalMs, gpuMs }`) to watch it step down and climb back, and
  shoots each step.
- **The paint warm-up** (`scripts/perf-paint.mjs`): the browser stops for 80 to 180 ms the
  first time it paints a new kind of DOM look, once per machine, so the game's own looks cannot
  show it twice. The script makes up looks no page has used and checks that `warmPaint`
  (`game/paintwarm.ts`) takes the stall and the real use afterwards is free.
- Keep the window in front and unoccluded, and do not edit game files while it runs (Vite
  reloads the page). Other programs on the same GPU show up as late frames with no game work
  in them; the meter's `worst` list tells the two apart.
- **The guard in the gate** is `game/budget.test.ts`: a seeded bot night in Node, with a budget
  on a step's CPU time and garbage, and checks that the between-steps blend and the frame pacer
  keep nothing per frame.

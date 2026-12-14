# Performance (wave 3) · Branch: ws/w3-perf

**Owns:** `game/perf.ts`, `game/pacing.ts`, `game/smooth.ts`, `game/quality.ts`,
`game/budget.test.ts`, `scripts/perf-night.mjs`, `scripts/perf-hitch.mjs`, the "Frame time"
section of `docs/testing.md`. Performance-only edits elsewhere are listed below.

**Goal:** a steady 60 fps at a retina display's pixel ratio through the whole night, measured in
a real window, and no frame over 50 ms in any 20 s of it.

## Log

### 2026-12-14

All numbers are from a headed Chromium window on the build machine (Apple M4, 1920x1080 at
60 Hz, device pixel ratio 2, so the backbuffer is the engine's 2560x1440 cap at both window
sizes). Other lanes were running browsers and tests on the same machine throughout (load
average 5 to 10), so single rows are noisy; the tables average seeds 1 to 3.

#### What was wrong

1. **Uneven steps at a perfect frame rate.** The engine loop paces from its own clock read
   inside the frame callback, not the display's frame time. At a steady 60.0 fps, between 14%
   and 49% of frames (by sample point) ran zero or two sim steps in place of one, and the
   dead, the Warden and the fx were drawn at the last step with no blend. This is the "laggy"
   a player sees while the fps counter reads 60.
2. **The GPU, not the CPU, sets the frame rate.** The game's own work is 0.5 to 1.3 ms a
   frame (p95 under 2 ms) with 330 of the dead; at 4x CPU throttle p95 is 3 to 7 ms. GPU time
   is 5 to 8 ms a frame at 3.7 megapixels (scene pass 2.3 to 6.3 ms, bloom 0.5 to 2.4,
   composite 0.7, shadow 0.3 to 1.1). That is about 2x headroom on this GPU and none on a
   weaker integrated one; when another program took GPU time the baseline fell to 37 to 52 fps.
3. **Damage numbers rasterised on the GPU's main thread every frame.** About 55 number spans
   are live late in a night. The engine hides a finished one with `display: none`, which drops
   its compositor layer; two or three a frame were dropped and remade, each a raster of shadowed
   text. In a 90 s trace: 11 200 raster tasks, 5.3 s of GPU-main-thread CPU, worst 40 ms.
4. **Pipelines compiled mid-night:** two fx materials (10 s, 18 s), wraith (57 s), grave-knight
   and brute (150 s), Bell-Eater (as it arrives). None cost 50 ms here; on a slow GPU they would.

Ruled out by measurement: GC (worst major GC 2.9 ms, scavenges under 1.6 ms, about 36 kB of
short-lived numbers per step from `rules/motion.ts`), buffer growth (no buffer is made after
load), DOM panels (19 level-up panels held open a second each: no late frame at any of them),
sim cost, instance uploads.

#### What changed

- `game/pacing.ts`: the loop is driven from the display's frame timestamps, snapped to the
  refresh period, so a 60 Hz display runs exactly one step a frame and a 120 Hz one alternates
  0/1. Wired in `main.ts` by wrapping the host; the engine is untouched.
- `game/smooth.ts` + `scenes/night.ts`: the dead and the Warden are drawn between their last
  two steps (art and fx get the blended view); nothing is blended while a choice or the pause
  menu holds the run.
- `game/quality.ts` + Settings "Lower detail when slow" (on by default, `Settings.adaptive`):
  the engine's governor drops the scene's internal resolution in three steps of 15% (floor 55%)
  when the GPU is what is late, and restores it after 20 clean seconds. Each change remakes six
  render targets, which costs one frame of about 50 ms. **Look change:** a softer picture on a
  machine that cannot hold 60; none at full quality.
- `game/styles.ts`: a hidden damage number keeps its layer (transparent), and each cooldown wipe
  has its own layer. Raster on the GPU main thread fell from 5.3 s to 0.6 s per 90 s, worst
  task from 40 ms to 0.9 ms. No pixel changes.
- `art/dead.ts`, `fx/batch.ts`: for the first four frames every kind of the dead and every fx
  batch draws one instance of no size, so all pipelines compile at the start of the night.
- `game/perf.ts` (`?perf=1`, `window.__gw.perf`, `window.__gw.quality`), dev only.
- `game/budget.test.ts`: the gate's guard (step CPU under 0.75 ms median at 450 s, under 96 kB
  of garbage a step, the blend and the pacer keep nothing per frame).

#### Before and after (mean of seeds 1 to 3; interval p50/p95/p99 in ms)

Plain CPU:

| Window | At | Dead | Before fps | Before interval | Before long | Before 1-step frames | After fps | After interval | After long | After 1-step frames |
|---|---|---|---|---|---|---|---|---|---|---|
| 1440x900 | 30 s | 22 | 59.3 | 16.7/18.3/24.0 | 9 | 99% | 60.0 | 16.7/18.2/18.6 | 0 | 100% |
| 1440x900 | 150 s | 90 | 59.3 | 16.7/18.3/23.0 | 6 | 99% | 60.0 | 16.7/18.1/18.8 | 1 | 100% |
| 1440x900 | 300 s | 172 | 59.9 | 16.7/18.0/18.6 | 1 | 86% | 60.0 | 16.7/18.2/18.6 | 1 | 100% |
| 1440x900 | 450 s | 257 | 60.0 | 16.7/18.4/18.7 | 0 | 62% | 60.0 | 16.7/18.0/18.5 | 0 | 100% |
| 1440x900 | 560 s | 332 | 59.1 | 16.7/18.3/23.3 | 8 | 96% | 60.0 | 16.7/18.1/18.7 | 0 | 100% |
| 1440x900 | boss | 190 | 58.5 | 16.7/18.3/18.9 | 4 | 95% | 60.0 | 16.7/18.1/18.6 | 0 | 100% |
| 1920x1080 | 30 s | 22 | 59.7 | 16.7/18.2/21.8 | 5 | 98% | 60.0 | 16.7/18.1/18.8 | 1 | 100% |
| 1920x1080 | 150 s | 90 | 59.8 | 16.7/18.0/18.6 | 3 | 83% | 60.0 | 16.7/18.2/18.6 | 0 | 100% |
| 1920x1080 | 300 s | 172 | 52.1 | 17.4/28.7/34.7 | 149 | 78% | 60.0 | 16.7/18.0/18.6 | 1 | 100% |
| 1920x1080 | 450 s | 257 | 57.4 | 16.7/23.0/24.2 | 58 | 85% | 60.0 | 16.7/17.9/18.4 | 0 | 100% |
| 1920x1080 | 560 s | 332 | 56.1 | 16.7/27.9/46.3 | 45 | 71% | 60.0 | 16.7/18.2/18.7 | 0 | 100% |
| 1920x1080 | boss | 210 | 56.5 | 16.7/25.6/49.0 | 33 | 80% | 60.0 | 16.7/17.9/18.5 | 0 | 100% |

CPU throttled 4x:

| Window | At | Before fps | Before interval | Before long | After fps | After interval | After long |
|---|---|---|---|---|---|---|---|
| 1440x900 | 30 s | 60.0 | 16.7/18.2/18.6 | 1 | 60.0 | 16.7/18.3/18.7 | 0 |
| 1440x900 | 150 s | 56.8 | 16.7/23.4/38.4 | 40 | 60.0 | 16.7/18.3/18.6 | 0 |
| 1440x900 | 300 s | 59.9 | 16.7/18.3/18.5 | 1 | 60.0 | 16.7/18.2/18.6 | 0 |
| 1440x900 | 450 s | 58.8 | 16.7/18.5/24.2 | 13 | 58.5 | 16.7/22.6/29.0 | 29 |
| 1440x900 | 560 s | 56.0 | 16.7/23.4/40.1 | 36 | 56.8 | 16.7/23.6/34.7 | 48 |
| 1440x900 | boss | 57.1 | 16.7/18.5/42.7 | 18 | 59.5 | 16.7/18.2/25.0 | 7 |
| 1920x1080 | 30 s | 59.5 | 16.7/18.4/24.1 | 8 | 60.0 | 16.7/18.2/18.6 | 0 |
| 1920x1080 | 150 s | 56.8 | 16.7/23.8/40.3 | 48 | 59.8 | 16.7/18.3/23.5 | 5 |
| 1920x1080 | 300 s | 54.6 | 16.7/28.9/34.4 | 95 | 60.0 | 16.7/18.1/18.6 | 0 |
| 1920x1080 | 450 s | 54.6 | 16.7/23.9/39.5 | 90 | 60.0 | 16.7/18.1/18.6 | 0 |
| 1920x1080 | 560 s | 52.2 | 16.7/33.4/82.3 | 82 | 59.7 | 16.7/18.2/18.6 | 1 |
| 1920x1080 | boss | 49.9 | 16.9/35.7/74.3 | 75 | 60.0 | 16.7/18.0/18.6 | 0 |

"Long" is frames over 1.5 refreshes in the 8 s windows, summed over the seeds. CPU split
(p50, ms) is unchanged by the work: sim 0.1 to 0.3, art 0.1 to 0.3, fx 0.0 to 0.2, ui 0.0 to
0.1, all work 0.5 to 1.3 (p95 0.8 to 1.9; at 4x throttle p95 2.1 to 6.7). GPU p50/p95 went from
5.2 to 8.1 / 7.4 to 13.0 ms to 4.5 to 6.1 / 6.1 to 8.3 ms. The governor never had to shed in
the after run (scale 1.00 in every row).

Read with care: the machine was less loaded during the after run (load about 5 against 7 to
10), so the fps and long-frame gains are partly the machine's. The step column is not: it
is the pacer, and it holds under load.

#### The hitch hunt (frames over 50 ms, one whole night at real speed, seed 1, 1440x900)

| Run | Frames over 50 ms | 20 s windows with one (of 27) |
|---|---|---|
| Before the layer and warm-up fixes | 71 | 17 |
| After | 37 | 11 |
| After, seed 2 to 330 s, panels held 1 s | 9 | 4 |

**The bar (no frame over 50 ms in any 20 s) is not met on this machine, and the frames that
miss it are not the game's.** In every one the game's work was 1 to 6 ms (more only as catch-up
steps after the stall); none lines up with a pipeline, a buffer, a panel or a GC. In the trace,
each long main-thread task used 1 to 4 ms of CPU over 47 to 62 ms of wall time (one style
recalculation: 0.4 ms of CPU, 23 ms of wall), so the thread was waiting for a core. An empty
page in the same window ran at 48 fps under the same load. This needs one run on a quiet machine
to close: `node scripts/perf-hitch.mjs --seed 1`.

#### What remains, by harm

1. The 50 ms bar is unproven (above).
2. No weak integrated GPU and no 120 Hz display were available. The governor and the 120 Hz
   pacing are covered by unit tests only; the governor never fired in the after run and was not
   exercised under a real GPU shortfall.
3. Each governor step costs one frame of about 50 ms (render targets remade).
4. The start of a night still has 130 to 800 ms of frames while the scene's pipelines compile.
   It sits under the cut into the night, but a loading beat would hide it properly.
5. Damage numbers still restyle about 55 spans a frame (0.4 ms of style, 0.5 ms of paint and
   layerize on the main thread). A lower cap is the HUD lane's call.

## Requests
- **HUD lane:** consider a lower cap on live damage numbers (now up to 64, 14 new a frame).
- **Rules lane:** `moveEnemies` and `stepShards` make about 36 kB of boxed numbers a step
  (`Math.hypot`, numbers returned across calls). Not a frame-time problem today; left alone so
  the deterministic traces do not change.
- **PM:** `Settings.adaptive` is a new saved field (default on, repaired on load).

## Upstream asks
- The loop should pace from the frame callback's timestamp, or `createGame` should expose
  `loop.frames: 'external'` as `composeGame` does. Workaround: `game/pacing.ts` wraps the host.
- `createFloats` should hide a finished label without dropping its layer (opacity, not
  `display: none`). Workaround: two CSS rules in `game/styles.ts`.
- A public pipeline warm-up (`renderer.warm(list)`); the workaround draws zero-size instances.
- Changing `setResolution({ scale })` remakes every scene target in one frame.

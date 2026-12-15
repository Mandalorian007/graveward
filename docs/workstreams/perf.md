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

### 2026-12-14, later: the port onto the merged build (`ws/w3-perf2`)

`f66e054` cherry-picked onto merged main. Conflicts: `fx/batch.ts` (main's `cover` and `measure`
kept, the warm draw added), `game/styles.ts` (both style blocks), `ui/menus.ts` (main's layout,
plus the "Lower detail when slow" row), `scenes/night.ts` (main's dusk step and HUD call, with
the blended view and the meter), `ui/style.ts` (main's side whole: my short-screen settings row
is gone, main has its own).

**1. The blend covers the new art.** The Warden's body, rim outline, halo, shadow, light and
sword all read the blended hero; the dead rig reads the blended list; fx get the same view; the
camera blends focus and distance. One thing was wrong: the art clock was not blended, so gait
and turn ran against a clock that jumped once a step. It now runs `(1 - alpha)` of a step
behind, like the positions. Measured with the frame rate uncapped (850 to 920 drawn frames a
second, about 15 per step; `scripts/perf-blend.mjs`): frame-to-frame speed within 15% of the
frame before for the Warden in 360 of 380 and 364 of 383 frames, the camera focus 369 of 380,
one of the dead 381 of 381. The Warden against the camera changed direction 0 to 2 times in 511
frames (a one-step lag would saw every step). At the Bell-Eater's rise: Warden 442 of 476,
camera 443 of 476, camera distance 27.79 to 27.98 m with no frame-to-frame change over 3 mm.

**2. The alive cap** (Open Gate rite, seed 1, 1920x1080 at DPR 2, backbuffer 2560x1440, scale
1.00, load 2.4 to 3.3):

| Night | Dead | Fps | Interval p50/p95/p99/max | Work p50/p95 | GPU p50/p95 |
|---|---|---|---|---|---|
| 60 s | 113 | 60.0 | 16.7/18.2/18.6/18.7 | 1.3/1.6 | 5.3/6.7 |
| 150 s | 149 | 60.0 | | 1.4/1.8 | 5.5/7.0 |
| 300 s | 249 | 60.0 | | 1.5/2.1 | 5.9/6.8 |
| 400 s | 384 | 60.0 | | 1.6/2.2 | 7.1/8.1 |
| 450 s | 436 | 60.0 | | 1.8/2.3 | 6.8/7.7 |
| 560 s | 451 | 60.0 | | 1.7/2.3 | 7.2/8.5 |

Every row: all frames one step, no long frame. The most reached was 451, not 480. **Each extra
hundred dead costs about 0.15 ms of CPU and 0.5 ms of GPU on this machine (Apple M4).** A weak
integrated GPU was not available; scale the GPU figure by whatever that machine's 113-dead
figure is against 5.3 ms.

**3. The full night** (`node scripts/perf-hitch.mjs --seed 1`, 1440x900 at DPR 2): 35,993
frames, **one over 50 ms** (100 ms at 145 s; load 4.3, callback 4 ms late, game work 0.5 ms, no
long task, no GPU object made). One 20 s window of 30 has one. Load over the run: min 2.6, mean
3.7, max 5.9. Two more of the same kind were seen in other runs (10 s; the Bell-Eater's rise,
117 to 184 ms), each once.

*Cause, found and shown.* Chrome draws the DOM with its own GPU programs and builds each the
first time a look is painted (a gradient under a blend mode, a blur, a mask). The GPU process
stops for 80 to 180 ms: in the trace its main thread sat in the raster flush waiting on a
shader build, using 1 to 4 ms of CPU. The programs are kept on disk, so each look stalls once
per machine and never again, which is why none of these recurs. Made-up looks injected
mid-night cost 150, 85, 83 and 117 ms the first time and 18 to 19 ms the second.

*Fix.* `game/paintwarm.ts`: when the first night is made (the dusk rite is up), one small
element per stylesheet rule is built in a closed shadow tree with a copy of the stylesheets,
shown for under half a second shrunk to about 14 by 10 pixels in the top-left corner, then
removed. It reads the stylesheets, so other lanes' new rules are covered. Hiding it with
opacity does not work (a look inside a see-through group is another program: the real use
still stalled in 3 of 12 tries); shrinking does. `scripts/perf-paint.mjs`, 16 made-up looks: the
warm-up took the stall 6 times and the real use afterwards was 18 to 19 ms in 16 of 16.
**Not shown:** that the game's own looks no longer stall on a machine that has never run it.
This machine has, and I cannot empty the browser's system cache.

**4. The governor, forced** (`scripts/perf-governor.mjs`, 1440x900 at DPR 2): 14 switches,
twice. Worst frame in the second after a switch 17.5 to 18.6 ms, the same as the second before
(18.1 to 18.7). A switch remakes 6 textures and 16 bind groups in under 0.5 ms. **The switch is
already free here**; the 50 ms I reported before was the late frame that caused the step, not
the step. With late frames pretended (22 ms, GPU 21 ms): 1.00 to 0.85 at 0.8 s, 0.70 at 2.8 s,
0.55 at 4.8 s; real frames again: 0.70 at 20.8 s, 0.85 at 40.9 s, 1.00 at 60.7 s. Shots:
`governor-step-0..3.png` and `-close.png`. Steps 1 and 2 are hard to tell from full detail; at
step 3 (0.55) thin limbs and blades are plainly stair-stepped while the HUD stays sharp. Not
run on a weak GPU, where remaking targets may cost more.

**5. Night start.** In the real flow (title, Begin the night, dusk rite) the compile frame
(one of 400 to 417 ms, 24 pipelines) lands 0.45 s after Begin with the rite panel already up
and still. After the rite is picked: no GPU object made, no frame over 25 ms. Main's dusk step
and the ported warm-up already do this; nothing more was needed. On the dev route
`?scene=night` (no dusk) the compile is still in the first 0.3 s of play.

#### The after table on the port (seeds 1 to 3, 8 s windows, load 3 rising to 6 during the run)

| | Rows | Fps | Interval p95 | Long frames | Work p50/p95 | GPU p50/p95 |
|---|---|---|---|---|---|---|
| Plain, 1440x900 | 15 | 59.1 to 60.0 (boss 58.6) | 17.8 to 18.6 | 11 (5 at seed 3 450 s, 6 at the boss) | 0.4 to 1.7 / 0.5 to 2.2 | 3.4 to 7.0 / 5.1 to 10.1 |
| Plain, 1920x1080 | 15 | 59.1 to 60.0 | 17.8 to 18.4 | 6 | 0.5 to 1.1 / 0.5 to 2.1 | 4.6 to 7.5 / 6.5 to 11.5 |
| 4x throttle, 1440x900 | 15 | 54.3 to 60.0 | 17.9 to 33.3 | 69 (65 in two 450 s rows) | 0.2 to 4.1 / 0.8 to 14.7 | 3.5 to 7.5 / 5.8 to 9.9 |
| 4x throttle, 1920x1080 | 15 | 59.7 to 60.0 | 17.9 to 18.5 | 3 | 0.2 to 1.2 / 1.0 to 4.0 | 5.0 to 7.1 / 6.4 to 8.3 |

Dead on screen 45 to 318. Scale 1.00 in every row; 99 to 100% of frames one step outside the
two throttled 450 s rows. Seeds 2 and 3 end before 560 s (the bot dies). The long frames in the
plain rows carry 0.7 to 2.3 ms of game work. The boss row at 1440x900 had 98 and 115 ms frames;
three repeats in fresh browsers at load 6 to 9 had none.

#### What remains, by harm

1. First-run paint stalls: the fix is shown on made-up looks only (above). Looks that exist
   only part-way through a keyframe animation are not reached by the warm-up.
2. A long frame at the Bell-Eater's rise in 2 of about 7 runs, with 1 to 2 ms of game work, not
   repeatable on demand. Likely the same cause; not closed.
3. No weak integrated GPU, no 120 Hz display: the budget per hundred dead, the cost of a
   governor step and the pacing at 120 Hz are this machine's or unit tests only.
4. Governor step 3 (0.55) is visibly coarse. A floor of 0.7 would look better and shed less.
5. Under 4x CPU throttle at about 260 dead two rows fell to 54 to 56 fps (sim up to 22 ms in a
   frame of catch-up steps) while the machine was loaded.
6. `art/art.test.ts` "the ground bake" is red on main (radius 30 against 40): the map lane's.

### 2026-12-14, round 3 (`ws/w3-perf3`, main 838731e merged in)

Headed Chromium, 1920x1080 at device pixel ratio 2 (backbuffer 2560x1440), seed 1, `bot=1`.
Other lanes kept the load average between 14 and 44 for the whole round, so frame counts over
33 ms are mostly the machine, and GPU tables use the least of several still windows.

#### The dead's surface paint

The paint noise in `fs_dead` was two `engine_noise` fbm calls per fragment. It is now read from
a 512x512 tiling sheet baked once on the CPU (`paintDeadNoise` in `art/dead-rig.ts`, one
texture per renderer, `linear-repeat`), with the same two scales in R and G. Tests check that
it is deterministic, opaque and seamless.

| 480 dead, still, 3 s windows x 8, twice each | scene pass (least / median) | GPU p95 (least / median) |
|---|---|---|
| main (fbm paint) | 6.26-6.52 / 6.45-7.08 ms | 9.99-11.61 / 10.55-15.24 ms |
| branch (sheet) | 5.35-5.57 / 5.63-5.91 ms | 7.68-10.10 / 9.38-11.17 ms |
| no paint at all (round 2, same scene) | 4.95 ms | |

The paint now costs about 0.5 ms of scene pass at 480 dead, down from about 1.3. At play distance
(`close-kind-0.png`) the dead read as before with no visible tiling; a near close-up of one
body was not taken this round.

#### The dusk speck

The warm-up host is now 2x2 CSS pixels (40 px cells scaled by 0.05) in the top-left corner,
for 400 ms. Measured: 18 device pixels differ from the backdrop while it shows, and none after.
It cannot go to zero: an off-screen host (left -16 px) is not painted and the stalls return
(real looks 51-217 ms); zero opacity and an opaque lid skip the paint too. This is the
smallest size that still compiles every look in three runs of 16 rounds.

#### Governor floor

`MIN_SCALE` is 0.7 (two steps: 0.85, 0.7). Forced steps switched with no frame over 20 ms
beyond the usual 32 ms of load; a third step clamps at 0.7 and remakes nothing. The pretend
late test stepped 1 to 0.85 to 0.7 and back at 20 s and 40 s. At 0.7 the close-up is a little
soft, with no stair-stepping on limbs or blades (`governor-step-2-close.png`).

#### The Bell-Eater's rise

The rise is at 600 s (dawn), not 560. `scripts/perf-rise.mjs` runs fresh browsers to 588 s at
speed 12 and then watches 12 s at real speed. In 10 runs no pipeline, texture or buffer was
made within seconds of the rise, and a 12 s CPU profile of the boss fight had no long task
(JS about 7% busy). 8 of 10 rises were clean (no frame over 50 ms from 0.5 s before to 2.5 s
after); the two misses (51 ms, and 100 ms with a 65 ms long task at load 38) sit among
long frames at the same rate in 592-597 s and 605-612 s. The round-2 hitch is not a rise
cost on this build; what remains is the machine's load. Ten in a row needs a quiet machine.

#### Full night, seed 1

| | main 838731e | branch |
|---|---|---|
| load (min / mean / max) | 14.8 / 20.2 / 25.9 | 14.1 / 27.6 / 44.2 |
| frames | 37,794 | 37,707 |
| p50 / p95 / p99 | 16.7 / 18.4 / 20.5 ms | 16.7 / 18.4 / 20.1 ms |
| worst | 1967 ms (end screen) | 4833 ms (start, long task at load 44) |
| over 20 / 33 / 50 ms | 396 / 195 / 85 | 379 / 231 / 123 |
| dead on the field (mean / max) | 158 / 344 | 158 / 344 |
| render scale min | 1 | 0.85 (shed at 595 s under load) |

The bot dies to the Bell-Eater at about 637 s in both. Frames over 50 ms by cause: night setup
(two long tasks, 0.5 to 4.6 s, the first scene build); the end screen (984 to 1967 ms: it
builds a whole new yard, ground bake and every material); one fx pipeline made late
(`trail-additive` at 160 s); the rest have no GPU object made and under 2 ms of game work,
which is the load. The branch ran at a higher load, so its over-33 count is not a regression.

### Hitches (`ws/w5-hitch`)

Measured with `node scripts/perf-start.mjs --case night|practice|trail` (headed Chromium,
1920x1080 at DPR 2, seed 1) and `scripts/perf-hitch.mjs --size 1920x1080 --until 180`. The
machine was shared: load 15 to 40 throughout, so a lone 50 to 80 ms frame with no GPU object
made and no game work is the load.

| Case | Before (worst frame) | After (worst frame) |
| --- | --- | --- |
| Night start, click to dusk screen | 933 to 1000 ms | 17 to 18 ms |
| Dusk screen (rite up) | 100 to 115 ms | 19 ms |
| First 1 s of the night | 19 to 20 ms | 19 ms |
| End screen, first 1.5 s | 568 to 867 ms | 18 to 21 ms |
| `trail-additive` | made at 160.7 s of play | made in the night's first frame; none late |
| Practice yard at 8:00, first 1 s | 717 to 1650 ms (yard build) | 18 to 32 ms |
| Practice yard at 8:00, first 3 s of play | 82 to 118 ms (1 pipeline) | 32 ms (0 pipelines) |

What it was and what changed:
- **One yard per session** (`scenes/world.ts`). The title backdrop, every night and the end
  screen's backdrop share one `createWorldArt` (688 ms of CPU and about 20 pipelines each time
  it was built). `WorldArtParts.reset(dawn)` (additive, `art/index.ts`) puts it back to dusk.
  The end screen no longer builds a second yard; the report is unchanged.
- **Audio context made behind the title** (`game/shell.ts`, 1.5 s after the shell starts).
  Made on the first gesture, it cost 170 ms on the click of "Begin the night".
- **Paint warm-up behind the title** (`scenes/title.ts`, 1.2 s after the title shows). It ran
  on the dusk screen, where its frame (100 to 150 ms) landed on the begin click. The night still
  calls it, which does nothing once the title has.
- **Trail pipeline** (`fx/index.ts`): a triangle of no size is drawn with the trails' shared
  material for the night's first 4 frames.
- **Codex silhouettes** (`art/dead.ts`, `art/dead-rig.ts`, `scenes/codex.ts`):
  `Crowd.silhouette` (0..1, rides the instance emissive as a negative) zeroes the lit colour and
  the glow, so an unmet one is a black shape with no eyes and no lit bell. Screens:
  `docs/design/screens/local/w5-hitch/codex-unmet-dead:*.png` and `codex-met-dead:bell-eater.png`.

Files outside this lane, touched additively: `art/index.ts`, `art/dead.ts`, `art/dead-rig.ts`
(art), `fx/index.ts` (fx), `scenes/codex.ts`, `scenes/title.ts`, `game/shell.ts` (shell).

### Boss hitches (`ws/w13-perf`)
The report: at the Bell-Eater (about 10:00, 1366x768) p99 51 ms, max 219 ms, 19 frames over
50 ms; at 0:30 max 151 ms, 4 over 50 ms. Target: p99 under 20 ms, nothing over 50 ms after the
night's first second.

Tool: `node scripts/perf-boss.mjs --case early|late|boss --flow dev|real --seed N` against a dev
server (`--port`, default 5820). It reports frame intervals, main-thread work per frame, long
tasks, every pipeline made (with scene and night time), heap rate and machine load;
`--trace` writes a Chrome trace, `--profile` a CPU profile.

#### Causes, by weight
1. **The machine, not the game.** This box ran at load 15 to 76 (other agents' builds and
   browsers). Main-thread work per frame stays at p50 1.5 to 2.5 ms, but frames wait for the
   CPU: in the trace, long tasks of 46 to 73 ms wall held 4 to 9 ms of thread time. Interleaved
   runs (real flow, seed 3, speed 16) show the hitches follow the load, not the window:

   | window | load | fps | p99 ms | max ms | over 50 ms |
   |---|---|---|---|---|---|
   | boss | 23 | 54.6 | 66.7 | 441 | 25 |
   | late (no boss) | 17 | 60.0 | 18.7 | 19.9 | 0 |
   | boss | 19 | 46.4 | 86.4 | 191 | 75 |
   | late (no boss) | 30 | 34.0 | 268 | 520 | 122 |

   On a quiet machine before any change the boss ran p99 18.3, max 18.6 to 20.7, none over
   50 ms, and 0:30 ran p99 18.6, max about 19.
2. **Nine engine post passes compiled mid-night.** `PostStack` makes its lazy passes (fxaa,
   outline, ao, ao-blur, dof, taa, ssr, motion-blur, upscale) one a frame, 120 post frames after
   it was made: about 1.6 to 1.9 s into the first night at real speed. Each is a synchronous
   pipeline build. This was the 0:30 spike's cause (and the 1-2 s ones). Every game material and
   fx pipeline was already warm (pipeline log: none made after the night's first half second
   other than these nine).
3. **Boss-only DOM churn.** The Bell-Eater's name mark and the off-screen arrows moved by
   `left`/`top` every frame: a layout plus a repaint of `.gw-threat` and `.gw-threat-text` each
   frame (about 1100 paints each in 30 s) and about +35 ms/s of style, layout, layerize and
   hit-test that only the boss window had.
4. Garbage: about 16 MB/s, minor GC 116 ms over 30 s, no long pauses. In Node the boss frames'
   art draw made about 250 kB a frame of boxed numbers; `Math.hypot` in `art/dead.ts` was a
   third of it.

#### Fixes
- `game/post.ts` `warmPostPasses(ctx)`: `PostStack.warmAll()` (public) when `coldPasses > 0`.
  Called from the title's idle warm-up (with `warmPaint`) and on night entry. Now: 44 pipelines
  made, 0 after the night's first half second (early real flow, seed 3).
- `.gw-hud` is a size container; `.gw-threat` and `.gw-warnarrow` move by
  `transform: translate(Xcqw, Ycqh)` with `will-change: transform` (`ui/style.ts`,
  `ui/threat-mark.ts`, `ui/warn-arrow.ts`). Same place, same look, no layout. Checked by
  screenshot (`docs/design/screens/local/w13-perf/boss-marks-*.png`) and by each mark's rect.
- `art/dead.ts`: three per-frame `Math.hypot` calls are a plain `Math.sqrt` (a quarter less
  garbage in the boss draw in Node).
- Guard: `game/prewarm.test.ts` plays seed 1 with the bot on a fake device into the Bell-Eater
  fight (fx and art drawn at 0-2 s, 28-34 s, 300-304 s and 24 s of the boss) and fails if any
  pipeline is made after the first second. Checked by mutation: with `art/dead.ts`'s warm frames
  set to 0 it fails and names the brute, wraith, bell-eater and grave-knight pipelines.

#### After (seed 3; the machine stayed loaded, so the load is part of each row)
| case | load | fps | p99 ms | max ms | over 50 ms | pipelines after 0.5 s | work p50 ms |
|---|---|---|---|---|---|---|---|
| before, boss (reported) | ? | | 51 | 219 | 19 | 9 | |
| before, 0:30 (reported) | ? | | | 151 | 4 | 9 | |
| after, early real flow | 72 | 28.5 | 205.7 | 583 | 263 | 0 | 1.5 |
| after, boss dev flow | 47 | 20.2 | 267.2 | 483 | 217 | 0 | 2.5 |

The after rows are starvation (work p50 of 1.5 to 2.5 ms against 17 to 32 ms intervals; the
worst frames did 2 to 14 ms of work). They prove only that nothing is compiled mid-night. The
p99 target must be re-measured on a quiet machine: `node scripts/perf-boss.mjs --case boss`
and `--case early --flow real`, load under 4.

Files outside this lane, touched: `ui/style.ts`, `ui/warn-arrow.ts`, `ui/threat-mark.ts` (HUD),
`scenes/title.ts`, `scenes/night.ts`, `game/post.ts` (shell), `art/dead.ts` (art).

### First load (`ws/w14-load`, from main cd89ac5)

The user: "initial game load is a bit slow". Measured with a new harness,
`node scripts/perf-load.mjs` (cold browser per run; its own gzip server for `dist/`, since
`vite preview` sends no gzip and GitHub Pages does; `--profile none|fast3g|both`, Fast 3G is
562 ms RTT, 1.44 Mbit/s, CPU 4x; `--dist a,b` alternates two builds run by run; `--timeline`,
`--cpu`, `--json`). The page presses "Begin the night" itself the moment the title is armed.

#### Causes, by weight (main, CPU profile of an unminified build, nav to cards armed)
1. The ground's paint (`paintGround`: bake, dais, soil, cobble sheets) ran on the main thread
   inside the title's yard build: about 1.6 s of 2.5 s of `createWorldArt`. 4x on a slow CPU.
2. Nothing on screen until every script had downloaded and the yard was built: FCP 1.6 s
   unthrottled, 8 s on Fast 3G (a black page).
3. Script download on a slow line (456 kB gzip, about 3.2 s on Fast 3G). Not changed.
4. Sound rendering (`audio.prepare`, about 1 s of main thread, sliced) and the audio context
   (about 0.4 s in one task at 1.5 s). Sliced or already deferred; not changed.

#### Fixes
- `art/ground-bake.ts`, `art/ground-worker.ts`, `art/ground-painted.ts`: the four sheets are
  painted in four workers, started as the entry module runs, while the GPU comes up. The worker
  is inlined (`?worker&inline`): a separate worker file cost a whole round trip (0.9 s on
  Fast 3G). `createGround` takes what is painted and paints anything missing itself, so a
  failed worker only costs time. `art/yard-ground.ts` (art lane) is split so the parts need no
  yard: `bakeGroundBase` + `stainGround` (the alpha that needs the graves) + `paintGroundPart`;
  the pixels are the same (test: `art/ground-painted.test.ts`).
- `index.html`: the name, the lede and "Loading the graveyard" in HTML and CSS, laid out like
  the title; Cinzel 800 is declared there too so the name is in its face (Vite gives it the
  same hashed file as `game/fonts.ts`). `main.ts` removes it when the title is up, when WebGPU
  is missing, and on a crash.
- `performance.mark`s for the harness: `gw:main`, `gw:engine`, `gw:ground(-part)`, `gw:shell`,
  `gw:ready`, `gw:world`, `gw:sound`, `gw:title`, `gw:night`, `gw:warm-post`, `gw:warm-paint`.

#### Before and after (median of 5, alternating builds; load average in each run's row)
| | main, none | after, none | main, Fast 3G | after, Fast 3G |
|---|---|---|---|---|
| first contentful paint | 1584 | 72 | 7984 | 808 |
| title armed (Begin takes a click) | 1852 | 1207 | 8155 | 6083 |
| class cards armed | 2280 | 1775 | 8778 | 6617 |
| Begin to first night frame | 90 | 59 | 82 | 78 |
| long tasks before the cards | 1554 | 706 | 4064 | 1539 |
| pipelines more than 1 s into the night | 0 | 0 | 0 | 0 |
| load average | 24 to 16 | 24 to 15 | 15 to 9 (one at 19) | 14 to 9 (one at 20) |

Chunks: index 605.1 to 626.1 kB (gzip 205.7 to 212.1, the inlined worker); engine 621.9 and
rules 188.8 unchanged; index.html 1.1 to 2.5 kB. Worker paint per part 60 to 110 ms.

#### What remains, by harm
1. Script download on a slow line: 3.9 s of Fast 3G before any code runs. Splitting the night,
   codex, ossuary, fx and HUD out of the title's chunk (maybe 50 kB gzip) needs the flow's
   scene factories to be async (`game/flow.ts`, `game/shell.ts`); the night chunk would load
   behind the title.
2. The rest of the yard build: about 1 s on a 4x CPU (`layHeadstones`, `outside`, `grass`,
   `mergeGeometry`, `transformGeometry`). Same worker treatment for the geometry is possible.
3. Sound rendering on the main thread (about 1 s, sliced) and the audio context (0.4 s, one task).
4. About 1.4 s from engine up to title armed on Fast 3G: yard build, first frame, the 350 ms
   arming.

Files outside this lane, touched: `art/yard-ground.ts` (art), `index.html`, `main.ts`,
`game/shell.ts`, `scenes/world.ts`, `game/post.ts`, `game/paintwarm.ts` (marks only).

## Requests
- **Art lane:** `art/yard-ground.ts` is split into parts that need no yard (see "First load");
  keep new ground layers either in a part or in `stainGround`, or the worker paint goes stale.
- **Shell / PM:** async scene factories in `game/flow.ts` would let the night, codex and
  ossuary load as their own chunk behind the title.
- **HUD lane:** consider a lower cap on live damage numbers (now up to 64, 14 new a frame).
- **Rules lane:** `moveEnemies` and `stepShards` make about 36 kB of boxed numbers a step
  (`Math.hypot`, numbers returned across calls). Not a frame-time problem today; left alone so
  the deterministic traces do not change.
- **PM:** `Settings.adaptive` is a new saved field (default on, repaired on load).
- **HUD lane:** a look that appears only mid-animation (a keyframe with a filter or blend the
  resting rule lacks) is not warmed. Put such looks in a rule of their own.
- ~~**PM:** decide the governor's floor~~: 0.7, done in round 3.
- ~~**Shell / art lane:** the end screen builds a second yard~~: shared yard, done in `ws/w5-hitch`.
- **Fx lane:** `fx/hero.test.ts` "would catch it: with the rule off" fails on main 838731e
  (3 against 3), the same on this branch; `pnpm check` is red on it alone.
- ~~**Fx lane:** `trail-additive` is made at first use~~: warmed, done in `ws/w5-hitch`.
- **HUD lane:** `ui/pointer.ts` still moves by `left`/`top` (its test reads `style.left`);
  it could use the same `cqw`/`cqh` transform as the threat marks. The `gw-low` and `gw-rage`
  box-shadow animations repaint the orb every frame (about 670 paints in 30 s); an opacity
  animation on a pre-shadowed layer would not.
- **Art lane:** the dev scenes (`scenes/dev/*`) still build their own yard; harmless (dev only).

## Upstream asks
- `createRenderPipelineAsync` through the renderer (or an async `renderer.warm(list)`), so the
  title's 33 pipelines compile off the main thread. Today only compute has an async path.
- `audio.prepare` rendering in a worker (or an `OfflineAudioContext`), so sound rendering
  does not share the main thread with the first title frames.
- `PostStack` warms its lazy passes during play by default (`warmAfterFrames` 120), which
  compiles nine pipelines in the first seconds of play. Warm them at creation or idle, or
  document `warmAll()` for load screens. Workaround: `game/post.ts` `warmPostPasses`.
- The pipeline warmer's `draw(0)` scratch passes make Chrome warn "vertexCount 0" in the
  console. A one-vertex draw into the 1x1 target would be silent.
- The loop should pace from the frame callback's timestamp, or `createGame` should expose
  `loop.frames: 'external'` as `composeGame` does. Workaround: `game/pacing.ts` wraps the host.
- `createFloats` should hide a finished label without dropping its layer (opacity, not
  `display: none`). Workaround: two CSS rules in `game/styles.ts`.
- A public pipeline warm-up (`renderer.warm(list)`); the workaround draws zero-size instances.
- Changing `setResolution({ scale })` remakes every scene target in one frame (under 0.5 ms on
  an M4; unmeasured on a weak GPU). A way to spread it, or to keep both sets, would make it safe.

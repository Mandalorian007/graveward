# fx (wave 1) · Branch: ws/fx

**Owns:**
- `games/graveward/fx/**`
- `games/graveward/scenes/dev/fx.ts`

**Contracts:** you own C10 (`createFx` in `fx/index.ts`; keep the signature). You read C3 (`view.actors: SkillActor[]`, `view.ground: GroundEffect[]`, `enemies.states` bits, `shards`), C4 (`RunEvent`: `cast`, `hit`, `kill`, `state`, `chain`, `shrine`, `grave-sealed`, `union`, `vow`, `boss`, `level`) and C7 (`STATE_COLOR`, `STATE_BIT`).

**Goal:** make the skills and the chains *visible*. Two playtest questions are yours. "Can you tell which state is which at a glance, in the middle of a horde?" and "Do you notice a chain firing without being told?" Each skill must look like its graveyard tool: spade, nails, wheel, candles, bell, epitaph, coffin with bearers, grasping hands, ravens. Each state must own its colour **and** a distinct mark (D-004). Juice the hits without hiding the readability.

## Items
1. **The four state marks,** readable in a crowd, each a colour plus a shape:
   - **Fresh graves** (ground): a mound with a soul-green wisp. Graves are `GroundEffect` kind `grave`.
   - **Pinned** (enemy): iron-blue nails standing out of the body, plus a small ring at the feet.
   - **Candlelight** (ground): a pool of flame-orange light around each candle, with a soft edge (a decal or ground disc plus a point light, within the light budget agreed with art: 6 for fx).
   - **Named** (one enemy): a crimson epitaph sigil floating over the head, visible through the crowd.

   Enemy marks draw from `enemies.states` via instance lists: one draw per mark type, never per enemy.
2. **Every skill's visuals** from `SkillActor.part` and `t`:
   - Arc swing: a spade arc trail.
   - Coffin nails.
   - The burning hearse wheel, rolling.
   - Candles: a candle mesh with a flame.
   - The bell toll: an expanding ring.
   - The Last Words carve.
   - Pallbearers: four spirits and a coffin slam.
   - Grasping hands.
   - Ravens circling and diving.
   - The union and the vow.
   - Oath variants that look different (e.g. Six Feet Under's trench, Thousand Lights' fire walls).

   rules-core is defining the exact `part` strings in parallel. Write your renderer as a table keyed by `skill` + `part` with a sensible default (a glowing shape at the actor) so an unknown part still shows. In your log, list the parts you expect, so the PM can reconcile them.
3. **Ground effects** per `GroundKind`, faded by `ttl / life`.
4. **Events:**
   - Hit sparks; crit bigger.
   - Kill bursts (bone shards, dust).
   - A **chain flash**: a bright line or arc from the source to the target in the state's colour, plus a burst, so a chain reads as "these two things talked". Make it visible every time, and bigger when `first`.
   - Shard pickup sparkle.
   - Shrine effects.
   - Level-up pillar on the hero.
   - The elite rise.
5. **Shards:** soul shards on the ground (instanced, a subtle glow, homing streaks). Pale blue-white, not a state hue.
6. **Pools:** particles via `ctx.particles` (opt-in at boot; it is on), `Trail` for swings and the wheel, `Decals` for ground marks. Fixed pools, no per-frame allocation.
7. **Dev scene** `scenes/dev/fx.ts`: a fake run that cycles every skill, every ground kind, all four states on a crowd, and chain flashes. Keys to step through. This is how the PM and the user review your lane before it is wired.
8. **Tests:** fake-GPU build, no validation errors, draw-call budget (≤ ~20 draws for fx at full load).

## Done when
- `pnpm check` and `pnpm build` pass.
- Screenshots of each skill and each state in a crowd at 1280×720, read cold. Ask yourself: can I name the state at a glance?
- The fps at 300 dead with all states shown is in your log.

## Log

### 2026-12-14: fx lane, first pass (branch ws/fx)

**What landed**
- `fx/index.ts`: `createFx(ctx)` returns the fx renderer. `draw(frame, view, camera)` draws:
  - the state marks on the dead: Fresh grave (green wisp and ground disc), Pinned (blue rings and nails), Candlelight (orange pool and foot flames), Named (crimson sigil and ring, plus the thread to its namer).
  - ground marks: graves, candle pools and wheel fire.
  - skill actors, table-driven by skill and part, with a default.
  - events: hit sparks, kill bursts, the chain arc with its name, level, shrine, elite-rise and grave-sealed.
  - pooled particles through `ctx.particles`, and up to 6 point lights.
- Supporting files:
  - `fx/glow.ts`: one custom glow material in three batches (additive, on-top and dark). Shapes: disc, ring, beam, sigil, flame, star and arc.
  - `fx/batch.ts`: instanced glow and solid batches. `fx/meshes.ts`: procedural nail, coffin, bell, wheel, spade and hand meshes.
  - `fx/palette.ts`: state RGB from `STATE_COLOR`, plus the neutral fx colours. `fx/parts.ts`: the part table. `fx/chain.ts`: the state a chain leaves.
- `fx/fake-view.ts`: a deterministic fake run with one mode per skill, plus all, states, ground and events. It is used by the gallery and the tests.
- `?scene=fx` (dev only, `scenes/dev/fx.ts`): the gallery.
  - Params: `mode=<id>`, `n=<dead>` (default 300), `fx=0` (fx off, as a baseline), `at=<s>` (freeze at a time).
  - Keys: `[` and `]` change the mode, C fires a chain, `-` and `=` change the crowd, P pauses.
  - The overlay shows fps, fx CPU ms, frame CPU ms and GPU ms. The same values are in `#fx-dev` dataset for e2e.
- `fx/fx.test.ts` runs on the fake GPU. It checks:
  - every mode for 150 frames: no GPU errors, at most 16 lights, and **at most 20 draws for fx at full load**.
  - the scene's own light stays at index 0.
  - every expected part maps, and an unknown part draws the default.
  - every skill has parts, and the chain state is right.

**Expected parts.** Values are `SkillActor` fields as fx reads them. The table is `EXPECTED_PARTS` in `fx/parts.ts`; an unknown part draws a neutral default mote, so nothing is invisible. Names are reconciled with ws/rules-core (a648acb):
- gravediggers-arc:
  - `swing` (60° each side) and `swing-half` (90°, rank 3+).
  - x,z = the hero, yaw = the swing centre, t = 0..1, scale = reach as a multiple of 3.2 m.
- coffin-nails:
  - `nail`: in flight, yaw = heading, t = dist/range.
  - `nail-fall`: the rain, y = height, t = 0..1 of the fall.
- hearse-wheel: `wheel`. x,y,z, yaw = heading, scale = size.
- vigil-candles: `candle`. Assumed, because rules-core does not put actors for it yet.
- passing-bell:
  - `ring`, `echo` and `knell`, all drawn as a toll. t = radius/max, scale = the current radius.
  - `bell`: t = 0..1 of a swing.
- last-words: `epitaph` (alias `carve`). y = epitaph height, t = 0..1 of the carving.
- pallbearers and funeral-march: `coffin`, `bearer` (t = lift) and `slam` (scale = radius). funeral-march also uses `bell`, `ring`, `echo` and `knell`.
- grasping-plot: `hand`. Assumed, because rules-core does not put actors for it yet.
- murder-of-ravens: `raven`. t: 0 circling, 0.5 diving, 1 climbing. `dive` is an alias.
- ossuary-choir: `chorister`.

**Verified** (gallery screenshots in `docs/design/screens/local/fx/`, 1280×720, read cold):
- Each skill has `<skill>.png` and `<skill>-at.png`.
- `all.png` shows every state in a 300-dead crowd. `states.png`, `ground.png` and `events.png` cover the rest; `events.png` includes the chain arc and an unknown part.

**Assumed** (no rules-core output yet):
- the parts for vigil-candles and grasping-plot.
- that the event payloads match `rules/types.ts` as written.

**Timing** at 300 dead with all four states shown (mode `all`), Apple GPU on this Mac:
- fx CPU is 0.27–0.35 ms a frame, frame CPU is 0.3–0.6 ms, and GPU is 2.3–3.5 ms (timestamp queries).
- fx draws stay at 20 or fewer (test-enforced).
- Headless rAF fps reads 11–38 whatever the load (the headless compositor throttles it, and `fx=0` gives the same), so it is not a measure. A real-window fps check on an integrated GPU is still to do.

**Deviations from the brief**
- Ground marks use instanced glow quads, not `Decals`. That is one draw, and the marks fade and pulse per instance.
- Fire (the wheel's trail) is a pale corpse-fire, bone-white. Red would read as Named and orange as Candlelight.

**Requests**
- Shell (`main.ts` post settings): the engine defaults turn on `godRays` (centre top) and `mist`. godRays smears every additive state glow into rays that converge at the top of the screen, which makes the states harder to read. Please disable godRays or tone it down hard. Mist is fine, but it hides marks on the bottom third.
- Art:
  - Do not draw `ctx.particles`; fx owns and draws it.
  - Please export the enemy heights per kind. fx uses `KIND_HEIGHT` and `KIND_RADIUS` in `fx/palette.ts` until then.
- Lights: fx uses at most 6 of the 16 point lights. The scene's own lights must be pushed before `fx.draw`.
- PM:
  - on this branch's base (3e73e46), `rules/run.ts` imports `./build`, which the old `build/` ignore rule kept out of git. The gates ran with an untracked local copy (not committed). main e9ffd38 fixes the ignore.
  - `vite.config.ts` ignores `**/.claude/**` in watch, so HMR is dead in every agent worktree. Restart the dev server after each edit, or narrow the ignore.
- rules-core: please put actors for vigil-candles (`candle`) and grasping-plot (`hand`), or tell me your names. Unknown names still draw the default.

### 2026-12-14: Review pass (branch ws/fx)

Read cold from screenshots of every gallery mode and every skill at 50 and 300 dead, full size and as 640x360 tiles. The first pass was too bright: big filled pools and thick rings flooded the screen, the hero disappeared under the bell, and two states shared a shape.

**What a player sees now**
- Each state is one colour and one silhouette, the same four the HUD draws (`stateMark` in `ui/glyphs.ts`):
  - Fresh grave: a green wisp, a thread winding up from a bead. It circles the marked dead at chest height and rises from each mound. It was a flame shape, the same as Candlelight.
  - Pinned: one blue nail driven down through the body with its head clear above, and a thin ring at the feet. It was two or three sideways nails and a thick ring.
  - Candlelight: one small flame at the feet, inside a pool that is a thin rim and a faint wash. The pool was a solid orange disc.
  - Named: a crimson lozenge with a carved cross over the head, drawn over the crowd. It was an arched tablet.
- Skill effects are neutral and thin. Ring widths are now in metres, so a big ring stays a line; rings have no fill. The bell's toll, the level shaft, the union rings and the shrine columns no longer veil the hero.
- A chain is the loudest thing on screen and the shortest: a comet in the state's colour leaves the source (small ring), crosses in 0.16 s, lets go of the source and lands in a ring and a burst of motes. 0.55 s in all, 0.85 s the first time. It is drawn over the crowd. A still frame shows which end is the target.
- A kill has its own shape: a puff of grave dust, a thin bone ring on the ground and bone shards. A hit is only sparks (a star on a crit).
- Bearers and choristers are pale upright shades, not flames. Soul shards are smaller and dimmer. Elite-rise uses bone; storm violet belongs to the storm shrine alone.
- Bloom from fx is about a third lower overall, so state hues stay their own colour and do not go white.

**Already good:** the pale corpse-fire, the one-list-per-mesh structure, the fake run and gallery, the draw path (no allocations found on reading).

**Correctness and load**
- The flash pool is two pools: 48 that must show (chains, shafts, shrines, boss) and 64 that may be dropped (kill puffs, crit stars). A flood of kills cannot push out a chain.
- Particle emits are capped per drawn frame (`MAX_EMITS` 200, under the engine's 256), and hits, kills and state pops stop at 96 so chains and shrines keep theirs.
- The over-the-crowd batch holds 1024 quads (was 64): every chain the pool can hold plus the sigils.
- `dispose` now destroys fx's meshes and materials too. A trail slot reused by the same actor id after a gap starts a fresh ribbon.
- `createFxOn` returns `stats` (instances, dropped, chains, flashes, lights, emits), written in place.
- New tests on the fake GPU: 500 dead with all four states for 120 frames (draws 20 or fewer, lights 6 or fewer, nothing dropped); an empty night and events before the first view; 6000 events and then 500 chains in one frame; four create and dispose cycles leave no live GPU buffer behind; every bright, saturated neutral sits more than 25 degrees from each state hue.

**Dev gallery**
- `n=` now sizes the one-skill modes too. The hero stand-in is pale so the centre can be judged.
- The gallery turns the engine's god rays and floor mist off while it is open and puts them back on exit. `post=default` keeps them, to compare.

**Not verified**
- Frame rate. Headless fps is throttled and is not a measure; fx CPU read 0.1 to 0.4 ms a frame at 300 dead in the gallery overlay. A real window on an integrated GPU is still to do.
- Everything was judged on grey capsules over a black floor. The kill puff is quiet there and needs a look on the real ground and the real dead. Candle pools look strong on the black floor because the point light is the only light.
- Motion: the chain was read from stills at three moments, not from video.
- `dispose` followed by a new fx was run on the fake GPU only.

**Requests**
- Shell (`main.ts`, `post`): add `godRays: { enabled: false }`. The rays smear every additive mark toward the top of the screen. For mist, `mist: { enabled: false }` is what the gallery was tuned with. If the shell wants ground mist, keep it out of the play area: start from `mist: { density: 0.15, top: 0.85, bottom: 1, lightScatter: 0 }` and check it against `?scene=fx&post=default` (those numbers are a starting point, not tested). Bloom at intensity 0.8, threshold 1.0 is what fx is balanced for.
- HUD: the chain name is yours; fx draws the arc only. The arc lasts 0.55 s (0.85 s first time), so the name should appear with it and may stay longer. No change is needed to the HUD glyphs: the world marks were moved to match them.
- Art: marks sit at `KIND_HEIGHT` plus a margin (nail head about 0.9 m above the head, sigil above that). Please keep headgear and elite crowns under that, and keep the dead and the ground free of the four state hues.
- rules-core: a chain's arc starts at the nearest actor of the `from` skill, then at matching ground, then at the hero. A source position on the `chain` event would make it exact (proposal for the PM, contract change).

## Wave 2 (2026-12-14): fx on the real night

Fx now draws the real rules' view over the real yard, crowd and Warden. Judged from stills of the gallery's fake `danger` mode and of bot-played nights (seeds 1 to 3) at 60 s, 300 s, an elite's cleave, both shrine gifts, an elite rising, the boss at 610 s and the boss enraged, at 1280x720 and 667x375.

**What a player sees now**
- Enemy warnings are a thing of their own: a patch of ground darkened with soot, a hard white-hot rim round exactly the area that will hurt, and an ash-pale fill that creeps from the attacker to the rim. It lands when the fill is full. No skill of the hero's fills the ground, and the colour is near-white (no state hue, no gold, no violet), so the filled shape is what says danger.
  - Cleave: the knight's real sector (reach and half-angle from the rules). Slam: the whole circle.
  - Charge: the whole lane, filling from the boss outward, with faint chevrons pointing the way it goes.
  - Toll: the whole circle shows faintly while it winds up; then a hot band as wide as the part that hurts runs out to a thin rim that marks where it stops.
  - Rise: not a blow, so nothing fills. A bone ring tightens onto a dark patch where the elite climbs out.
- Shrines (art does not draw them): each has a quiet beacon when ready and an arc that refills while it is spent. The pyre's beam and the storm's forked arcs are drawn from `shrineFx`; while `stormT` or `pyreT` runs, a thin arc round the Warden's feet counts it down. Storm is pale ice-white now, not violet.
- Open graves: a dark pit that shrinks as it is sealed, a ring at the standing distance (1.4 m), a bone arc that shows sealing progress, and a breath of cold light. Sealing ends in bone dust, not in a state colour.
- The boss: a slow ring beats at its feet from the moment it rises. Enraged, the ring is faster and hotter, soot comes off it and it carries a light. Rise, rage and death each flash at the boss, not at the hero. A dawn tier going up sends one pale pulse out from the Warden and ash falls after.
- Chains start where the rules say (`sx`, `sz`), not where fx guessed.
- Smaller and quieter: impact flashes are shorter, kill rings and soul shards are dimmer, so a late night (1,500 fx instances) still shows the warnings on top.

**Contract edit (made on the PM's behalf, as authorised)**
- `RunEvent` `chain` gained `sx: number` and `sz: number`: the other end of the arc. `x`, `z` stay where the state was cashed in. The source is the wheel, the coffin's landing, the toll's centre, or the hero for ravens, candles and the plot; for a slam in candlelight it is the nearest candle or fire wall.
- Emitted in `rules/world.ts` (`chain(id, from, to, x, z, sx, sz)`) from `rules/skills/{wheel,pallbearers,rings,ravens,plot,candles}.ts`. No allocation, no rng use. `docs/architecture.md` C4 row updated. `audio/route.ts` needed nothing; `audio/route.test.ts` got the two fields in its literals.

**Real strings**
- `parts.ts` knows only what the rules emit, and only under the skill that emits it; `nail-fall`, `knell`, `hand`, `dive` and the part-alone fallback are gone. A test plays a real night and fails if any actor part falls to the default renderer.
- Sizes come from `@game/art` (`KIND_HEIGHT`, `KIND_RADIUS`, `WARDEN_HEIGHT`, `WARDEN_RADIUS`); fx keeps no copies. The wheel's radius is read from the actor's height.

**Dev gallery**
- `?scene=fx&mode=sim&seed=1&t=<s>`: the real rules played by the bot, fast-forwarded and paused at `t`. `until=<cleave|slam|charge|toll|rise|beam|arc|rage|sealing>` runs on until that is on screen. `god=0` lets the bot die; `stay=<n>` stays past that many dawns (default 3); `live=1` keeps playing.
- `mode=danger`: every warning, both shrine gifts, an open grave and the boss calm and enraged, on a loop. `at=<s>` pauses a fake mode.
- The real yard, crowd and Warden are behind fx (`createWorldArt`). `yard=0`, or a failure to build the art, falls back to the plain floor and says so in the overlay. It did not fail here.

**Budgets**
- 17 draws at most (limit 20), 6 point lights, no allocation in `draw`. The shard batch holds the rules' cap (1,200). New fake-GPU tests: the `danger` run for 21 s, each warning kind as exactly an underlay and a shape, a real night of 700 s drawn from 140 s on (boss, rage, past dawn), and the chain arc's start.

**Not verified**
- Frame rate. Headless fps (10 to 30 here) is not a measure. Fx CPU read 0.3 to 1.3 ms a frame at 1,400 to 1,500 instances.
- Motion. Warnings were read from stills at several moments of the fill, not from video.
- The boss's slam on a real night: the bot keeps its distance, so string seeds 1 to 3 never drew one. It is covered in `danger` mode and by a test on numeric seed 2.
- Dawn-tier ash and pulse were not caught in a still.

**Requests**
- ui (`ui/hud.test.ts`, `scenes/dev/hud.ts`) and shell (`scenes/dev/audio.ts`): chain event literals need `sx` and `sz`.
- Shell: call `fx.draw` after `art.draw` (art sets the frame's lights and fx adds to them), pass the real view each frame, and feed every drained event to `fx.onEvents`.
- Art: the pyre brazier burns red-orange, close to Candlelight and Named. Shrine bodies exist but fx draws their ready and spent state on the ground. Headstones and their mounds can hide the Warden completely when the hero stands behind one.
- Rules: grave mounds and soul shards pile up late (36 graves, 1,200 shards on screen); the ground gets busy. A look at the caps may help more than dimming.

## Wave 3 (2026-12-14): hierarchy and overdraw (branch ws/w3-fx)

The owner rejected the build: late night was a wall of blue rings and nails, and effects added lag. This pass sets an order of loudness and cuts what the fx layer shades.

**What the player sees**
- Danger first. Every warning now has three parts: a soot back that dims the crowd under it, the filling shape, and an outline drawn over everything (no depth test) that beats faster as the blow nears. The boss's toll is a travelling line, not a filled band.
- Marks on the dead are quiet. Pinned is the nail alone; the ground ring under each Pinned body is gone (elites and the boss keep it). Past about sixteen marked bodies on screen, a fixed hashed share stays full size and the rest shrink and dim. Every marked body still carries its mark. Candle flames and grave wisps follow the same rule.
- Ground: the grave rim and the candle wash disc are gone; candle rims dim when several overlap. The Grasping Plot no longer paints a dark disc over its whole area: it is hands, a small dark patch under each, and a thin rim.
- Big rings are lines. Any ring wider than 1.7 m is drawn as short strips along the circle, so it shades the line and not the square around it.
- Chains: the first link, or one after a 0.22 s gap, gets the full arc, a wider beam, a longer hold and a star and ring where it lands. Links inside the gap show a star at the target only, so a burst reads as one beat and not a net of lines.
- Hits: three sparks for a hit, twelve and a bigger star for a crit. Kills lose their ground ring. The slam cracks the ground (bone star, dust). The Passing Bell's toll is one white line; the old silver bloomed blue and read as Pinned.
- Boss: a bone arc around its feet shows how much hide is left; when the hide turns a hit away, an ash plate flashes over its chest with iron sparks. Rage adds a soot disc and a flickering danger ring around it.
- Shards are smaller and dimmer on the ground, brighter with a longer streak when they fly to the hero, and land with a small star at the chest.

**After the critic's notes (same day)**
- Chains come in three sizes. The first time a chain fires in the night: a long, wide arc from the cause to the target, a shaft and a ring in the state's colour, 36 motes; it is never held back. A chain not seen for 8 s: the same, smaller. A routine repeat: a thin short arc, at most one every 0.3 s; the rest show a star where they land.
- The Warden being hurt now shows in the world (`hurt` was not drawn before): a bright arc at their feet on the side it came from, over a soot back, and a ring that closes on the attacker. Crowd bites show at most once every 0.14 s; a boss blow always shows, larger.
- The hero is kept clear: shard pickups blink once per 0.16 s at the feet (dozens a frame had stacked into a white blob on the chest), and the Passing Bell's line has no fill and only brightens once it has left the Warden.
- Sound: fx starts no sounds and emits no events, so there is nothing to limit here. The 19 starts a second come from the audio route reading rule events.

**Contract (authorised)**
- `RunView.bossHide01?` (1 = the hide lets everything through, 0 = spent) and `RunView.bossAbsorbT?` (seconds since the hide last turned damage away). Set in `rules/world.ts` (`hit`, hide refill) and `rules/run.ts` (`syncView`). Optional, so other lanes' view literals need no edit. `docs/architecture.md` C3 row updated. No rng use, no allocation.

**Measured** (`fx/cost.test.ts`: real bot nights, fake GPU, ten-second means; seeds 1 to 10; `FX_SEEDS=... FX_LOG=1`)

"Cover" is screens of fragments shaded by fx glow quads whose centre is in view (1 = every pixel once). It is an estimate from quad size, not a GPU count.

| | instances, mean | instances, peak | cover, mean | cover, peak frame |
|---|---|---|---|---|
| 300 s before | 264 | 498 | 1.06 | 4.46 |
| 300 s after | 386 | 998 | 0.18 | 0.85 |
| 560 s before | 465 | 778 | 2.21 | 5.48 |
| 560 s after | 622 | 1258 | 0.25 | 0.97 |

Instances rose (a line ring is 24 to 44 strips) while shaded area fell about six-fold at 300 s and nine-fold at 560 s. Draw calls are unchanged (limit 20). The test now fails above 0.8 screens mean or 1,800 instances.

**Seen** (`docs/design/screens/local/w3-fx/`, seed 4, `before-*` against `r3-*`): real nights at 60, 300, 560 s, boss and rage at 1280x720; 100 ms frame runs of the `danger`, `events` and `all` gallery modes.

**Not verified**
- Frame rate on a real GPU. Cover is an estimate; no GPU timing was taken on an integrated card.
- Motion at real speed. Sequences are stills 100 ms apart from a paused gallery.
- The hide arc and absorb flash on a real night: seen in `danger` mode only. In the real boss stills the bot stood far off and the boss's feet were covered by the crowd.
- Reliquaries: fx draws none (nothing in the view names one), so this pass did not touch them.
- Hitstop and screen shake: none added; both live in the shell.
- The three chain sizes and the hurt mark were seen in the `events` gallery and in six frames of one real night (seed 4, 560 s), not across seeds. The cost table was taken before them; the two default seeds pass the budget with them in.
- Whether a first-timer can point to a chain in a 10 s clip: not tested with a person or a video.

**Still wrong, worst first**
1. Damage numbers are now the loudest thing on screen ("9" on every body, stacks of "97", some over the boss bar and the HUD). They are `ui/hud.ts`.
2. Plot and trench rims are thin but long; four or five at once still cross the screen as blue arcs.
3. Candle rims still stack three or four deep around the hero.
4. Quieted marks lean on the body tint from the crowd art lane. Without it, a dimmed Pinned body is hard to tell from a plain one at 667x375.

**Requests**
- Audio: limit sound starts at the route (per event type, per 100 ms); fx is not a source.
- ui: show a chain's payoff number larger and in the state's colour (`chainState` in `fx/chain.ts` gives the state for a chain).
- Shell: a two- or three-frame hitstop on a first-in-night chain.
- ui: merge damage numbers per target and limit their rate; small for chip damage, large for crits and chain payoffs; keep them off the boss bar and the bottom HUD. Give the chain name tag a short hold. Consider a line on the boss bar for the hide (`bossHide01`).
- Shell: a short shake or hitstop on the boss slam and on a chain's first link, behind the existing settings.
- Crowd art: body-level state tint, since most marks are now small.
- Rules: Vigil Candles place overlapping circles; fewer, or spaced, would read better than dimming.

## Wave 3, round 2 (2026-12-14): weight, the Warden kept clear, chains (branch ws/w3-fx2)

**What the player sees**
- **Weight** (`fx/weight.ts`, pure). Each event is sized in one table (`WEIGHT`): a hit-stop (the night is not stepped for a few frames) and a one-way camera kick along the blow that is back in a third of a second. Chip damage and routine chains: nothing. A burst of seven kills: a small kick. A chain's first firing: 0.06 s; the first chain of the night: 0.1 s; a lunge or cleave on the Warden: 0.1 s; the Bell-Eater's blow on him: 0.13 s and the full kick (0.5 m of camera focus); its blow landing on empty ground: a kick only. Small holds fire at most every 0.6 s, so a crowd chewing on the Warden does not stutter. The shake setting scales kick and hold (0 = neither); "reduced flashes" halves both, and halves fx's lights.
- **Nothing hides the Warden** (`fx/hero.ts`). Every glow quad placed over a box round him (drawn on top, or standing nearer the camera) is dimmed by how much of the box it would fill; fx's point lights are capped where they would bleach him, and together may throw at most 1.3 on his chest. The causes found in play were fixed at the source: the hearse wheel was a glowing white hoop (now dark iron lit by its own fire, which burns low near him); the passing bell was a pale glowing ball on his head (now pewter, hung higher, a thin halo); shards flying home piled into a white blob (they shrink and cool as they arrive); the pallbearers' slam star and ring are smaller; the chain's landing star, light and burst no longer sit on him.
- **Chains.** The comet is gone. The link is whole from its first frame, in the spent state's colour, with a bright pulse that runs to the target in 0.12 s; then the line lets go of the source and thins. At the target the mark that paid for the blow breaks: the state's own glyph (wisp, nail through its hoop, flame, epitaph) lifts off the body, large for the first chain of the night and small for routine ones. Everything stays inside the state's hue (the earlier ones bleached to white).
- **Hurt.** The arc at the Warden's feet stays; the attacker now gets a tight ring closing on it at any distance past 0.4 m (it was 1.2 m, so a crush had no owner) and, from close by, a short streak to the Warden's edge, with soot thrown from the attacker.
- **Pinned crowds.** Fx no longer plants a post on every body. A pinned body carries a short blue staple across its feet; about one in fourteen in a crowd (and the Bell-Eater) also carries the tall nail and an arc. Plot rims are fainter.
- **Kills.** A white crack, a grey cloud of matter (alpha, not glow), bone thrown away from the Warden, and a pale smear of ash left on the ground for a second and a half, so a mown crowd leaves a texture behind it.

**Tests added**
- `fx/hero.test.ts`: real bot nights (seeds 1 and 4, 545 to 570 s and through the Bell-Eater's rise), a 5 x 9 grid of rays through the box round the Warden, the glow shader's shapes evaluated on the CPU. Fails if more than a quarter of the box is washed out or blacked out on any frame, more than 3% on average, or fx's lights sum past 1.4 on his chest. Plus unit tests of the guard and the probe.
- `fx/weight.test.ts`: the ordering of the table, hold lengths, the kick's size and return, no stutter under constant bites, the settings.
- `fx/cost.test.ts`: a new case at the density cap (480 dead in the gallery crowd).

**Measured**

Fx cost, fake GPU, ten-second means (`FX_LOG=1`); budget 0.8 screens mean, 1,800 instances:

| | dead | instances mean (peak), before | after | cover mean (peak), before | after |
|---|---|---|---|---|---|
| seed 1, 300 s | 129 | 668 (878) | 702 (919) | 0.32 (0.50) | 0.38 (0.62) |
| seed 1, 560 s | 295 | 958 (1128) | 993 (1171) | 0.55 (0.80) | 0.65 (0.89) |
| seed 4, 300 s | 121 | 339 (516) | 377 (547) | 0.29 (0.55) | 0.35 (0.63) |
| seed 4, 560 s | 296 | 876 (1068) | 907 (1113) | 0.45 (0.72) | 0.53 (0.81) |
| gallery, 480 dead | 480 | not taken | 547 (617) | not taken | 0.42 (0.74) |

Cost rose by about a fifth (ash smears, the staple under each pinned body, the glyphs). Bot nights reach about 300 dead, so the 480 row is the gallery crowd, not a real night.

The Warden on screen, real browser, 80 frames 100 ms apart, pixels in a box round him (violet = his cape and plume; white = near-white pixels):

| | frames where his violet fell below 40% of its median, before | after | most of the box white, before | after | frames over 12% white, before | after |
|---|---|---|---|---|---|---|
| seed 4, from 540 s | 6 | 0 | 34.6% | 16.7% | 21 | 3 |
| seed 4, Bell-Eater rises | 15 | 4 (0 on a second run) | 60.2% | 26.4% (15.1%) | 30 | 12 (10) |
| seed 1, from 290 s | 2 | 3 | 38.1% | 21.0% | 20 | 19 |

The browser runs are not frame-exact between captures (the windows start a few tenths of a second apart), which is why two boss runs differ. Seed 1 at 290 s did not improve in frame count, only in the peak.

Probe (the new test), after: worst frame 18% of the box (seed 1), mean 1.2 to 2.3%. With the guard off the same night gives the same worst frame and light 6.28 against 1.30: the effects themselves no longer cover him, and the guard's remaining work is the lights and whatever is added later.

**Seen** (`docs/design/screens/local/w3-fx2/`, `before-*` against `final-*`): seed 4 at 60, 300, 560 s and the boss at 1280x720; frozen 100 ms sequences of a first chain (41 s), a routine chain (560 s), a contact hurt (527 s) and the Bell-Eater's rise.

**Not verified**
- Hit-stop and kick at real speed. They are unit-tested and the scene runs with them, but stills cannot show how they feel, and nobody has played it by hand.
- Frame rate on a real GPU; cover is an estimate.
- The Bell-Eater's blow on the Warden: the bot was never struck in the captures, so that hold, kick and mark were not seen on a real night.
- The reduced-motion path in a browser (unit-tested only).
- The probe sees glow quads only. Solid meshes (wheel, bell, coffins, shards) and particles are not in it; the pixel measure above covers those, on three windows.
- Whether a first-timer reads the link and the glyph in under half a second: no person and no video. Most links are short (the blow lands on the marked body), so the glyph carries it.
- The first chain of the night on seed 4 fires at 18 s under the "Move" hint panel and the skill bar.

**Still wrong, worst first**
1. Hurt marks are the same white as warnings. Late at night, among lunge lanes and bell rings, the arc and the attacker's ring do not stand out as "you were hit".
2. During the Bell-Eater's rise the camera frames the boss and the Warden sits at the bottom edge behind the skill bar (scene camera, not fx).
3. A crowd pinned at the boss still shows a blue nail head on every body: that nail is the crowd art's (`art/dead-bodies.ts`), not fx's.
4. Several chains landing in one frame (the wheel through a pinned crowd) still stack toward white for two or three frames.
5. The Warden's own dark wheel passes over him as it launches.
6. Seed 1 at 290 s: as many frames over 12% white as before (candles and warnings near him, mostly not fx flashes).

**Out-of-lane edits** (`scenes/night.ts`, for the perf lane's merge)
- Removed the scene's own shake: the `SHAKE_M` / `SHAKE_DECAY` constants, `trauma`, `shakeScale()`, the trauma lines in `onEvents` (the `probe.elites++` line stays) and the decay in `followCamera`.
- `update`: one line after `if (ended) return;`: `if (speed === 1 && !choosing && fx.feel.hold(dt)) return;`. The tick is skipped whole; nothing is rescaled. With one sim step per frame this line stays as it is, before the step.
- `render`: the parameter is renamed `loopAlpha`; `alpha` is 1 while `fx.feel.holding`; the camera offset is `fx.feel.x` / `fx.feel.z`.
- `Fx` (C10) gained `readonly feel: Feel`; nothing else in the contract changed.

**Requests**
- Scene: keep the Warden clear of the bottom HUD while the camera frames the Bell-Eater.
- Crowd art: show the nail on a pinned body only when few are pinned, or shorten it; the body tint already says "held".
- Palette (PM): a hue for "you were hit" that is not a state hue and not the warnings' white, if one can be spared.
- ui: the "Move" hint should not sit where the first chain lands.
- Settings: there is no separate reduced-motion switch; fx reads `shake` and `reducedFlashes`.

## Wave 6 (2026-12-14): find the hero in the late crowd (branch ws/w6-read)

**Problem.** From 8:00 on (seed 13, seed 7's Funeral March, seed 9's candles) the hero was lost among pale struck Brutes, our own white toll and slam rings, and candle rims.

**Changed**
- `fx/index.ts`: a soot pool (2.6 m disc, alpha 0.72, alpha-blended) under the hero, drawn after the glow and before trails and particles, so it darkens our own light round his feet. It is thinned (x0.4) whenever he stands in an enemy warning, so a warning is never dimmed. Our own toll and slam rings, ring flashes and candle rims are hushed (to 0.3 to 0.5) where they pass within about 3 m of him; far away they are unchanged.
- `art/dead.ts`: hit flash softer past 120 dead on screen (down to 0.35) and softer still within 4 m of the hero (to 0.4). The flash still shows on every struck body.
- `art/warden.ts`, `art/lamplighter.ts`: the outline of the hidden hero 0.42 to 0.6 (reads through a mausoleum roof).
- `fx/hero.ts`: `HeroProbe.around()`: mean light our fx leave on the ground 0.9 to 2.1 m round his feet, after the pool, warnings left out; `aroundBy` splits it by glow shape.
- Test: `AROUND_MEAN = 0.12` in `heroNights` (seeds 1 to 8, both windows); the rule-off run of seed 3 must exceed it. Late-night means were 0.09 to 0.22 before; now 0.04 to 0.10 (rule off: 0.145 / 0.133). Cover bounds unchanged; share max 0.07 to 0.24.

**Perf** (1366x768, dpr 1, x1; the machine was shared with other lanes' e2e, so later rows are noisy): seed 13 at 480 s 59.8 fps, work 1.4/2.2 ms, gpu 4.3/5.1 (before 55.7, 1.3/4.6, 4.0/4.9); at 540 s 58.7 fps, work 1.6/3.1, gpu 4.9/5.8 (before 55.8, 1.5/3.2, 4.8/5.9). Heap 0 kB/s. One extra instanced quad.

**Shots** `docs/design/screens/local/w6-read/{before,final}/` (s7-warden-t540, s13-lamplighter-t510, s9-lamplighter-t540).

**Still wrong, worst first**
1. At 390x844 the night is letterboxed into a strip and the hero is tiny (scene camera/layout, not fx).
2. The Lamplighter's olive coat is low contrast among candles; the pool helps, her own colour does not.
3. Behind a roof the hero is still only an outline.
4. Damage numbers in state hues (a pink Named hit) can sit on him.

**Requests**
- Scene: a portrait camera that fills the screen.
- Art (Lamplighter): a lighter or warmer coat edge, if the palette allows.

## Wave 12 (2026-12-15): one warning colour, quiet numbers (branch ws/w12-warn)

**Problem.** The w11 critic found enemy warnings in bone-white with a white-hot core and a sparkle, reading like our own rings and pickups. Payoff numbers popped as crits at up to about 1.6x and sat over the life orb and the hero.

**Changed**
- `fx/palette.ts`: `WARN = #d066f5` (OK hue about 316). It is the only colour of enemy warnings. `NEUTRAL.danger` now marks landed blows only (the hurt flash).
- `fx/glow.ts` and the `fx/hero.ts` mirror: sector and lane warnings fill from the rim to the centre (or from both long edges to the centre line) as `k` runs to 1 (`WARN_FILL = 0.16`). The moving front fades out over the last 15%, so the fill finishes as a whole patch.
- `fx/index.ts`: every telegraph, rise ring, the boss beat and rage rings, the rage flashes and the column and its light use `WARN`, with the core at 0.12, so nothing is white-hot. The hero's own rings are unchanged: pale, dashed, faint (D-019).
- `fx/hazards.ts`: falling stones and earth hands draw a soot underlay, a `WARN` sector fill and a solid `WARN` rim. There is no star and no sparkle.
- `ui/hud.ts` (hud lane): numbers sit in their own layer, clipped with an even-odd `clip-path` from the HUD pieces (padded 8 px, measured every 0.2 s) and from the hero's pocket (projected box of ±1 m, 0 to 2.3 m high). Payoffs keep their state colour at 1.12 to 1.3x and never pop as crits. A payoff that would land in the pocket moves out to 2.4 m. Normal hits stay small and ash.
- Tests: `fx/warn-hue.test.ts` (OKLab hue gap ≥45° to the four states, `UI_GOLD`, the three class colours and brass, chroma >0.15, far from white and bone). `fx/shape-language.test.ts`: the fill closes in from the rim, hazards are a filled sector, there is no star, every lit warning is `WARN`. `ui/hud.test.ts`: payoff ≤ `PAY_SIZE_MAX`, no crit, and the pocket is kept clear.

**Shots** `docs/design/screens/local/w12-warn/` (before-*, after-lamp0m40-*, after-lamp6m40-1366-*, after-7m-390-*, after-hands-close-1366, after-boss-rage-{1366,390}).

**Proposed DECISIONS text (for the PM)**
> D-0xx (amends D-010, D-019, D-020). Enemy warnings have one colour, `WARN` #d066f5 (violet, OK hue about 316), at least 45° from every state hue, `UI_GOLD`, the class colours and brass, and never white-hot. A warning has a solid rim and fills from the rim to the centre as impact nears. The hero's own rings stay pale white, dashed and faint. Boss beats, rage rings and the rage column use `WARN` too. `NEUTRAL.danger` red marks a blow that landed, never one that is coming. D-010's bone-white telegraph is withdrawn.
>
> Damage numbers: normal hits are small and ash. A chain payoff keeps its state colour at no more than 1.3x a normal number and never pops. No number is drawn over the HUD (life, guard, skill bar, top bars, toasts) or within about 1 m of the hero.

**Still wrong, worst first**
1. Violet is close to what the owner disliked on the Warden. It is now the threat colour, not a class colour, but the owner should see it. Fallback: a cyan near OK hue 215; `warn-hue.test.ts` would show whether it clears Pinned blue.
2. The storm shrine's dashed ring and sparkle (a pickup, not a warning) still reads like a threat to a new player. A first-sighting label would help.
3. The bot dies before the boss on most seeds, so boss shots come from the fx scene.

**Requests**
- PM: write the decision above into `docs/DECISIONS.md`.

## Wave 12 integration (2026-12-15): the rule-off self-test on the combined night (branch ws/w12-int)

**Failure.** On main + w12-threat (burst cap, damage ramp, level-up hold from w12-ui), `fx/hero.test.ts` "the test would catch it" failed: with the rule off, seed 3's Bell-Eater window covered a tenth of the Warden on only 7 frames, against a bound of `4 x on + 10` = 10. The combined night gives him a different build there. Rule off, that window's worst frame is the boss's charge lane drawn on top (probe slot 25, lane on top), plus a few chain links (slot 18, beam on top). His chest light is still 5.95 against a bound of 1.4, so the guard's work there is the light and not cover.

**Measured** (rule off / rule on, w12-int, `night(seed, WINDOWS, guard)`):

| seed, window | over a tenth | light | mean share | worst frame | ground mean |
|---|---|---|---|---|---|
| 1 late | 174 / 4 | 3.89 / 1.21 | 0.0423 / 0.0084 | 0.31 / 0.11 | 0.100 / 0.066 |
| 1 Bell-Eater | 105 / 0 | 2.26 / 0.96 | 0.0274 / 0.0018 | 0.38 / 0.09 | 0.068 / 0.047 |
| 2 late | 32 / 1 | 2.41 / 0.89 | 0.0172 / 0.0043 | 0.20 / 0.11 | 0.061 / 0.035 |
| 2 Bell-Eater | 57 / 0 | 2.36 / 0.78 | 0.0164 / 0.0011 | 0.27 / 0.07 | 0.057 / 0.039 |
| 3 late | 25 / 1 | 5.79 / 1.30 | 0.0243 / 0.0095 | 0.16 / 0.11 | 0.122 / 0.067 |
| 3 Bell-Eater | 7 / 0 | 5.95 / 1.30 | 0.0093 / 0.0012 | 0.13 / 0.07 | 0.069 / 0.044 |
| 4 late | 75 / 9 | 4.22 / 1.27 | 0.0233 / 0.0061 | 0.31 / 0.18 | 0.063 / 0.038 |
| 4 Bell-Eater | 18 / 0 | 0.96 / 0.40 | 0.0099 / 0.0005 | 0.16 / 0.04 | 0.046 / 0.034 |
| 5 late | 113 / 7 | 2.23 / 0.92 | 0.0361 / 0.0074 | 0.44 / 0.11 | 0.085 / 0.058 |
| 5 Bell-Eater | 16 / 0 | 0.90 / 0.50 | 0.0141 / 0.0006 | 0.16 / 0.04 | 0.066 / 0.046 |
| 6 late | 22 / 0 | 3.97 / 0.80 | 0.0188 / 0.0056 | 0.20 / 0.09 | 0.068 / 0.045 |
| 6 Bell-Eater | 49 / 0 | 1.26 / 0.39 | 0.0161 / 0.0006 | 0.24 / 0.07 | 0.068 / 0.047 |

No seed is the busiest on every axis. Seed 3 has the most light and the only ground mean near `AROUND_MEAN` (0.122 against 0.12). Seed 1 has by far the most covered frames.

**Fix** (`fx/hero.test.ts`). The self-test is now two cases, and every catch is still asserted per window:
- Seed 3 checks light > 2 x `LIGHT_MAX` (5.79 / 5.95 against 2.8), mean > 2 x rule-on, worst frame > rule-on, ground > 1.3 x rule-on (0.122 / 0.069 against 0.087 / 0.057), and its busiest ground mean > 0.95 x `AROUND_MEAN`.
- Seed 1, the busiest of 1-6 by count, checks covered frames > 4 x rule-on + 10 (174 / 105 against 26 / 10, margins 6.7x and 10x), plus the mean and worst-frame catches.

The count catch has the same form and factor as before. No rule-on bound moved (`SHARE_MAX`, `SHARE_MEAN`, `LIGHT_MAX`, `AROUND_MEAN`), and the heroNights tests are unchanged.

## Wave 13 (2026-12-15): our own fx step back from the hero in a press (branch ws/w13-fx)

**Problem.** At 8:30 and later, the art lane's pocket kept the dead off the hero, but our own effects then hid him: candle-pool rims (orange dashes), coffin-nail beams (white streaks), hit sparks, crit stars, kill cracks and chain stars around his body.

**Changed**
- `fx/hero.ts`: the press. `press` runs 0..1 and counts the risen dead within `PRESS_R` 3.6 m of him. It is 0 below 8 and full at 20, the same count as the art lane's deep pocket. With the press up, our own fx within `NEAR_R0` 2.5 m of him step back, fading out to normal by `NEAR_R1` 3.5 m. Constants: `PRESS_LOUD`/`PRESS_GLOW` 0.4 (the boss ceiling), `PRESS_PART_CUT` 0.75, `PRESS_PART_DIM` 0.55, `PRESS_PARTS` 90.
- `fx/batch.ts`: a near-hero ceiling (`nearH`, `nearX/Z`, `nearR0/R1`, `nearLoud/Glow`). Each additive quad near him is held under `nearLoud / (press × nearness)` for loudness (alpha × brightest channel, a hot core counting as white) and under `nearGlow / (press × nearness)` for bloom. This stacks with the boss ceiling.
- `fx/index.ts`:
  - The press is measured each frame with no allocation. It rises at once and falls at 1.2 per second.
  - The ceiling is on only while our own fx draw (chains and flashes, shrines, ground, actors, shards). It is off for the dead's warnings, enemy marks and the boss, and for the hurt flash: what bit him keeps its voice.
  - Our own particles (sparks, silver, storm, shards, embers, state bursts, motes and bone) near him come in up to 75% fewer and 55% dimmer. A fractional carry keeps this deterministic. Over the whole frame they are budgeted at `90 / press`. A chain's payoff burst is held near him but never dropped by that budget.
  - A routine chain's flash is up to 40% briefer under a press. A first chain and the night's chain keep their full beat.
  - `stats.press`, `ownParts`, `nearParts`, and `setPress(on, force)` for tests. A DEV-only `window.__gwFx.press(on)` gives paired shots.
- `fx/hero-night.ts`: `night(..., press, still)`. `still` holds him still inside the windows so that the crowd closes on him. The bot kites, so it rarely meets a press.
- Tests in `fx/hero-press.test.ts`:
  - The press count.
  - With no press the ceiling is off.
  - At full press nothing of ours within 2.5 m is louder than `PRESS_LOUD`. Without the press our quads there reach about 2.2.
  - Particles near him are cut to under 40%.
  - Warnings beside him stay above 1.5 × `PRESS_LOUD`, and so does the hurt flash.
  - The late-night regression: the Lamplighter on seed 4242 standing still from 9:05 to 9:30, with the press hush on against off.

**Measured**

Headless, the Lamplighter on seed 4242, late window (545-570 s), standing still, mean press 0.65:

| hush | share of him covered (mean) | ground light round his feet (mean) | our particles within 3.5 m |
|---|---|---|---|
| off | 0.008 | 0.103 | 9730 |
| on | 0.004 | 0.087 | 5316 |

Worst frame 0.11 both ways. That frame is a warning drawn on top, which is meant.

In the browser, Lamplighter on seed 4242, t ≈ 550-600, steered into the press (mean press about 0.77). Each row is 16 samples, and the hush was toggled off and on per sample, in alternating order, 0.7 s apart.

| size | hot pixels (luma > 200) over his body box | mean luma | mark seen |
|---|---|---|---|
| 1366x768 | mean 6% → 4%, worst 28% → 10% | 0.47 → 0.41 | 105% → 96% |
| 390x844 (DPR 3, touch; press about 0.41) | mean 8% → 6%, worst 34% → 17% | 0.53 → 0.50 | 68% → 58% (minimum 30% → 37%) |

"Mark seen" is the share of the magenta-keyed mark visible against an early-night reference. It moves with the crowd from sample to sample: in a run, the minimum is 30-46% both ways. The art lane draws the mark (`art/hero-mark.ts`), so fx can only wash it, and the hush can only reduce that. The lower means "on" are sampling noise; the two halves of a pair are about 1.4 s apart in a moving crowd. What is left over his mark is the dead's bodies, which is the art lane's pocket work.

**Shots** are in `docs/design/screens/local/w13-fx/`: `lamplighter-4242-{1366x768,390x844}-{before,after}.png`.
- Before: a white spray of sparks and stars round his body, and orange dashes crossing him.
- After: his lantern and silhouette sit inside his ring, and the violet lanes beside him read clearly.

**Kept.** No existing bound moved (`SHARE_MAX`, `SHARE_MEAN`, `LIGHT_MAX`, `AROUND_MEAN`, `WHITE_SPOT_MAX`, the boss ceiling). In the bot nights (seeds 1-8) the press stays low (mean about 0.2), so their numbers barely move and there is no headroom to tighten honestly. The new test is the tight one.

**Proposed DECISIONS text (for the PM)**
> D-0xx (amends D-019, D-020). In a press (8 or more risen dead within 3.6 m of the hero, full at 20), our own effects within 2.5 m of him step back in proportion. Each glow quad is held under 0.4 loudness and 0.4 bloom at full press, the same ceiling as at the Bell-Eater. Our particles there come up to 75% fewer and 55% dimmer, and the frame's own particles are budgeted at 90 / press. A routine chain flash is up to 40% briefer. Enemy warnings, the hurt flash and the shards that mend him are never held, so in a press a warning near him is always at least half again as loud as anything of ours.

**Still wrong, worst first**
1. Chain banners ("Carried by candlelight", "Toll for the flame") and pointer labels sit right over the hero in a press. That is ui's lane.
2. Payoff and hit numbers still cluster round him at high density. That is ui's lane.
3. Orange candle-pool rims further than 3.5 m away are unchanged. They are the skill's area, and they are not over him.

**Gate**
- `NODE_ENV=development pnpm check`: typecheck, lint, boundaries and public all pass. In the full run, 5 long sim tests timed out under the machine's load: fx.test, hero-press, wave4, payload and sim. Each passes when run alone.
- `pnpm build` passes and prints "Stormwatch is ON". `__gwFx` is not in `dist`.
- `pnpm test:e2e`: 61 of 61 pass.

**Requests**
- ui: at high density (`fx.stats.press` > 0.5, or the same count), cut hit numbers within about 2.5 m of the hero further, and keep chain banners and pointer labels off his body box.
- PM: write the decision above into `docs/DECISIONS.md`.

## Wave 14 (2026-12-15): each skill its own look, shrines their own family (branch ws/w14-skillfx)

**Problem.** Many skills drew the same thing, a near-white beam or ring with a white-hot core. The map's shrines did too: the storm's white bolts and stars, the font's silver column (the same as the level pillar and the pallbearers) and the pyre's pale ember (the same as the hearse fire). So a skill and a buff from the yard looked alike.

**Changed**
- `fx/signature.ts` (new): one row per skill, giving its shape, motion and tint. `SHRINE_SIGNATURE` is the yard sigil column (pulse, yard cyan). `skillTint(skill)` is the one place a skill's colour comes from.
- `fx/palette.ts`:
  - `YARD_HEX` `#7fd3e6` (`NEUTRAL.yard`), used for shrines only. Its OKLCh hue is 214, more than 40° from every state, and far from gold and warn.
  - `TINT`: the skills' own materials (bone, rust, bronze, tallow, corpse, ash, iron, smoke, soot, earth). They are muted and low chroma, and none is white.
- `fx/glow.ts` and `fx/hero.ts`: `SHAPE_RUNE` (11), the yard sigil. It has two rings and spokes, and its CPU mirror is in `shapeAlpha`.
- `fx/index.ts`, by skill:
  - Nails: rust spikes with a short soot streak and a rust glint. The silver beam trail is gone.
  - Pallbearers and choristers: dark hooded shades. The choir sings through a tallow "O" with a wisp. The pale upright beams are gone.
  - Bell and toll: a bronze dashed double ripple. The choir's verse is a ring of tallow notes with no line.
  - Hearse: corpse-tint fire. Spade: a bone arc. Slam: an ash ring with no white core. The default actor is bone, not silver.
  - Homing shard tail: 0.6 m with no hot core, down from 1.4 m white-hot. This was most of the late night's short white bars.
- `fx/index.ts`, shrines:
  - Ready: a slowly turning yard sigil on the ground, a thin yard column and the shrine's sign (flame, star or bead).
  - Spent: a faint sigil and a refill arc.
  - Effects: the pyre beam, the storm bolt and the font pillar are all yard cyan.
  - Carried gift: a small sigil at his feet, one arc per gift and an orbiting sign. All of it is cut by up to half in a press.
- `fx/wave4.ts`:
  - Fence: an earth furrow under a rust strip.
  - Censer: dark chain, corpse coals, smoke wisp, and a smoked-pewter thurible (it was white silver).
  - Hound: bone skull.
- `fx/vows.ts`: the pit's rings are earth and dashed. The swarm's glints and tick ring are bone.
- `fx/fake-view.ts` and `scenes/dev/fx.ts`: a dev mode per skill, plus a `shrines` mode, for the contact sheet.
- `fx/signature.test.ts` (new) checks that:
  - every skill has a row;
  - no two skills share shape, motion and tint, and no two share shape and motion;
  - no skill uses the shrine shape or tint;
  - a state tint is used only by a skill that applies that state;
  - no tint is white, and none sits near a state, gold, warn or yard hue;
  - by source scan, skill actors draw no silver, storm or white bar and no yard, and the shrines use the sigil and yard.

**Shots** are in `docs/design/screens/local/w14-skillfx/{before,after}/`:
- `contact-sheet.png`, plus one png per mode;
- `lamplighter-4242-{1366x768,390x844}-{before,after}.png`, the late frames on seed 4242.

**Still wrong, worst first**
1. The grey crosses carried by Brutes read as the biggest white bars in the late night. They are art props (art lane).
2. Some skills are quiet now: deathwatch's tick and the bell's toll are faint in a busy frame. Shape carries them, not brightness.
3. Level-up, union and vow still use the silver pillar. It is not a skill and not a shrine, but it is still a white column.
4. The rule-off self-test in `hero.test.ts` (seed 3 ground, 0.116 against the 0.114 trip line) has only about 2% headroom, because our own fx are quieter.

**Requests**
- art: the Brutes' crosses could take a darker weathered wood or stone, not a pale grey. The shrine models in `art/yard.ts` could take the yard cyan in their trim, so that the model and the fx agree.
- PM: the DECISIONS entry below.

**Proposed DECISIONS text (for the PM)**
> D-0xx Skill signatures and the yard family. Each skill owns a shape, a motion and a material, listed in `fx/signature.ts`. No two skills share all three. Skills never draw near-white silver or storm bars or white-hot cores, and a state colour appears only where the skill applies that state. Shrines, their effects and the gifts carried from them use the yard sigil (`SHAPE_RUNE`) and column in yard cyan `#7fd3e6`, which no skill uses.

## Wave 14b (2026-12-15): faint is not distinct; the last white bars go (branch ws/w14-skillfx)

**Problem.** The PM's review of the w14 sheet: Deathwatch, Pallbearers, Funeral March, Fence Line, Restless Hound and the Passing Bell were hard to find at contact-sheet scale. Dimming a skill is not giving it identity. The Brutes' crosses and the level, union and vow pillar were still white bars.

**Changed** (identity comes from size, silhouette, a dark underlay and motion, not brightness)
- Passing Bell: 1.4× bigger, with a dark disc behind it, a stronger bronze halo, and two bronze sound-arcs that beat out from its sides.
- Pallbearers: full-height hooded shades (0.86 × 2.05) with a lit ash rim, two points in the hood and a shadow pool under each.
- Funeral March: the coffin goes under a black pall with a bronze hem. Bronze footfalls trail behind it. Its bearers are bronze, against Pallbearers' ash.
- Deathwatch: bigger beetles on a dark dial, 12 bone hour marks, and one hand sweeping a full turn between bites (a clock).
- Fence Line: black wrought-iron pickets, each tipped with a rust spearhead glow. The baseline furrow and rust strip are stronger.
- Restless Hound: 1.2× bigger (HOUND_SIZE 1.75), with a larger shadow, an ash rim round its body, two bone eyes and a dark wake on the chase.
- Level, union and vow: a new `F_CROWN` flash, a ring of six turning tallow flame-tongues with rising motes, and a tallow ring. Boss death uses it too. The silver pillar and the white `pSilver` burst are gone. The burst is now `pTallow`. F_PILLAR stays for the Named state only.
- art (`art/dead-bodies.ts`): the Brute's grave cross is dark weathered wood (`SURFACE.barkDark`), not pale stone.
- Shrine models: none exist. `art/yard.ts` only clears clutter round the shrine spots, and fx draws the whole shrine. So there was no model trim to recolour, and the fx shrine is already yard cyan.

**Budgets**, re-measured:
- `hero.test.ts`: 15 of 15 pass.
- Rule-off self-test, seed 3 late night "around mean": 0.117 against the 0.114 trip line (0.116 on 7f58f3a). No bound was changed.
- Busiest-light rows: seed 3 light 1.30, feet 2.44, press 0.01.

**Shots** are in `docs/design/screens/local/w14b-skillfx/{before,after}/`:
- `contact-sheet.png` and one png per mode.
- The late pair `lamplighter-4242-{1366x768,390x844}-after(-b).png`, on seed 4242 at t 515.
- `before/` is the w14 "after" set, so its files keep the `-after` suffix.

**Still wrong, worst first**
1. Restless Hound is still the hardest skill to find at a glance. It is a bone skeleton dog among bone skeletons; the eyes and rim help, but up close it is told apart by shape only.
2. The Funeral March footfalls scatter in the dev frame rather than reading as a path, because the fake coffin turns.
3. Pallbearers' shades read pale bone-ash at 1366. They are figures, not bars, but they are the palest skill left.
4. The rule-off self-test headroom is still about 3%.

**Proposed DECISIONS text (for the PM)**
> D-0xx amends D-028. A skill carries its identity by silhouette size, shape, a dark underlay and motion, never by brightness or white. Every skill must be findable and nameable in a quiet frame at 1366x768 and at 390x844. The Brutes' grave crosses are dark weathered wood. Level-up, union, vow and boss death use a tallow crown (`F_CROWN`, tallow particles), not a white pillar; the pillar is kept for the Named state.
## Wave 14 integration (2026-12-15): fx tests on spawn fronts (branch ws/w14-int)

**State.** ws/w14-int is main f786778 (with w14-skillfx) plus ws/w13-skills (spawn fronts, skill balance). Fronts put fewer of the dead round a kiting bot. That broke three fx tests, each of which needs a crowd or a particular boss night. One of them, `hero-press`, was not on the rules lane's list. No rule-on bound moved (`SHARE_MAX`, `SHARE_MEAN`, `LIGHT_MAX`, `AROUND_MEAN`, `PRESS_LOUD`, the press > 0.4 floor, and the hush ratios 0.75 / 0.95 / 0.7).

**Changed, and why each change is honest**
- `fx/hero.test.ts`, the rule-off light and ground self-test. Seed 3 on the bot driver no longer has the crowd this test needs: light came to 2.73 against 2.8, and no bot seed reached 0.95 × `AROUND_MEAN`. The test now builds the crowd itself. On seed 1, the Warden stands still inside both windows (the `still` driver in `hero-night.ts`), and the rule-on and rule-off nights both play that same standing night, so every comparison is like for like. Rule off / rule on, w14-int, late / Bell-Eater:
  - light 4.63 / 4.86 against 2.8;
  - mean 0.110 / 0.068 against 2 × 0.002 / 0.001;
  - worst frame 0.58 / 0.53 against 0.09 / 0.07;
  - ground 0.137 / 0.132 against 1.3 × 0.085 / 0.096 = 0.110 / 0.125. The Bell-Eater margin is thin (6%).

  The busiest-window check is now tighter. It needs the ground past `AROUND_MEAN` itself (0.137 against 0.12), where it used to need only 0.95 × `AROUND_MEAN`. Standing still, seeds 1–6 were probed. Seed 1 is the only seed that clears every catch in both windows. Seed 3 fails its Bell-Eater ground: 0.139 against 1.3 × 0.109. The rule-on standing night is itself inside every bound: max 0.09, mean 0.002, light 1.30, ground 0.085 / 0.096. The seed-1 count self-test did not change. It still passes: 150 / 63 covered frames against 14 / 10.
- `fx/fx.test.ts` "draws a real night to the boss". With fronts, seed 1's Bell-Eater shows a slam and never a toll. The test now plays seeds 1 and 3 into one set of seen kinds and still asserts that charge, cleave, slam and toll all draw. It also asserts `rise` now, because the 5:45 surround marks the ground on every bot night. Probe of first sightings: seed 1 has no toll; seed 2 has no slam; seeds 3 and 4 have all four. Seed 3 also adds censer and deathwatch parts to the renderer check. Timeout 120 → 240 s, because it plays two nights.
- `fx/hero-press.test.ts`, the Lamplighter late-night press. With fronts, seed 4242 standing late only reaches press 0.39, against the test's 0.4 floor, and the hush cut his cover only to 0.86 of the unhushed night (the bound is 0.75). Standing late, seeds 1–8 and 4242 were probed:
  - Seed 3: press 0.95. With the hush, cover is 0.49 of the unhushed night, the ground 0.79 and near particles 0.54.
  - Seed 5: 0.38. Seed 4242: 0.39.
  - Every other seed: 0.04 or less.

  The test now plays seed 3, and every bound stays as it was.
- `fx/index.ts`: the `rise` mark's comment says it also marks a surround's 2 s warning (12 marks at 5:45 and 9:00).
- `stormwatch/payload.test.ts`: no change. It passed in both full runs this wave.

**Margins after w14-skillfx colours** (rule on, bot nights seeds 1–8, worst of either window against the bound): worst frame 0.13 against `SHARE_MAX` 0.25 (seed 6); mean 0.010 against 0.03 (seed 3, late); light 1.30 against 1.4 (seeds 3 and 7); ground 0.059 against 0.12 (seed 3, late).

**Hand check** (dev server, 1366x768, the bot walking, seed 2 Warden and seed 5 Lamplighter). Shots are in `docs/design/screens/local/w14-int/`.
- 2:00: the threat has a direction. For the Warden the dead are west and north-west and the east is empty graves. For the Lamplighter a thinner crowd comes from the north-east and the west and south are open.
- 5:43: nothing marks the ground yet; the warning starts at 5:45.
- 5:45: the surround warning reads at once. Twelve big warn-coloured rings with dark centres stand all round the hero, about 5–6 m out. Their outer rings overlap at the bottom of the screen, so no gap reads as a way out. That fits a scripted surround, but a first-time player cannot see where it will be thinnest.
- 5:47: the Lamplighter is closed in on all sides at 69 of 104 life, with the thinnest side to the south-east. The Warden's ring is heaviest to the east, and the chapel side is open.
- 7:00: less clear. Both classes have dead on two sides (a pincer front), with the open side across the screen. For the Lamplighter a crypt blocks one way out.

**Requests**
- PM, `rules/types.ts`: the `Telegraph` `'rise'` comment ("the Veiled Helm's warning") should also say that it marks a surround's 2 s warning. There is no type change.

## Wave 14 overdraw (2026-12-15): fx cover back under budget on spawn fronts (branch ws/w14-int2)

**What failed.** `fx/cost.test.ts` seed 4 at 560 s: cover 0.802 against `COVER_BUDGET` 0.8. The `by` buckets are per bucket, not cumulative: `draw` takes `coverNow()` after each group and then differences them (`by[i] -= by[i - 1]`), and they sum to the total. The first bucket is the tier marks and the flashes together.

**What grew.** Compared with the commit before the fronts merge (db81aa3), at 560 s:
- Warnings grew most: seed 4 went from 0.17 to 0.30, seed 3 from 0.14 to 0.22 and seed 6 from 0.17 to 0.26.
- Flashes grew too: seed 1 went from 0.11 to 0.16 and seed 3 from 0.12 to 0.18.

I timed the warnings by kind (a probe, not committed). Charges are about 2.3 a frame, each a 9 m lane drawn three times. A cleave (r 3.8, 120°) put three whole 7.6 m squares on screen for a sector that lights 43% of its square. Inside the flashes, nearly all the cover was the kill puff (`F_PUFF`): a front's crowd dies close together, so more puffs are on screen at once.

**What I cut.** No warning is dropped or held, the warning colour is the same, and the four state colours and marks are untouched.
- **Cleave fill and soot.** These now sit on a quad that holds only the sector, through a new shape, `SHAPE_SECTOR_BOX` (glow.ts, mirrored in hero.ts `shapeAlpha`), placed with `GlowBatch.sector`. The shader maps the box back to the whole sector's coordinates, so the rim, hatching and fill look the same. A new test in `shape-language.test.ts` checks every point of the whole square: whatever the sector lights lies in the box and draws the same there. A sector of 90° or more still uses the whole square.
- **Cleave and charge outlines over the crowd.** These are now lines, as the slam's ring already was. A cleave's outline is its rim arc plus two sides (`GlowBatch.sectorLine`, 17 instances). A charge's is its two edges plus two ends, inset where the lane's own rim lies (`laneLine`, 4 instances). Before, the over-the-crowd outline was the whole sector or lane quad with a 0.008 wash inside.
- **`SHAPE_WARN_LINE`.** The lines are drawn with `SHAPE_WARN_LINE`, which draws as `SHAPE_BEAM`. It is ≥ 8, so the hero probe still leaves warnings out of "our clutter round his feet", as it does for every warning shape. Without it, the outlines that `under` moves to the ground at his feet counted as our own light, and the rule-off self-test lost its margin. Rule-on hero numbers are unchanged: seed 1 standing, around mean 0.103 / 0.114, share max 0.09 / 0.07.
- **Kill puff.** The grey cloud now fades out by 65% of its 0.38 s. It was under 6% alpha by then and at its widest, so the last third of its life cost half its fragments. The ash is skipped once its alpha is under 0.03, which is about its last 0.13 s.

**Cover at 560 s, before → after** (300 s also fell or held):

| seed | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| cover | 0.65 → 0.58 | 0.59 → 0.54 | 0.77 → 0.71 | 0.80 → 0.68 | 0.60 → 0.55 | 0.69 → 0.60 |
| warnings | 0.25 → 0.21 | 0.17 → 0.15 | 0.22 → 0.19 | 0.30 → 0.21 | 0.22 → 0.19 | 0.26 → 0.19 |
| flashes | 0.16 → 0.13 | 0.14 → 0.11 | 0.18 → 0.14 | 0.15 → 0.12 | 0.11 → 0.09 | 0.13 → 0.11 |

The gallery at the density cap is unchanged: 0.43, max 0.76. `COVER_BUDGET` and `INST_BUDGET` are unchanged. Instance counts rose by about 10 a frame (max 888 against 1800).

**Tests changed.** In `fx.test.ts`, "a soot back, a filled shape and an outline on top" now pins the new exact instance counts: cleave 17, charge 6, slam 34 (unchanged). In `shape-language.test.ts`, "a filled shape for every area attack" now also accepts `SHAPE_SECTOR_BOX`, the same filled sector.

**Still wrong.** Charges are now the largest single cost, about 0.15 screens at 560 s on seeds 1 and 4. They are the soot lane and the filled lane, and both are needed to read the fill. Merging overlapping parallel lanes from one front is the next cut if cover climbs again.

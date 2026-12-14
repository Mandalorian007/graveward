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

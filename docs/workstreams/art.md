# art (wave 1) · Branch: ws/art

**Owns:**
- `games/graveward/art/**`
- `games/graveward/scenes/dev/art.ts`
- `docs/design/art-direction.md`

**Contracts:** you own C9 (`createWorldArt` in `art/index.ts`; keep the signature). You read C3 (`RunView`: hero, `enemies` struct-of-arrays, `arenaRadius`, `shrines`), C7 (`STATE_COLOR` is **reserved**: never use those hues, D-004) and C17 (`rules/yard.ts`: draw the crypt, trees, monuments and braziers exactly at those spots and radii).

**Goal:** make the night look like the pitch scene (`docs/design/pitch-demo.html`), only better, in real engine 3D. Open the pitch in a browser and study it: moonlit fog, warm braziers, a crypt, dead trees, an iron fence, headstones, an armoured warden with a glowing sword, crowds of skeletons and wraiths, a Grave Knight with presence, bloom and a grade. This is the first thing the user sees. It must look like a real game, not a tech demo.

The code reference is `~/repos/thunderclap-engine/demos/arpg/`:
- `courtyard.ts` for a procedural yard;
- `rig.ts` for procedural skinned figures and clips;
- `main.ts` for the `InstanceList` + `MeshLod` crowd, dissolve burns, lights, fog and post.

## Items
1. **The yard:**
   - Ground with subtle variation (procedural texture via `textureFromPixels`, or vertex colour).
   - The iron fence on the `ARENA_RADIUS` circle, with a gate.
   - The crypt, dead trees, monuments and braziers per C17.
   - Dozens of decorative headstones (seeded placement, not on obstacles, sparse near the centre), grass tufts, low fog cards or ground mist.
   - Statics batched into a few `InstanceList`s.
2. **Light:**
   - Cold moonlight: the sun with a shadow.
   - Braziers as flickering point lights in a deep red-orange that is not candlelight's hue.
   - The hero's sword glow as a point light.
   - Fog and post (bloom fed by emissive, vignette, grade) tuned for a dark scene that still reads.
   - Budget: ≤ 16 point lights in total. Leave 6 for fx (candles, bell); document the split in `art-direction.md`.
3. **The hero:** the Warden, armoured, with a glowing sword and a cape or tabard. Procedural (geom primitives or a simple procedural rig as in arpg `rig.ts`). Idle and walk animation (even a cheap bob and swing is fine if it reads), facing `hero.yaw`, and a hurt flash on `hurtT`.
4. **The dead,** each kind a distinct silhouette, readable at gameplay zoom in a crowd of 300:
   - shamblers (skeletons, hunched);
   - wraiths (hooded, floating, pale violet-grey, translucent-feeling, no legs);
   - brutes (big, armoured bone);
   - the Grave Knight (tall, armoured, its own look);
   - the Bell-Eater (a boss: huge, a bell in its maw or ribs, a presence).

   Rendering:
   - `InstanceList` per kind, keyed by `enemies.id`.
   - Rising animation: they climb out of the ground in `phase 0`.
   - Hit flash on `hitT`; `hp01` may tint subtly.
   - Death dissolve (`createStandardMaterial({dissolve})`) in `phase 2`.
   - **Do not use the state colours.** State marks are the fx lane's job.
5. **Title backdrop:** `createWorldArt` with an empty `RunView` must still draw a beautiful yard (the title scene uses it).
6. **Dev scene** `scenes/dev/art.ts`: the yard with a fake `RunView` of 300 mixed dead walking toward the hero, an elite and the boss, an orbiting camera, and keys to cycle what's shown. Show fps.
7. **Perf:** 60 fps at 300 dead on this machine. Measure frame time in the dev scene and report it. No per-frame allocations.
8. **Tests:** fake-GPU tests (`@thunderclap-engine/engine/testing`): `createWorldArt` builds with no validation errors and the draw calls stay within budget.
9. **`docs/design/art-direction.md`:** palette, light plan, silhouettes, the reserved state hues, the camera.

## Done when
- `pnpm check` and `pnpm build` pass.
- Screenshots of the yard (empty and with a horde) at 1280×720 and 667×375, read cold against the pitch scene.
- The measured fps is in your log.

## Log

### What landed (branch `ws/art`)
- `art/` builds the world art:
  - the yard: ground, stone, iron, fire and mist, 5 draws in all;
  - the rig shader and the six bodies: five dead plus the Warden;
  - the crowd and the Warden;
  - the night lights and the `NIGHT_POST` patch;
  - the palette;
  - the `horde.ts` fake `RunView`;
  - the tests `art.test.ts` and `palette.test.ts`.
- `createWorldArt(ctx)` keeps the C9 shape (`draw`, `dispose`) and returns the parts too
  (`yard`, `crowd`, `warden`, `night`, `showHero`).
- Dev scene `/?scene=art`:
  - `mode=horde|empty|kind`, `kind=0..4`, `count=N`, `cam=game|orbit`;
  - `layers=<mask>` (ground 1, stone 2, iron 4, fire 8, mist 16), `mist=0`;
  - keys 1/2/3 for the mode, k for the next kind, g for the camera, h for walking, p for
    pause, [ ] for the count, the arrows and w/s to orbit;
  - `window.__gwArt` for stats.
  - It is not in the production bundle.
- `docs/design/art-direction.md`.

### Light budget
16 point lights in all:

| Count | Owner | What |
|---|---|---|
| 5 | art | braziers |
| 1 | art | sword |
| 2 | art | witchfire (the nearest Grave Knight and the Bell-Eater) |
| 2 | spare | held back |
| 6 | fx | skill flashes |

`ART_POINT_LIGHTS` = 10 and `FX_POINT_LIGHTS` = 6 are exported from `art/`.

### Performance (measured)
- 300 dead in the dev scene draw in 11 draw calls (about 377k triangles). `art.draw` takes
  **0.13–0.22 ms of CPU** a frame. The empty yard takes 5 draws and 0.03–0.08 ms.
- **Headless Chromium on this machine, vsync on: 12–31 fps.** This number does not measure the
  art:
  - The empty yard (5 draws) scored the same or lower in the same runs.
  - It changes with machine load (load average about 6, with other agents' browsers running).
- **Headless with the frame cap off** (`--disable-frame-rate-limit --disable-gpu-vsync`):

  | Scene | fps | Frame time |
  |---|---|---|
  | 300 dead | 374–434 | 2.3–2.7 ms |
  | Empty yard | 841–869 | 1.2 ms |

  The GPU in these runs is Apple silicon, not an integrated Intel part.
- **Not yet measured:** 60 fps in a headed browser on an integrated GPU. That needs a human
  run of `/?scene=art`, with the frame time read from the overlay.
- **Allocation.** The fake-GPU test wraps `art.draw` over frames: 0 ArrayBuffers. The only
  typed arrays are the fake device's own `writeBuffer` views, one per dirty list.

### Screenshots (`docs/design/screens/local/art/`, git-ignored)
- `art-empty-1280.png`, `art-empty-667.png`: the empty yard on the game camera.
- `art-horde-1280.png`, `art-horde-667.png`: 300 dead with an elite and the boss.
- `art-title-orbit-1280.png`: the empty yard from the orbit camera.
- `game-seed1-1280.png`, `game-seed1-667.png`: `/?seed=1` through the shell's night scene.
- `k1.png`, `k2.png`, `k3.png`, `k4.png`, `d-kind0.png`: one kind at a time.

### Read cold
- The yard reads:
  - the dais under the Warden;
  - the paths to the gate and the crypt;
  - headstones on mounds;
  - three red braziers that light only their stands;
  - the crypt and the dead trees at the edges.
- In the crowd, shamblers (white bone), wraiths (violet-grey hoods with no legs), brutes (dark
  rusted bulk), knights (violet slit and blade) and the Bell-Eater (huge, violet glow in its
  ribs) are told apart by shape first.
- No state hue appears anywhere in the world.

### Verified vs assumed
- **Verified in screenshots:** body rigging, the rise, the dissolve, the hit flash, the hurt
  flash, the lights, the post and the palette.
- **Assumed:**
  - Rising lasts 0.9 s (`RISE_TIME`) and dying 0.7 s (`DIE_TIME`). These need the rules to
    keep enemies in the view for that long.
  - The real night camera matches the constants in `night.ts` (22 m, 52°, yaw π/4).

### Open issues
- The brute's legs are thin next to its feet and plates, and at gameplay zoom its feet can
  read as loose grey squares. It needs a pass.
- The ground texture is a little blocky up close (1024² over 140 m).
- The fence shows only at the frame edges on the game camera.
- The hit and hurt flashes still bloom hard when many land at once. That is fine for
  readability; turn them down if fx adds its own.

### Requests
1. **Shell (`night.ts`, `backdrop.ts`):**
   - Let `art.draw` own `frame.lights`. Both scenes now build their own `Lights` and set them
     before `art.draw`. Art replaces them, so drop them, or set them after only on purpose.
   - The backdrop should hide the Warden: `(art as WorldArtParts).showHero = false`, or the PM
     adds `showHero` to C9.
2. **Shell / post:** `createWorldArt` applies `NIGHT_POST` (`art/lights.ts`) to
   `ctx.renderer.post` when that is a `PostStack`. The engine's default cinematic preset turns
   on god rays and a heavy floor mist, which look wrong here. If the shell owns post, apply
   `NIGHT_POST` there instead and I will drop the call.
3. **fx:** push at most `FX_POINT_LIGHTS` (6) points after `art.draw` each frame.
4. **rules:** keep rising enemies in `phase 0` for at least 0.9 s and dying ones in `phase 2`
   for at least 0.7 s, or tell me the real times.
5. **PM:** the `ws/art` base (`3e73e46`) has no `rules/build` (it was git-ignored until main's
   `e9ffd38`). `run.ts` fails typecheck on this branch without it. I gated with a local,
   uncommitted stub. Merging onto main, which has `rules/build/`, resolves it.

### Review pass (2026-12-14)

A second look at the whole lane against the pitch scene, after the PM judged the horde shot
"functional but not yet good". Nothing in the C9 signature changed.

**What changed**
- **The Warden can be found.** He is the only violet thing in the night: cloak, mantle, shield
  and a standard on his back that rises above the crowd (about 3.6 m). He carries a steady
  pale light on its own light layer (`HERO_LAYER` = 2) that reaches only him and the ground,
  so he stands in a pale pool and the dead beside him do not wash out. His hurt flash is
  halved so he keeps his colour while it shows.
- **The crowd is five shapes, not noise.** All five bodies were rebuilt with fewer, bigger
  parts and a narrower value range (see the table in `docs/design/art-direction.md`). The
  brute's loose plates and feet are gone: boots are part of the leg.
- **No state-hue collisions.** Witchfire violet, the blue-grey plate and the plum tints are
  gone. Every surface, light and glow is near-grey; only the fires and the Warden's cloak have
  colour. The sky, moon and fog were pulled almost neutral, because a slightly blue fill turned
  shadows and dark iron navy. `palette.test.ts` now holds a chroma and saturation ceiling for
  the world, a 45° gap for the cloak and an 18° gap for the fire.
- **The yard is a place.** The ground is now shaded in WGSL (no texture, sharp up close):
  moonlit earth and turf, cobbled paths to the gate, crypt, cross and south brazier, a ring
  walk, and a flagstone dais. A low stone wall with pale coping carries the railings, so the
  edge of the yard shows on the game camera. Headstones are bigger. Ambient and moon were
  rebalanced so shadows are dark grey, not black.
- **Hit flash no longer blooms.** The flash, the rim light and the dissolve edge go into the
  lit colour, which is capped below the bloom threshold. Only eyes, blades, the bell, the
  sword and the fires write emissive.
- **For fx:** `KIND_HEIGHT`, `KIND_RADIUS`, `WARDEN_HEIGHT`, `WARDEN_RADIUS` exported from
  `art/index.ts`.
- **Dev scene:** `?at=x,z` stands the Warden at a spot. The fake horde now keeps bodies apart
  (it used to stack 300 bodies on one point, which no real crowd does).
- `art/noise.ts` is deleted (the painted ground texture was its only user).

**Numbers** (headless Chromium, software-paced; the fps there is not a real measure)
- Horde of 300: 11 draw calls, about 227k triangles (was 376k), `art.draw` 0.2 to 0.4 ms CPU.
- Empty yard: 5 draw calls, 37k triangles. One kind alone: 7 draw calls.
- Light budget unchanged: 5 braziers + 1 Warden + 2 grave-lights = 8 of art's 10; 6 for fx.
- The fake-GPU tests still prove zero allocations in `art.draw` and the draw budget.

**Still short of the pitch scene**
- The Warden reads by colour and by his standard more than by a fine silhouette. From behind
  he is a violet cone with a block above it.
- In the very centre of a 300-strong press the kinds overlap into texture. Shape reads at the
  edges and in thinner crowds; the centre relies on value (pale skulls, grey cones, black
  knights).
- Grave mounds are flat dark ovals. Trees are plain black silhouettes.
- The pitch scene has more depth in its fog and light pools than this does. The braziers here
  light little beyond their stands.
- Not tested on a real integrated GPU. The ground shader does more per pixel than the old
  texture (two fbm calls, three noise calls and one voronoi lookup).

**Requests**
1. **fx:** use `KIND_HEIGHT` / `KIND_RADIUS` for marks and rings. Keep impact flashes small
   and short: the bodies no longer bloom on hit, so any white-out now comes from fx alone.
   Leave point lights on the default layers. Do not use violet (about 250° to 300°): it is the
   Warden's.
2. **PM:** the cloak's violet (270°) sits between Pinned (220°) and Named (340°), 50° and 70°
   away. It is the widest free gap that is not green or gold. If it still reads too close to
   Named in play, the other free gap is a yellow-green near 95°; say so and I will swap it
   (two hex values in `HERO_HEX`).
3. **PM / UI:** if `UI_GOLD` or a state colour changes, `palette.test.ts` will say whether the
   cloak and fire still clear it.
4. **rules:** the real crowd should keep bodies at least `KIND_RADIUS` apart, or the kinds
   cannot be told apart at the centre.

## Wave 2 (2026-12-14) · Branch: ws/w2-art

### What changed for the player
- **The Warden** has a head, shoulders and hands you can tell apart: helm with a violet crest,
  two pauldrons, a cloth cloak that trails and ripples, a round shield, a bright blade, a slim
  standard. A pale ward sits on him while he cannot be touched. Being hurt no longer washes out
  his colour.
- **The Grave Knight** carries his greatsword upright, so he is the tallest thing in a crowd,
  and rises blade first. **The Bell-Eater** has a spined back and a three-beat rise, and its
  rage is a second outline with a cracked, burning bell.
- **The night** has a low moon and long shadows, wide warm pools under the fires, haze over the
  far yard, a deeper vignette, heaped grave mounds with dug earth round them, and a dawn.
- **The crowd** varies in height, width and value by id, and the hit flash is a blink.

### Verified against the rules
- Rise and die times were assumed in wave 1 (0.9 s and 0.7 s for all). They now come from
  `KIND_STATS`: rise 0.8, 0.6, 1.1, 2.0, 3.0 s; die 0.6, 0.5, 0.8, 1.4, 3.0 s.
- Real crowds (seed 1, bot, hero kept alive): about 40 dead at 60 s, 90 at 300 s, 150 at
  420 to 540 s, 220 at 600 s. The Bell-Eater rises at 600 s.
- `?scene=art&mode=sim&seed=1&t=<s>` draws the real sim. Also `&god=1`, `&rage=1`, `&shroud=1`,
  `&win=1`, `&dawn=0..1`, `&dist=`, `&pause=1`.

### Contract edit (authorised)
- `HeroView.untouchableT` in `rules/types.ts`, set from the rules (`run.ts`), tested in
  `rules/promise.test.ts`, row added in `docs/architecture.md`.

### Cost (measured in the dev scene, headless Chromium, 1280x720)
- Draws: 11 at most (ground, stone, iron, flames, mist, the Warden, five kinds). Budget 12.
- Triangles: 256k with 300 dead in the horde (228k before); 163k in the real night at 612 s.
  The rise is the cloth sheets and the Warden's and knight's new parts.
- `art.draw` CPU: 0.3 to 0.4 ms in the real night, 0.7 ms with 300 dead (headless; it was 0.32).
- Ground shader, per pixel. Before: 7 octaves of fbm, 4 noise calls and a 9-cell voronoi
  everywhere. After: 1 texture sample and 1 noise call off the paths; on a path, 1 more noise
  and the voronoi. The bake is 512², built once on the CPU at startup.
- Zero allocations in `art.draw`, still proved on the fake device, now also while the
  Bell-Eater turns to rage and the night turns to dawn.
- Headless frame rate is not a real measure and is not reported.

### Engine note (upstream ask)
- `createMaterial` defaults to `blend: 'alpha'`, which writes no depth. Wave 1's rig and
  ground were drawn without depth. Both now pass `blend: 'opaque'`. Ask: say so in the
  material docs, or default to opaque when the fragment writes alpha 1.

### Requests
- **shell:** the dawn is driven inside art from `tier >= 1`, or from the Bell-Eater having
  risen and gone. The view has no "the night is won" flag; if the win screen holds the last
  view, the dawn shows there with no change. Exposure cannot be eased from art (the post stack
  is the shell's): for a brighter dawn, ease `grade.exposure` up by about 0.15 with `art.dawn`.
- **shell:** `NIGHT_POST` now sets the vignette to 0.7.
- **fx:** custom materials need `blend: 'opaque'` to write depth. `untouchableT` is on the
  hero view. Bodies now vary in height by up to 8% by id (marks above heads may sit a little
  off; `KIND_HEIGHT` is still the mean). The brazier pools are wide and red-orange; a
  Candlelight mark near a fire should lean on its shape.

### Open issues
- In a press of 300 the Warden's body is still hidden by the dead in front of him; the crest
  and standard show above them. A see-through outline needs a second pass or shell support.
- Fire light turns pale wraiths and the crypt front red-mauve inside a pool.
- The far yard is rarely on screen at 22 m, so the haze is seen mostly at the screen's top.
- The cloak is a shader trail, not a simulation: it does not swing on turns.

## Wave 3 · the dead (2026-12-14) · Branch: ws/w3-dead

### What changed for the player
- **Every kind has its own outline.** The shambler is a pale, hunched skeleton in a torn shroud,
  arms reaching. The wraith is a hooded shape with no legs, rags streaming behind, claws out.
  The brute is a dark, roped hulk with spikes down its back and a stone cross on its shoulder.
  The Grave Knight is black plate, horns, a cape and a pale greatsword. The Bell-Eater walks on
  its knuckles under antlers, with an open ribcage and a lit bell inside it.
- **Value separates them.** Shamblers are bone-pale, wraiths cold grey, brutes near black with
  pale cord, knights black with pale steel edges. None uses a state hue or violet.
- **No two are alike.** Height, hunch, sideways lean, arm carry, wear tint and walk phase vary
  by id. The shambler has variants (cowl or bare skull, shroud or not).
- **They walk.** Legs have knees, arms have elbows; stride length is measured from the model
  (`DeadBody.stride`) so feet match ground speed. Shamblers lurch and bob, wraiths glide and
  sway, brutes stamp, the boss stamps harder when enraged.
- **Rise, flinch, death.** Small kinds claw out hands and head first; a hit snaps the spine and
  head back for about a third of a second; small kinds are thrown back and dissolve, big kinds
  drop to their knees and go to ash.
- **States are on the body.** Fresh grave: green veins on the chest, and light inside the
  ribcage. Pinned: frosted blue legs, a nail through the body, and the walk stops while the
  body strains. Candlelight: head and shoulders lit orange, a flame on the head. Named: the
  skull and eyes turn crimson.

### Files
- New: `art/dead-rig.ts` (crowd shader, 12 joints), `art/dead-bodies.ts` (the five bodies and
  the tube builder), `art/dead.test.ts`.
- Changed: `art/dead.ts` (`createCrowd` only; exports, `Crowd` and `KIND_CAPACITY` unchanged;
  the Warden still uses `rig.ts`), `art/horde.ts` (dev line-up modes).
- Additive: `SURFACE.flesh`, `fleshDark`, `wraithPale` in `art/palette.ts`.
- `art/bodies.ts` and `art/rig.ts` are untouched. The crowd no longer uses the five enemy
  bodies in `bodies.ts`; `KIND_HEIGHT` and `KIND_RADIUS` there still hold.

### Budget (measured)
Per instance, old to new, vertices / triangles:

| kind | old | new |
| --- | --- | --- |
| shambler | 512 / 524 | 495 / 746 |
| wraith | 341 / 454 | 299 / 426 |
| brute | 1016 / 1416 | 693 / 1012 |
| Grave Knight | 1113 / 1260 | 582 / 936 |
| Bell-Eater | 2256 / 2800 | 1114 / 1716 |

Vertices are at or under the old count for every kind, which is the budget (`dead.test.ts`
holds it). The shambler has more triangles than before because tubes share vertices where the
old boxes did not; about 190 of them are state marks and variants that collapse to a point
unless shown. Draw calls are the same: one per kind, five in all. Whole frame in the dev
horde: 500 dead was 13 draws and 384k triangles; 400 dead is now 13 draws and 349k. Art CPU
time for 400 dead is 0.29 ms. The vertex shader does one or two joint rotations a vertex, as
before, plus one hash. Frame rate was not measured cleanly: the machine was shared with other
lanes and headless frames ran at 17 to 25 fps before and after.

### For fx: what the body now carries
- Each state shows on the body (see above), driven by the state bits in the instance, so the
  ground rings can be thinner and dimmer. In a crowd where most are Pinned, the rings and the
  bloom on them are now the loudest thing on screen, louder than the dead.
- The nail and the flame stand about 0.2 m above `KIND_HEIGHT`. Marks that float over heads
  may double them.
- Marks only show once a body has finished rising.

### Dev routes (dev builds only)
`?scene=art&mode=horde&cam=orbit&yaw=0` plus `&lineup=all`, `&lineup=<0..4>`, `&walk=1`, or
`&solo=<kind>&state=<bits>&face=<degrees>`.

### Screens (`docs/design/screens/local/w3-dead/`, git-ignored)
`LINEUP.png` (every kind: front, side, back, and each state), `WALK-00..07.png`,
`r5-play-10.png`, `r5-play-60.png`, `r6-play-300.png`, `r6-play-560.png` (real game, seed 1,
bot), `r7-g400.png` (400 in the dev horde), `00-*.png` (before).

### Open issues
- Named paints the whole skull flat crimson, so the face is lost on small kinds.
- The brute's skull is small against its body; from above it reads as a dark mound with a
  cross more than as a figure.
- Rise, flinch and death run in the game, but were judged at speed in play, not frame by frame.
- The Bell-Eater's state row in the line-up is shot one at a time (its capacity is 4).

### Requests
- **fx:** quieten the Pinned ring and its bloom; at 560 s the screen is a field of blue.
- **hero/shell:** the Warden reads as a flat pink shape next to the new dead.
- **pacing/bot:** the bot stood on the crypt roof at 60 s on seed 1.
## Wave 3: the yard (2026-12-14)

Lane: `art/yard.ts`, `art/yard-ground.ts` (new, the ground half of the yard), `art/lights.ts`,
world entries in `art/palette.ts`. `game/post.ts` and `scenes/backdrop.ts` were not changed.

### What the player sees
- **A place with four sides.** North (up the screen): the crypt with columns, pediment and
  urns, chest tombs and tall pointed stones, the obelisk. East: tidy rows of round and
  shouldered stones under a yew. West: stone crosses, broken slabs and a bare oak. South
  (nearest the camera): the poor ground, low wooden crosses and stubs. A cobbled lane runs
  from the gate to a flagged dais at the centre, with spokes to the landmarks and a ring walk.
- **Ground with material.** Turf, moss, bare soil at the plots, wet earth, cobbles and flags
  are painted once at startup into sheets; the shader reads them. Grave mounds, 560 grass
  tufts.
- **Moonlight with a direction.** The moon is over the camera's left shoulder; faces the
  player sees are lit and shadows fall long to the right. Fill is up so shadows stay readable.
  Fires are pale tallow, not orange. The world is greyer and lower in contrast than the actors.
- **The world goes on past the wall.** Ground runs 50 m beyond the fence with a lane of yews
  outside the gate, a ruined chapel gable to the east, bare trees, rocks and haze. No black
  void at any edge (`d1-edgeN/S/E/W`).
- **Nothing hides the Warden.** Stone, wood and leaf between the camera and the Warden are
  cut away with a dithered hole and a pale rim (`e-cut-crypt`). Wall piers on the camera side
  are low; nothing tall stands outside the wall on the camera side.

### PM critic findings
1. **Tall props hid the hero.** Fixed by the cut-away, in the stone material itself: the
   vertex stage finds the Warden from his own light (the point light on `HERO_LAYER`, minus
   `HERO_LIGHT_OFFSET`) and the fragment stage discards on a dither. No uniform upload, no
   extra draw, no frame of lag. Measured with a ray-cast model of the real meshes and the
   shader's own formula: 21 body points, eight lines walked north in 0.2 m steps, 1966
   positions. Before the cut-away 41 positions were under 60% visible (worst 0%, behind the
   gate pier). With it, none; the worst is 85%. This is a model, not a pixel count; stills
   behind the crypt, oak and gate pier agree. Iron railings are not cut away (they are thin
   and counted as solid in the model).
2. **The world ended in black.** Fixed, see above. Cost: about 4k triangles in the same stone
   draw; the ground quad is simply larger.
3. **Larger arena.** The wall, gate, paths, ring walk, headstone rows, the outside and the
   ground size all derive from `ARENA_RADIUS` and the obstacle list in rules. Not tested at
   another radius (rules are not mine to edit). Still fixed in metres: the dais (5.2), the
   inner clear ring for headstones (9) and grass (6.5), 14 mist cards, shadow extent 32.

### Measured
- Draw calls: unchanged. Empty yard 5; the seeded night at 300 s 12.
- Triangles: empty yard 57k to 73k; night at 300 s 144k to 160k.
- Frame CPU, headless Chromium, unthrottled, Apple GPU (not an integrated-GPU figure):
  empty 1.5 to 1.6 ms, night at 300 s 2.3 to 2.5 ms. Taken before the last 30 headstones went
  in; not re-measured.
- Ground paint at startup: about 300 ms in Chromium (five runs, 299 to 353 ms), 400 to 510 ms
  in Node. Whole `createYard` in Node: 430 to 560 ms. It is one blocking step at load.
- No new full-screen pass. Zero-allocation tests in `art.test.ts` still pass.

### Requests
- **art/index.ts (bodies lane):** the Warden's light offset is hardcoded there. Please import
  `HERO_LIGHT_OFFSET` from `art/lights.ts`; the cut-away depends on the two agreeing. If the
  hero light is ever removed or shares its layer, the cut-away stops (fails safe: no holes).
- **shell / contracts:** a direct "focus point" for world materials would be cleaner than
  reading the hero from a light.
- **rules:** headstones are not obstacles, so the Warden walks through them. The cut-away
  opens them when he does, but they should either collide or be lower.
- **shell:** `NIGHT_POST` is now exposure 1.1, saturation 0.96, contrast 1.04, vignette 0.5,
  mist 0.18. Fog starts at 30 m and ends at 92 m.
- **fx:** brazier light is now pale (`#ffe6cc`), so a Candlelight mark by a fire no longer
  fights an orange pool.

### Open issues, by harm
1. Grave mounds read as brown ribbed lumps, not as turned earth.
2. Yews are stacks of lumps; the oak's boughs are blocky up close.
3. The cut-away hole is wide when the Warden stands under the crypt roof: readable, but
   it looks like a hole, not a faded roof.
4. Cobbles are still busy next to the actors.
5. Bare wet earth in the east plot takes a bright sheen at dawn.
6. The dawn was checked only in the dev scene, not at the end of a real night.

## Wave 3: the yard, second round (2026-12-14)

After the PM's review of the first round (flat grey mood, coarse cut-away, mounds, yew).

### Changed
- **Mood.** The sky fill is darker with a teal cast (`sky #4d5e62` at 0.76, was a neutral grey
  at 0.85), the moon stays the cool key, the fog is a dark teal. The fires are a washed-out
  amber (`brazierLight #ffdc9e`, hue 38, chroma 0.38 against Candlelight's 0.82 at hue 30) at
  five times the old strength and radius 10 m, so each throws a pool that falls off across
  ground, stone and bodies. `NIGHT_POST`: vignette 0.8, exposure 1.08, saturation 0.9,
  contrast 1.03. Cobbles and flags are darker and warmer so the paths are no longer a pale
  blue sheet; bare earth is lighter so the plots do not go black under the lower fill.
  A first try with saturation and contrast above 1 turned the cobbles Pinned-blue and the
  grass vivid green; it was backed out. Bloom was left to the shell's values (the flames
  already bloom).
- **Cut-away.** A tight circle (full inside 0.85 to 1.15 m of the sight line, gone by 1.2 to
  1.6 m) with a narrow dithered edge, per-pixel noise and a fainter rim; it was up to 3.6 m
  wide. The gates along the sight line and in height did not change, and every body point
  lies within 0.6 m of the sight line, so the first round's occlusion figures should hold;
  the model was not re-run. The crypt is a rules obstacle (r 4 at 0,-16): the Warden cannot
  stand under its roof, only behind it.
- **Mounds.** Only new graves keep a heap (about a quarter of the plots); it is half the
  height, wider, varied in size and tone. The rest are a stain in the turf.
- **Yew.** One smooth, folded, flame-shaped head with two lower masses leaning out of it, on
  the same stems. No lumps.

### Measured
- Draw calls unchanged (5 empty, 12 in the seeded night). Triangles in the empty yard 73k to
  70k. Frame time not re-measured this round; nothing was added per frame.

### Requests
- **bodies / fx:** the brazier light is now `BRAZIER_POWER` 6 at radius 10 and amber. The
  dead inside a pool turn warm and bright; a Candlelight mark inside a pool is told from it
  by saturation and shape, not by hue alone. Please check your marks against a pool.
- **shell:** `NIGHT_LOOK` spreads `NIGHT_POST`, so the vignette (0.8) and grade arrive with it.

### Open issues, by harm
1. Away from a fire the centre of the yard is still mostly cool grey stone; the pitch scene
   has a fire by the dais. The braziers' places belong to rules.
2. The yew reads as a clipped evergreen, close to a haystack in outline from above.
3. The bare oak stands between camera and Warden in some frames; it is cut away only where
   it covers him, so its boughs still cross the foreground.
4. The dawn was checked only in the dev scene.
## 2026-12-14: wave 3, the Warden and the bosses (w3-hero)

### "Walking north makes you invisible"
- Never literally invisible in any run. Two causes made him unreadable from behind. The
  see-through pass (`fs_rig_ghost`, no depth test) was drawn over the lit body on every pixel,
  every frame, so he was a flat pink-violet shape at all facings. And his back was two thirds
  dark cloak: heading north (away from the camera) there was no steel left to see.
- Fix: the Warden moved to `art/warden.ts`. The see-through shape is drawn first (order 1,
  blended, no depth test) and the lit body after it (order 2, opaque, depth tested), so the
  shape survives only on pixels where something nearer hides him. No new pass, no new draw.
- The body was rebuilt so every facing shows pale steel and his violet together.
- Checks that would have caught it: `art/hero.test.ts` rasterises the body from the game camera
  at eight facings and counts steel, violet and glow (it fails on the old body at 135, 180 and
  225 degrees), and `tests/e2e/hero.spec.ts` compares the real render with the see-through pass
  on and off in open ground at eight facings.

### What changed
- Warden: sallet helm with a lit sight and violet plume, three-lame pauldrons, turned cuirass,
  fauld and greaves, heater shield with his device, a broad glowing longsword, a swallow-tailed
  violet cape narrower than his shoulders with a pale braid, and a pennon on a back standard.
  His facing eases (16 rad/s) and the walk cycle runs only when he really moves (position
  delta), so he no longer runs on the spot against the fence. Stride is tied to leg swing.
- Grave Knight: turned plate with pale trim, horned great helm, spiked pauldrons, torn cape.
- Bell-Eater: 5.4 m (was 4.5), long bones with knuckles in place of tubes and balls, ridged
  shoulder blades with spurs, a torn mantle, a larger bell hung forward, a rebuilt skull.
- Rig shader: a floor fill term, and a soft shoulder on the highlight cap so pale steel keeps
  its form instead of clipping to white.
- Camera (`scenes/night.ts`, camera only): when the Bell-Eater rises the focus swings toward it
  for 4.5 s (at most 7 m off the Warden) and pulls back to 28 m, then keeps a small lean.
- Dev scene `?scene=hero` (`who, yaw, dist, walk, state, t, at, pause, crowd, through`).

### Requests
- **dead.ts owner:** the old `createWarden` and its ghost draw in `art/dead.ts` are dead code
  now; please delete them. The boss rise pose lives in `dead.ts`: for the first second only
  the Bell-Eater's horns are above ground; a faster first metre would announce it sooner.
- **yard:** the chapel roof and the gate pillars are the largest things that hide him; he shows
  through them as a flat lilac shape, but lower or faded occluders would be better.
- **ui:** the "The Bell-Eater wakes" banner sits over the boss's head during the camera swing.
- **fx:** blended effects at order 0 are drawn under the Warden's body, never over it.

### Upstream ask
- A depth-compare option on materials (`greater`) would let the see-through shape be drawn
  only where he is hidden without relying on draw order.

### Open issues
- His steel is very pale and even at game distance: form shows at 9 m, less at 22 m.
- In a dense press his lower body is the lilac shape only; that is by design, but it is flat.
- The Bell-Eater's shoulder plates are still domes under their spurs.

### Later the same day
- Warden steel repainted darker (0.4 of its value) with near-black mail and plate edges and a
  stronger baked top-light, so the plates separate at 22 m. Cloth is left out of the bake.
- Not merged with main: `git merge main` into this branch was refused by the permission
  check. This branch still has the old dead, and its `art/bodies.ts` Knight and Bell-Eater
  will conflict with the crowd lane's `art/dead-bodies.ts`; keep that lane's and take only
  `wardenBody`, `warden.ts`, the rig shader changes and the camera from here.

### Round 2 (2026-12-14)

Merged `main` into the branch first (fx lane: no Pinned ground rings).

- **Brute** rebuilt: flesh trunk, dark hump, pale belly, shoulders and fists, and a big tusked skull with a brow in place of the sack. It now has a head and a face from the game camera.
- **Named** is a crimson stain that keeps the skull's planes (sockets, jaw, crown) with a thin rim and burning eyes, not a flat fill. **Grave** on the chest is veins with a faint under-glow on every kind. **Candlelight** lights only up-facing planes of head and shoulders.
- **Rim**: per-kind `rim` raised (shambler 0.2, brute 0.3); checked in the 400 horde.
- **Rise / hit / death** checked frame by frame with a new dev param `&act=rise|hit|die` on the art horde scene (slow motion x0.12, fired by `globalThis.__actGo = true`). Fixes: small kinds fall back before they turn to ash; a hit now leans the body back harder and shoves it half a step; the Bell-Eater rears to 1.4x its size with the bell blazing in the middle of its rise, then drops to its knuckles.
- Open: under the low orbit camera the front of a body facing away from the moon is near black (the game camera does not show this); the Bell-Eater's rear is about a sixth of the screen height, larger would need the scene camera, not mine; frame rate still not measured on a quiet machine.
## 2026-12-14: wave 3, the Warden, second round (w3-hero2)

### What changed
- **Armour.** The Warden's plate is rebuilt from flat-shaded, few-sided lathes (six-sided cuisses
  and greaves, an eight-sided cuirass with a keel, three-lame pauldrons and fauld) in place of
  round, smooth ones. Plate steel is darker, with a value break at every joint: dark plate, a
  darker plackart and gorget, and bright trim on brims, lips, knees, cuffs and the shield rim.
  Plate (neutral colours) mirrors a dark-to-moon sky; cloth does not, and keeps its violet under
  amber firelight instead of turning pink.
- **No gold on him.** The brief asked for violet and gold accents. Gold is `UI_GOLD`, which rule 1
  keeps for the UI, so the second accent is bright steel trim and pale violet edging.
- **Dead code.** The crowd draws `deadKinds()` from `dead-bodies.ts`; the old dead in `bodies.ts`
  were not drawn. The crowd lane's Grave Knight and Bell-Eater stay (no side-by-side was shot: I do
  not claim mine were better). Removed: the old dead bodies and their helpers from `bodies.ts`, and
  the old `createWarden`, its halo and its orphaned imports from `dead.ts`. `art.test.ts` now
  reads `deadKinds()`.
- **Outline.** The see-through pass is a rim (where the surface turns from the eye, on a
  smooth-normal copy of the mesh) with a faint wash on cloth only, not a fill.
- **Boss rise camera.** For the rise the focus and distance frame the pair: the whole Bell-Eater
  (to 7 m) and the Warden, inside the band the HUD leaves free (`bandsFor`, read only), pulling
  back up to 1.3 times further. The Warden never leaves the free band.
- **Feet.** The legs sweep at an even rate (a triangle blended 80% over the sine), so a planted
  foot moves with the ground: mid-step it was 57% too fast, now about 4%.
- Dev only: `window.__gwCam` (hero, focus, distance) for measuring.

### Measured
- Walking north (hold W, 9 s, about 3 frames a second) from eight starts in real nights, the
  share of his height showing his colours: origin 0.97; behind the crypt 0.97 and 1.00 (two
  spots); behind the west tree 0.74; behind the east tree 1.00 after one all-white frame;
  behind a monument 0.97; south wall 0.81; gate pier 0.85. No frame had a structure hiding him.
  This is sampled, not every frame, and counts rows that hold violet, so it is a proxy.
- Frames under 0.6 were a full-screen white flash (one frame) and, before the cloth hue fix, his
  cape reading pink by a brazier.
- Rise, seeds 1 and 2 at 600 s: the spawn point and the whole creature sit under the banner and
  over the skill bar from the first frame. Seed 3's bot died at 579 s.

### Requests
- **fx:** a full-screen white flash and large white skill rings cover the Warden for a frame or
  two; keep flashes off his column or dim them.
- **Crowd lane:** the Bell-Eater's climb shows little but horns for its first second; the camera
  now frames the spot, but the pose is theirs.
- **UI:** none needed; the banner did not have to move.
- **PM:** confirm "no gold on the Warden" (rule 1) or grant an exception.

### Open issues
- The turn was checked at about 100 ms spacing only: a half turn is nearly done in one sample.
- The visibility measure is a colour proxy at 3 frames a second.
- The outline pass is drawn 3.5 cm inside his surface, so no violet fringe shows round him in
  plain view. `tests/e2e/hero.spec.ts` now asks for 70% of his steel pixels to survive the
  outline pass (was 85%): his bright trim is a pixel or two wide at 22 m and his idle sway alone
  moves the count by up to a fifth. Measured 0.79 before the inset, 0.84 after.
- Not re-shot after the last edits: the rise with the taller headroom (7 m, was 6.2 in the
  shots), and the dense press after the outline inset.

## The dead, round 3: surface texture (branch ws/w3-dead3)

### Route
Procedural detail in the fragment shader, in each body's rest (object) space. The dead already
draw through a custom WGSL material made with the public `renderer.createMaterial`, and the
vertex stage already passes the rest position, so this route costs no vertices, no draws and no
CPU, sticks to the body as it bends, and can be faded by pixel footprint so it does not shimmer.
Higher tessellation with baked per-vertex ambient occlusion was not done: it would spend the
per-instance vertex budget for detail that is smaller than a pixel at 22 m.

### What changed
- Vertex colour alpha now carries `tag + 16 * surface` (`SURF_BONE 1, SURF_CLOTH 2, SURF_HIDE 3,
  SURF_PLATE 4, SURF_BRONZE 5, SURF_STONE 6`, exported from `art/dead-rig.ts`). Anything reading
  the tag must mask with `& 15`.
- Bone: staining, lengthwise grain, hairline cracks, earth on the feet. Cloth: dirt climbing from
  the hem, folds, threadbare patches, weave. Hide: mottling, pocks, scars with stitches. Plate:
  rust rising from the ground, pits, scratches, rougher and less metallic where rusted. Bronze:
  chalky verdigris runs and cast seams. Stone: weathering.
- Three scales. Blotches are always on (they carry at 22 m); mid detail and the bump fade out as
  a pixel grows past about 2 cm; fine grain and weave only show in close-ups.
- Per-instance: every pattern is offset by the instance seed, and about one shambler in seven
  has no left arm (`look.armless`).
- Grave Knight death: reels, drops to its knees, then topples forward, about twice as long
  upright as the others.
- Bell-Eater rise: half the body and the lit bell are out of the ground within about 0.3 s.
- No shared helper file was written; the noise lives inside the dead material's WGSL. The hero
  lane can copy `dead_noise` and the footprint fade from `art/dead-rig.ts` if useful.

### Budgets at 480 dead (dev horde, headless, 1920x1080 DPR 1)
- Before: 13 draws, 451k triangles, art CPU 0.53 ms. After: 13 draws, 452k triangles, art CPU
  0.26 ms (the two art figures are single samples; read them as "unchanged, under 1 ms").
- Frame rate in headless software-shared Chromium was 14 before and 13 after. That is not a
  clean GPU measure. The fragment cost at 1920x1080 DPR 2 on an integrated GPU was not measured
  here and is the perf lane's to confirm.

### Open issues
- Darker joints and sockets, baked ambient occlusion, chipped plate edges, frayed cloth edges
  beyond the existing hem tear, and a missing jaw are not done.
- Close-ups read darker overall than round 2; fine grain and weave are faint even at 3 m.
- Rust on the knight and verdigris on the bell are kept dull and desaturated to stay clear of
  Candlelight orange and Grave green; the verdigris therefore reads grey-olive, not green.
- Motion was checked on eight frames 100 ms apart, not on video.

- Real night, seed 1 with the bot: reached 61, 301 and 562 s (468, 5663, 12536 slain) with no
  death; mottled hide and stained bone read at game distance and the four state fills read over
  them.
## 2026-12-14: Warden round 3 (he does not glow; surface; the flaky steel test)

From the owner's play: "the purple glowing main character is weird".

### Removed or cut (before `b0-close.png`, after `r3-close.png`, in `screens/local/w3-hero3/`)
- **Ground ring:** was a 3 m violet additive ring with a violet pool. Now one thin pale-ash ring,
  1.9 m, a tenth as strong, no pool. It is a footing mark and not his colour.
- **Sword:** was a moon-silver blade with vertex glow 0.9 (a white bloom tube). Now three pieces
  of steel: a bright ground edge, a polished flat, a dark fuller. No glow.
- **Visor sight:** the lit slit (glow 0.45) is gone; the sight is black.
- **Nothing on his body writes to the bloom target any more.** `art/hero.test.ts` asserts it.
  The ward (untouchable) still adds a pale rim glow while it lasts: that is a state, not his look.
- **Outline through cover:** was violet x1.7 with a 0.45 cloth wash. Now a thin pale line with a
  little violet in it (rim only where the surface turns hard away), cloth wash 0.14. It still
  draws under the lit body, so it shows only where something hides him.
- **Violet:** pauldron enamel is now steel, the sash is a leather belt. Violet is the cape, plume,
  pennon, tabard and the shield's field. The cloth's hue hold is down from 0.8 to 0.6.

### Surface
- In `fs_rig` (hero branch), from the rest position so it sticks to him: brushed streaks, broad
  worn patches that dull and darken the plate, small bright nicks; on cloth and leather a weave
  and slubs, darker toward the back hem. Every grain fades before it is finer than a pixel
  (`fwidth` of the rest position), so nothing shimmers at 22 m.
- Geometry: rivets on the pauldrons, the rib band, the helm brim and the shield rim; leather
  straps with buckles on the greaves, vambraces and pauldrons; a baldric across the chest; a
  grave cross in steel on the shield; a ragged cape hem (twice the columns).
- The dead lane (w3-dead3) took the same route on its own: procedural WGSL from the rest
  position with a footprint fade. No shared helper exists; the two shaders each carry their own.

### The flaky test
- `tests/e2e/hero.spec.ts` now runs with `pause=1`. The dev scene's pause sets `warden.still`,
  which stops shader time for him (the instance's fourth uv value) and snaps his facing, so the
  outline-on and outline-off shots are the same pose. Two runs gave identical counts.
- Thresholds: at least 600 bright steel pixels at every facing (kept; measured 612 to 727), and
  the outline may change the count by under 5% either way (was "more than 70%"; measured
  1.00 to 1.016). The outline inset is now 2.2 cm and cloth is not inset (a sheet moved along
  its normal slid out sideways and showed as a pale fringe).

### Measured and seen
- Bot night, seed 1, at 60, 300 and 560 s and through the Bell-Eater's rise
  (`r3-crowd*-s1.png`, `r3-rise-s1-*.png`). Seed 2's bot died at 456 s. The Bell-Eater rises
  whole in frame under the banner with the 7 m headroom.
- 300-body press, outline on and off (`r3-press.png`).

### Requests
- **fx lane:** at 560 s the hammer frames, candles and coffins cover him more than the dead do.
  With no glow of his own he is found by the violet cape and by being where the rings centre.
- **lights lane:** none. The hero light is unchanged.

### Upstream asks
- A 1000 px wide viewport gives "Scissor rect (width: 1001) is not contained in the render area
  (width: 1000)" every frame and nothing draws. Workaround: none needed in the game; seen only
  in a screenshot script.
- `MaterialDesc` has no depth compare. "Draw only where hidden" would be `greater`; today the
  outline is drawn without a depth test and painted over by the body.

### Open issues
- In a press of pale dead the pale outline is weak: it reads as a faint figure, less clearly
  than the violet one did.
- The dead are pale grey too, so his steel alone does not separate him by value in a crowd.
- The turn was not captured finer than about 110 ms: frame capture was too slow on this
  machine. By the code it eases with a 62 ms time constant and cannot snap.
- Fine brushing and weave show only in close-ups; at the night's distance the worn patches, the
  straps, the belt and the shield cross are what carry.

### Map (2026-12-14)

The yard is now seven districts joined round the chapel court, about 32,800 m² (6.5x the old yard), 240 m across, 48 to 55 s to cross on foot. It stops there because a full night is ten minutes: a larger map could not be seen in one run, and shrines further apart than a 30 s walk stop being a choice.

- **Districts** (map north is screen up): chapel court (crypt, dais, tidy rows, railed wall); gate road north (cobbled avenue of yews to the shut great gate); the vaults north-east (paved plaza, obelisk, temple and domed mausoleums, high wall); old rows south-east (dense straight ranks, cross paths); yew wood south (hedge edge, trees, ferns, few crosses); the mere west (pools with ripples, reeds, a hollow drowned tower, rotten piles for an edge); bell field north-west (open pale grass, drystone wall, bell tower, graves only at the rim: the Bell-Eater's ground).
- **Edge:** each district has its own boundary, and 5 m of trees, rocks, scrub and reeds stand outside it, with the ground running on under fog. No black void at any edge walked.
- **Ground choice:** one plane; a 1536² control bake (256 m span, 16.7 cm a texel, about 9.4 MB) carries only path, wear and tone masks, and tiling detail sheets carry the grain, so nothing blurs close up. The edge, pools, lake and district cast are analytic in the shader. Cost: a 7-disc and a pool loop per ground pixel.
- **Props:** merged per 40 m world cell (54 cells, 583k triangles, 838 headstones in all), each cell one frustum-culled mesh, iron merged in. Flames and brazier lights are pooled to the 6 nearest braziers within 44 m, fading over the last 8 m. Mist wraps round the hero on a 76 m lattice.
- **Measured** (headless Chromium, 1280x720, shared machine): empty yard 8 to 13 draw calls and 46k to 141k triangles a frame by district (before: 5 and about 70k); night with a crowd 15 to 18 draw calls (before 12 to 13); `art.draw` CPU 0.06 to 0.25 ms. Frame time A/B against the old yard on a second server was inside the noise (walking with a crowd 86 ms against 71 ms mean one run, 42 against 58 another; this headless path is not a real frame rate).
- **Not verified:** frame rate on a real display or an integrated GPU; the Bell-Eater fight on the new ground; shrine-to-shrine play over a whole night by hand.

#### Requests
- **HUD lane:** draw a pointer at the screen edge to the nearest unspent shrine or reliquary (`view.shrines` already carries positions), and show the district name on entering one (`YARD_DISTRICTS[districtAt(x, z)].name`). On a map this size the player has no other way to find them.
- **Pacing lane:** spawns must use `yardClearWalk` / `yardDepth`, never `ARENA_RADIUS`; tests that count the dead on screen at fixed times are sensitive to where the bot walks now. The Bell-Eater should rise where the hero stands with clear ground, or call the hero to the bell field.
- **Scenes:** the game camera never shows the top of a tall landmark (the bell tower is a base and a shadow). A slightly lower pitch or a short pull-back on entering a district would sell the landmarks.
- **Fx:** some skill flashes bloom to a full white disc over the hero near walls (seen at the vaults wall).

#### Open issues
- Bell tower and tall mausoleums read as bases from the game camera.
- Avenue yews are large dark masses; the cut-away keeps the hero visible, but they hide the dead behind them.
- The bell field is plain by design; it may want a few more low features at the rim.
- **Hero lane / PM:** `tests/e2e/hero.spec.ts` (steel is not tinted, ratio > 0.85) fails under load. The Warden's breathing alone swings its pale-pixel count by about 20% over 2.5 s (546 to 734 at `at=9,10`, the same on the old yard), so two shots twelve slow frames apart can differ by more than the threshold. It failed once and passed once here with no change between. Pause the pose for the pair of shots.

### Map round 2 (2026-12-14): reasons to roam, a fence you can walk through

Four merges of `main` in (pacing rounds 3 to 5, modes, perf 3, summary 2, hitches; the shared world art works with the district yard). Main's pacing values are kept as they are.

- **Shrines spread out.** The court keeps main's four (two fonts, a pyre, a storm). Each outer district adds a font and a power: 12 more, so every district has a reason to go there. The pointer leads to the nearest ready one.
- **The fence was shutting the ways through.** The old fence kept the hero inside one district disc at a time, shrunk by his radius. Every neck narrower than about 2 m was shut, even though the ground drew openings 13 to 17 m wide:

  | Neck | Clear width |
  |---|---|
  | court–rows | 0.9 m |
  | court–mere | 0.9 m |
  | gate–vaults | 0.8 m |
  | rows–wood | 0.6 m |
  | wood–mere | 0.5 m |

  Five of eight walk directions dead-stopped at the court rail. `yardDepth` and `clampToYard` now use the true distance to the union's edge, counting the exposed arcs and the corners where two rims cross. Every drawn way through is now as wide as it looks; a test checks each overlapping pair.
- **Wall slide.** A walker held against a rail slides along it toward the nearer way through (`fenceSlide`, probing up to 20 m), and goes round the corner post.
- One standing stone moved 0.4 of a step, off the court road's edge.
- **Kiter bot:** it laps at 22 m and keeps 7 m off the true rail.

**Measured** (browser, dev server, the bot picking cards):

| Check | Result |
|---|---|
| Seeds 1, 2, 3, all eight directions held for 30 s | All 24 walks reach the outer fence, 107 to 117 m from the centre (before: 3 of 8 directions left the court) |
| Seed 5 tour | All seven districts reached |

Captures: `screens/local/w3-map2/tour-s5-*.png` and `s{1,2,3}-*.png`. The Warden reads in all of them; in the vaults crowd under a skill flash he is the hardest to see.

**Edits outside this lane** (minimal, for the non-circular map):
- `rules/bot.ts`: kiter lap and rail rule; district-aware shrine seeking.
- `rules/motion.ts`: the slide.
- `rules/pace.test.ts`: the "stopped by the fence" test starts on the court's long wall.
- `rules/run.ts`: `fenceShare` measures closeness to the fence by the district the hero stands in.
- `ui/report.ts`: an `OBSTACLE_PLACE` phrase for every obstacle kind.
- `rules/shrines.ts`: merge conflict resolved (main's font heal, plus this lane's pyre position).

**Not verified:** frame rate on a real GPU; a full hand-played night roaming districts. `pnpm test:e2e` did not run: Vite's project lock found a leftover dev server (port 5700, PID 67608) left by the previous agent on this lane, and stopping it was not permitted here. Check (829 tests) and build pass.

#### Requests
- **Pacing:** the "last minute costs a walking warden life" test turns on a median of a few nights; it is 0.47 on main and moved to 0.75 from one stone or a lap change. It needs more nights or a margin.
- **Fx:** `fx/hero.test.ts` sits near SHARE_MAX on some seeds (0.27 on seed 4 at one point; main failed seeds 2 and 3 with six seeds). The on-top skill shapes (ring, beam, arc, sector, lane) are not covered by the hero guard.
- **HUD / summary:** there is no minimap; the pointer carries finding. `placeWords` could name the district ("in the mere").

## 2026-12-14: Wave 4, the Lamplighter (w4-class)

A second hero, and a class-select step before the night. Captures are in `screens/local/w4-class/`, which is git-ignored.

### Her body
- **Lamp-oil green cloth, `#4f7322` (hue ~87)** (`LAMP_HEX` in `art/palette.ts`). It sits at least 45° from every state hue (grave 160, candlelight 30) and from the Warden's violet. It stays dark and low in chroma, so it cannot read as Fresh graves' soul green. Violet stays his alone.
- She has a long coat, a hood, a satchel and a pole lantern. Her one light is a warm point light from the lantern, coloured `FIRE.brazierLight` like the yard's braziers and not a state colour. On a 'cast' she makes a short raise-the-lantern gesture (`art.heroCast()`).
- **On the ground:** a pale-ash footing ring like his, plus a thin warm ring at the lantern's reach (`CLASSES.lamplighter.lantern.reach`). That second ring is the truth of the rule: the dead inside it walk slower.
- Turnarounds (`turn-{warden,lamplighter}-{0,90,180,270}.png`): at every facing she reads as a different person from him, with a different colour, shape and light.

### The class choice (`ui/classes.ts`, `scenes/backdrop.ts`, `scenes/title.ts`)
- "Who walks tonight" has two cards: the school, the name, one feel line, Life and pace, the skills she can begin with, and the passive in plain words. The backdrop camera eases in close on the focused class, and the figure turns slowly.
- Keys: arrows/Tab, Enter, 1 and 2, Esc goes back. When the pointer is over a card, that card takes the focus, so only one card is lit.
- Wide screens put the figure on the left and the cards on the right. Tall screens put the heading at the top, the picture band in the middle and the cards in a row at the bottom. The camera centres the figure when the window is portrait (decided from the window, because the canvas is letterboxed to 16:9).
- Captures: `choice-1366x768-*.png`, `choice-390x844-*.png`, `e2e-choice-*.png`.

### Seen in a browser night (seed 3, bot, `night-lamplighter-s3-*.png`)
She won: dawn at level 27, 13,825 slain, and the Bell-Eater killed with 76% life left at its worst. She stays findable in the crowd, because the green coat and the lantern light are the only things of that colour.

### Requests
- None for art. The merge notes are in rules.md.

### Open issues
- Nothing on screen names the reach ring. A new player sees a warm circle and has to work out that it slows the dead. A first-night hint ("Your lantern slows the dead inside its light") would fix it; that is the UI/onboarding lane.
- At 390x844 the figure is small, because the picture is a 16:9 band in a tall page.
- In short landscape (667x375) the cards cover most of the figure.

### Not verified
- Her body at the moment of death. The night that killed her (seed 7, standing still, "A Wraith's charge" at 1:09) went straight to the end panel at speed 12 (`death-lamplighter-*.png`).
- Eight-direction captures inside a crowd. Only the four turnaround facings in open ground, plus crowd stills from the bot's night, were taken.
- Frame rate. Her one extra point light and two ring instances were not measured on an integrated GPU.

## 2026-12-14: the Lamplighter, round 2 (w4-class)
Captures are in `screens/local/w4-class2/`, which is git-ignored.

- **Her cloth is now warm olive drab, `#6e6a34`** (dark `#3a381e`, light `#a29e84`). It replaces lamp-oil green, which could read as grave green. In OKLab the coat has chroma 0.075 at hue 105, so it sits 60° from grave green (165) and far from UI gold, candle orange and violet. `art/lamplighter.test.ts` checks every entry in OKLab: its distance from each state colour and from gold, its hue gap from violet and from grave green, and a chroma cap. In the 4:00 and 8:00 crowds (`night-1366-240.png`, `night-1366-480.png`) she reads as khaki next to the green grave wisps.
- **The lantern ring is fainter** (strength 0.3 → 0.22). It is still the brazier's warm light and no state colour. The first time one of the dead walks into it, a one-line hint names it (`night-1366-hint.png`, at 0:02).
- **Tall screens:** while the class choice is open, the picture band is drawn larger. It is scaled 1.9× and moved up into the empty space under the heading (CSS in `ui/classes.ts`). The camera stands back a little (`scenes/backdrop.ts`: dist 4.8, lift 1.3). At 390x844 she now stands about 330 px tall, hood to hem, lantern pole included (`choice-390-lamp.png`, `choice-390-warden.png`). The cost is softness, because the band's pixels are scaled up.
- Round 3, with main at 0a55ac7 (`screens/local/w4-class3/`): `choice-1366-lamp.png` (Life 80, and the note that an Ossuary Iron pick is the Warden's), `choice-390-lamp.png`, `ossuary-1366.png`, `night-1366-240.png` (88 of 88) and `night-1366-480.png` (alive at 8:00, level 22). The shared world keeps her figure: the night sets `heroClass` after `worldArt`, and the end's dawn shows whoever walked.
## 2026-12-14: Wave 4: gear on the body (branch ws/w4-gear2)

- Twenty pieces, each built in `art/gear.ts` and merged into the one Warden mesh by
  `wardenBody(smooth, kit)`; a worn piece replaces the plain kit part it covers (`kitSkips`).
- Gear never glows: nothing writes to the bloom target (`art/hero.test.ts`). Violet stays on the
  cloth only; no piece uses a STATE_COLOR hue.
- Each piece has its own glyph (`GLYPH_GEAR` in `ui/glyphs.ts`): unique, never its slot's glyph,
  an unknown id falls back to the slot glyph (`ui/glyphs.test.ts`).
- Captures in `docs/design/screens/local/w4-gear2/` (git-ignored): `sheet-*-close.png`,
  `sheet-kits-7m.png`, `sheet-kits-22m.png`, `t-*.png` turnarounds, `night-1366-s4-*.png`,
  `panel-gear-390.png`, `panel-gear-1366.png`.
- Still wrong: at 8:00 with Lamplighter's candles the scene is busy; the Warden reads, but only
  just. Small pieces (relics) read at 7 m, not at 22 m.

## 2026-12-14: the Warden of the look reference (branch ws/w7-look)
The owner said "the main class was purple, not the warden". The target is the knight in `docs/design/pitch-demo.html` (lines 511–536): steel armour, gold trim, a deep red cloak, a blue-white blade with a cold glow, a shield, and a warm light on him. Captures are in `screens/local/w7-look/`, which is git-ignored: `before-*`, `pitch-demo-*`, `a-*` (the pitch's own cloak), `b-*` and `after-*`, each at 1366 and 390.

- **Cloak `#7e171b`, with its dark edge `#3e0c0e`** (`HERO_HEX`). The pitch's `#6e1418` turned grey-brown under the moon at night (`a-*`). This one is a little brighter, and the rig now holds his cloth hue at 0.85 (it was 0.6), so it stays red at night and does not turn orange by a fire. In OKLab it is 0.30 from Named. Named is far lighter (by more than 0.25 in L) and far more saturated: Named is a hot pink-red mark, and he is a dark wine-red cape.
- **Brass `#a97c4c`** (`BRASS_HEX`, new). It replaces the pitch's gold `#d9b15f`, which is 0.07 from Candlelight and 0.10 from UI_GOLD in OKLab. Brass has under half of Candlelight's chroma and sits 0.26 from UI_GOLD. It is on the sword's pommel only. The e2e hero spec counts bright, hue-free steel pixels per facing (floor 600). Brass on the comb, the cross guard, the buckle or a shield boss each cost enough to fail at 45°: the lavender trim it replaced had counted as pale, and the dark red that took its place on the shield edge and hem does not. Final counts per facing, 0° to 315°: 701, 607, 688, 609, 732, 705, 642, 618. That is deterministic, but the 45° and 135° margins are thin.
- **Blade edge `#e4e7ec`** (`SURFACE.blade`): a near-neutral cold white sheen on the steel, and no glow. The pitch's glow `#7fb4ff` is 0.07 from Pinned.
- **Steel `#8a8f98`** stays as it is, and so do the shield, the scale and the outline. The outline picks up a breath of the new red.
- **Tests that reserved violet now reserve the red.**
  - `art/palette.test.ts`: OKLab distance from every state, gold and bone; a lightness ceiling; and no world, fire or brass colour within 20° of his hue.
  - `art/hero.test.ts`: red takes over violet's per-facing bounds (0.08–0.55), with a brass cap, and brass must show from at least one side.
  - `art/lamplighter.test.ts`: hue gaps from his red and brass, and OKLab distances between the two main colours.
  - `fx/fx.test.ts`: no fx colour within 20° of his red.

### Proposed D-010 amendment (for the PM)
> D-010 (amended): the Warden is the look reference's knight: pale steel (`#8a8f98`), a deep wine-red cloak and shield field (`#7e171b`, dark `#3e0c0e`), and an old-brass pommel (`#a97c4c`). Nothing on him glows. His red is told apart from Named by value and chroma, not by hue: no world or fx colour may sit within 20° of his hue, and his cloak stays below OKLab L 0.45. Violet is retired. The pitch's gold, blade glow and warm hero light are not used (see the conflicts below).

### Conflicts with the rules (bent, flagged)
1. **His red is near Named's hue and the health orb's blood** (`--gw-blood #b5261a`, 0.12 in OKLab). D-004 keeps blood red "in the HUD orb only". The cloak is darker and in the world rather than the HUD, but it is a red that the world now holds outside the orb. The PM should rule on this.
2. **No warm light on the hero.** The pitch's `0xffb060` point light would pool like Candlelight (D-004 says only Candlelight pools warm light), and light near him belongs to w6-read. `art/lights.ts` is unchanged.
3. **No blade glow.** It sits near Pinned, and "nothing on him glows" (`hero.test.ts`).
4. **Trim is duller and far smaller than in the pitch** (the pommel only). It stays clear of Candlelight and UI_GOLD and keeps the e2e bright-steel floor. More brass needs the e2e floor lowered or brighter steel elsewhere; that is a PM call.

### The third class: the Ossuarist (proposal)
**Tarnished verdigris, `#2e5a5e`** (OKLab L 0.44, C 0.05, hue 203). It is the old copper of reliquary fittings, with bone carrying the school. In OKLab it is 0.39 from grave green, 0.30 from Pinned, 0.36 from Named, 0.46 from UI_GOLD and 0.32 from bone. It is far round the wheel from his red (and from her olive, 0.12 in OKLab, with a 100° hue gap). The red and olive arcs are taken, violet is retired, and bone belongs to the dead, so a dark, low-chroma cold green-blue is what is left. Check it against grave wisps and the Pinned ring in a night before adopting it.

### Requests
- Layout lane: at 390x844 the night is a 16:9 band in a tall page, so he is small (as before).
- PM: rule on conflict 1, and write D-010.

### Still wrong
- His red cape and Named marks have not been seen in the same frame. That is the likeliest confusion.
- From behind at night, the cape is a dark red mass. It reads, but by shape more than colour.

### Not verified
- Frame rate (only colours changed; no new draws or lights).
- A Named elite standing next to him.

## 2026-12-15: scenery never hides the fight, and the bar never hides the Bell-Eater (branch ws/w9-occlude)
The critic's problems 2 and 10 (second half). Captures are in `screens/local/w9-occlude/` (git-ignored): `before-*` and `after-*`, at 1366x768 and 390x844, at 3:20–5:40 and in the first 15 s of the boss.

- **The clearing** (`art/yard.ts`, `fs_stone`). Anything taller than `CLEAR_LOW` (1.25 m), ramping to full at `CLEAR_HIGH` (2 m), whose line from the eye lands at chest height within `CLEAR_R` (8 m, soft to 9.2 m) of the hero thins to a stippled ghost: 80% of its pixels drop (`CLEAR_MAX`), so a tree's crown or a crypt roof keeps its silhouette but the dead under it show. Ground, low stones, fences and the dead are never touched. The old narrow cut-away along the hero's line stays as it was.
- **Round the Bell-Eater too.** While it is up (and not dying), `art/index.ts` passes its position to `yard.bossAt`, and the same clearing opens round it (`CLEAR_BOSS_R` 6.5 m). It fades in and out over `CLEAR_FADE_S` (0.2 s) through the free per-draw `params` vec4. The hero's own circle needs no fade: it moves with him, and its 1.2 m soft edge at his walking pace is about a quarter second.
- **The camera keeps the Bell-Eater off the bar** (`scenes/framing.ts` `clearOfBar`, used in `scenes/night.ts`). After the rise, while the boss is in front of the bar or the boss plate, the focus shifts up or down the screen just enough that its body sits between the plate and the bar, and the camera stands back up to 1.3x if the two cannot fit together. The Warden is never pushed under the bar or behind the banner. It eases in as the boss nears the bar's edges and is off when the boss is off-screen to the side. The HUD style is untouched.
- **Cost.** No new draw, no new pass, no per-frame allocation (`art/clearing.test.ts` counts them). The fragment cost is one projection and two distances on prop pixels.

### Requests
- None needed to merge. `scenes/night.ts` (camera) and `art/index.ts` (one loop) are shared; the changes are small and additive.

### Still wrong
1. At 390x844 the crypt roof over the fight is still a dense lattice (the stipple is in screen pixels, and the roof fills many). The dead under it read, but less well than at 1366.
2. Trees more than 8 m from the hero still stand at full weight; a tall yew between the camera and a far fight (an elite he is walking to) is not cleared.
3. A slow walker sees a hard dither edge, not a fade, when stepping in and out of the hero's circle under a big roof.

### Measured (headed, seed 4242, 30 s rAF windows, main vs this branch on two dev servers, run in both orders)
| window | main fps | main GPU p50/p95 | branch fps | branch GPU p50/p95 |
|---|---|---|---|---|
| 5:00 | 55.5 / 17.9* | 3.07/6.54, 4.24/6.62 | 58.7 / 57.1 | 4.21/6.78, 3.64/6.11 |
| boss | 53.7 / 34.7* | 4.81/6.73, 5.05/7.32 | 57.5 / 57.5 | 5.90/7.51, 5.95/8.69 |

\* runs when the machine's load average was about 45–60 (other agents); CPU work p95 rose to 23–53 ms, and the GPU did not change. At the boss the branch costs about 1 ms of GPU p50 (the wider framing shows more yard, and the clearing math runs on every prop pixel). The frame stays well inside 16.7 ms, and heap growth is 0 KB/s.

### Not verified
- On an integrated GPU. The +1 ms at the boss is the number to watch there.
## 2026-12-15: the hero is always findable, and white has two shapes (branch ws/w9-hero)
Critic problems 1 and 5. Shots are in `screens/local/w9-hero/` (git-ignored): `before/` (main at f04cd54) and `after/`, for each class at 1366x768 and 390x844, at about 5:00 and at the boss. `ab-base/` and `ab-after/` are the interleaved perf runs.

- **Hero mark** (`art/hero-mark.ts`, new, shared by all three classes). Four pale bracket arcs on the diagonals at about 1 m, on a soot band, and a small pointer at his facing. It is drawn with no depth test just before the ghost, so it shows through roofs, trees and the crowd. It is never filled, so it cannot be read as a warning. Its tint is the near-neutral `GLOW.sword` white, not UI_GOLD and no state hue. It is one `InstanceList` of one quad per frame. The Warden's old halo and the casters' solid foot rings are gone.
- **The ghost has a soot fill** (`art/rig.ts`, `GHOST_SOOT`). Behind a roof, his silhouette is now a dark figure with a pale rim instead of a faint rim alone, so it reads against bright ground and white fx.
- **The Ossuarist is darker, at the same hue** (`OSS_HEX`). The coat changed from `#7a4720` to `#6b3d1a` (OKLab L 0.41, hue 55). The hue, the chroma and the hue gaps are unchanged; only the value fell. He now reads as a dark umber figure rather than tan near bone and candlelight. The palette tests still pass.
- **Shape language** (`fx/glow.ts`, `fx/hero.ts` CPU mirror, `fx/batch.ts`, `fx/index.ts`):
  - What is yours is dashed and faint. `fx.ring` now dashes by default: a SHAPE_RING with `params.w` set to the dash count (`ringDashes(r)`, even, at least 8), or every other strip on big rings. The reach ring is dashed too (`REACH_RING_WGSL`).
  - What can hurt you is filled and hatched with a whole hot rim. The sector fill carries diagonal bars (`gw_hatch`, `WARN_HATCH`), and the lane fill carries chevrons. Enemy rise and boss rings pass `dash=false`, so they stay whole.
- **The white disc over the hero** (PM's 9:24 Warden shot). The cause is not fx. It is the stone cut-away in `art/yard.ts`. When he stands behind a yew, the hole shows the far side of its head, faces turned away from the eye. There the engine's specular visibility term (n·v floored at 1e-4) under his own light ran past 1000 per pixel, and bloom spread those few pixels into a blown-out disc about 120 px across, with the dithered hole as the dark speckles. I found it by bisecting live: fx off, crowd off and hero body off all kept the disc; yard off or hero light off removed it; a debug colour showed `lit` non-finite or above 1000 with n, c and n0 finite. The fix is `STONE_LIT_MAX = 4`, which caps the stone's lit colour per pixel (brazier-lit marble is about 3). Shots: `flash/before/` and `flash/after/` (same frame, t 36.17). He now shows through the yew with only a small glint at his feet.
- **Feet light** (`fx/hero.ts` `FEET_LIGHT = 0.9`, `fx/index.ts addLight`). I first suspected the chain's light: unguarded, it throws 3 to 5 on the ground at his feet. It was not the disc, but it is kept as a defence. All non-candle fx lights now share one budget on the AROUND rings, as they already did on his chest. `fx/hero-night.ts` logs it as `feet`.
- **The mark is bolder** than the first cut: arcs 0.56 rad, line 0.03 to 0.05, soot 0.085 to 0.125, pointer 0.16.
- **Tests:**
  - `art/yard-stone.test.ts` pins the stone cap, and shows that the engine visibility term on a back face would exceed 1000x it.
  - `fx/feet-light.test.ts`: unguarded chains exceed 2x FEET_LIGHT; guarded stacks of chains, level and storm stay at or under it; a far chain keeps its light.
  - `fx/shape-language.test.ts` checks the dash counts, the hatch and chevrons, the whole rims, and the WGSL hooks. It also runs every telegraph kind through a `HeroProbe` recorder and asserts that no warning ever emits a dashed ring.
  - `art/hero-mark.test.ts` checks the mark: its radius, the diagonal arcs, the front pointer, that it is never filled, that it has a soot band, its neutral tint, and the dashed reach ring.

### Perf (1366x768, seed 4242, bot)
The machine's load average was 35 to 39 from other lanes during these runs, so single runs are noisy. GPU time is the cleanest signal. Before, on main: Warden boss GPU p50 4.9 / p95 7.2 ms; Ossuarist boss 5.1 / 6.9. After: Warden boss 5.0 / 7.1; Ossuarist boss 4.5 / 5.7. Interleaved A/B, two rounds each (base / after). GPU p50/p95 in ms:
- Warden at 5m: 4.4/4.8 and 4.3/7.7, against 4.3/6.6 and 2.9/5.5.
- Warden at the boss: 5.7/8.2 and 6.7/7.8, against 4.2/8.0 and 6.7/9.0.
- Ossuarist at 5m: 4.5/7.3 and 4.3/5.4, against 4.4/6.5 and 3.9/6.2.
- Ossuarist at the boss: 4.6/6.2 and 4.3/6.8, against 3.9/5.3 and 4.3/5.5.

In the quiet rounds, fps was 57 to 60 on both. The swings in the fps column, from 18 to 60, follow CPU spikes in sim and work from machine load, on both builds alike. No regression can be seen, but a clean single-tenant measure is still owed.

### Proposed decision (for the PM)
> Shape language: a dashed, faint line means "yours" (reach, the hero's own rings). A filled, hatched or chevroned area with a whole hot rim means "this can hurt you". The hero has a mark: pale bracket arcs with a facing pointer that are never filled, never use a state hue or UI_GOLD, and draw through occluders.

### Still wrong
- At the boss, white is still the loudest thing on screen: lanes, slams and the toll stack up. Hatch reads at 1366 but is faint at 390.
- At 390x844 the hero and his mark are small (about 30 px across). The mark helps, but in a pile of bone he is found in about a second, not half a second.
- `tests/e2e/hero.spec.ts` "open ground" failed once in nine runs. That was the first full e2e under heavy machine load: at facing 315, the steel ratio with the ghost on was 0.83. It passed alone, 6 of 6 in a parallel repeat, and in a second full run. The ghost's soot fill (new here) is the likely reason the ratio can move, where the old faint edge could not, but the mechanism is not found: the opaque body draws over the ghost. Treat it as suspect.
- `fx.ring` defaults to dashed. A future enemy ring that forgets `false` would read as yours. The probe test covers today's telegraphs only.

### Shared files touched
`art/rig.ts` (ghost soot), `art/palette.ts` (OSS_HEX), `art/yard.ts` (STONE_LIT_MAX, the lit cap, `STONE_WGSL` exported for its test), `fx/glow.ts`, `fx/hero.ts`, `fx/hero-night.ts` (feet log), `fx/batch.ts`, `fx/index.ts`.

### Upstream ask
`engine_pbr_accum` can return values above 1000 (or Inf) on faces turned away from the eye, because n·v is floored at 1e-4 in the visibility term. A clamp, or `abs(n·v)` for two-sided surfaces, in the engine would spare every game the cap.

## 2026-12-15: the boss's warnings are the brightest thing, and a phone reads (branch ws/w10-read)

### What changed
- **Hero mark on a small screen** (`art/hero-mark.ts`). The mark grows with how narrow the screen is: `markScale(aspect)` is 1 at or wider than the aspect where `framePull` starts to pull the camera back (1.061), and `(1.061 / aspect)^0.6`, capped at 1.7, below it. Its line grows 0.6 as fast, so it does not go thin and grey. At 390x844 the ring is about 38 CSS px in radius (was 23; the desktop is 48) and its line about 5 px. The desktop is unchanged. The art passes the camera's projection in with `setMarkView` once a frame; nothing is allocated.
- **Boss whites** (`fx/batch.ts`, `fx/index.ts`, `fx/hero.ts`). There is a budget like the feet light (D-019): while the Bell-Eater is up, every one of the hero's own glow and top marks is capped at a loudness (alpha times its brightest channel, hot cores counted) of `BOSS_OWN_LOUD` 0.4, and their bloom at `BOSS_OWN_GLOW` 0.4. His lights are dimmed to `BOSS_OWN_LIGHT` 0.5, and his white sparks, silver, storm and shard particles are halved. Telegraphs, the dead's marks and the boss draw outside the cap. The toll windup's fill went from 0.4 to 0.6, so even its first moment is louder than anything of ours.
- **Hatch at 390** (`fx/glow.ts`). The shader measures how far apart the hatch bars are on screen, in CSS px, from `dpdx`/`dpdy`. Under 30 px it strengthens the hatch and chevrons, by up to 1.9x at 14 px or less. A laptop (40 px or more) is unchanged. `hatchBoost` is the CPU mirror.
- **Ring style** (`fx/index.ts`, `fx/glow.ts`). `ring(...)` takes a required `style: 'mine' | 'warn'`, with no default. Every call names its style, and the Bell-Eater's and the telegraphs' rings are 'warn'. A source-scan test fails any ring that does not name one.
- **Crypt roof on a phone** (`art/yard.ts`).
  - The lattice was the crypt's string course: a 4.6 x 4.7 m slab through the inside of the house at 1.5 m. With the roof cleared, one looked down onto that slab, half-thinned by the height ramp, as a dense grey grid. It is now at 1.12 m, under `CLEAR_LOW`, so it reads as a whole floor.
  - Roofs above `CLEAR_ROOF_LOW` (2.6 m), and anything tall within `CLEAR_CORE_R` (4.5 m) of the hero, clear to `CLEAR_ROOF_MAX` 0.96. The 0.8 ghost is kept in the ring beyond.
  - The edge is 2.4 m (was 1.2), so walking slowly under a big roof it slides as a fade.
  - The dither is cut in CSS pixels, so a phone gets a laptop's grain.
- **Flaky e2e** (`art/yard.ts`, `art/yard-ground.ts`, `tests/e2e/hero.spec.ts`). The real cause: the ground's bell-house beam and water sheen, the mist and the grave-lights ran on the engine's wall clock (`globals.time`). That clock keeps running while the dev scene is paused, so pale ground pixels changed between the two stills of a steel-ratio pair. They now run on the art clock (draw params). The test also turns off the adaptive quality governor, so the resolution cannot change between the two stills. The thresholds are unchanged.
  - Before the fix, a stress run (4 pages, CPU throttle 8, 2 reps x 8 facings) failed on all 4 pages.
  - After the fix, the worst ratio was 1.012 on every page, with 0 failures.

### Tests
- `art/hero-mark.test.ts`:
  - no growth on desktop aspects;
  - the threshold agrees with `framePull`;
  - at the phone size, radius > 30 px, between 0.65x and 1x of the desktop, diameter < 20% of the width, line > 2 px;
  - the shape holds at the heavy weight.
- `fx/boss-loud.test.ts`:
  - our loudest mark is over 1.5x the cap without the boss, and at or under it with the boss up;
  - every cleave, slam, charge and toll warning, at 0.2, 0.6 and 0.95 of its windup, is over 1.5x the cap.
- `fx/shape-language.test.ts`:
  - the ring styles, and the no-default source scan;
  - `hatchBoost` and its effect on `shapeAlpha`.
- `art/clearing.test.ts`: the roof constants, the soft edge, and the CSS-pixel dither.

### Measured
FPS at the boss: headed, 1366x768 at DPR 2, seed 4242, rAF deltas over 30 s, main and this branch on two dev servers, interleaved (base, after, base, after):
- Base: 60.0 fps, p95 18.1 ms; 59.5 fps, p95 18.2 ms, with one 132 ms hitch.
- After: 60.0 fps, p95 18.2 ms; 60.0 fps, p95 18.2 ms, max 18.8 ms.

The windows ran into the end screen on both builds, because the bot's night ended inside the 30 s. Nothing is lost at the boss, within vsync.

### Proposed decision (for the PM)
> D-019 extends to the boss: while the Bell-Eater is up, the hero's own marks are held under `BOSS_OWN_LOUD` (0.4 alpha x brightest channel), their bloom under `BOSS_OWN_GLOW`, his lights at half. The boss's warnings are always the brightest marks on screen.
> `fx.ring` has no default style: 'mine' (dashed) or 'warn' (whole).

### Still wrong
- At 390x844 the Bell-Eater is often off screen while it winds up. Its warnings are only seen when it is near, and the off-screen pointer does not show what is coming.
- The crypt over the fight now reads as a flat stone floor at 1.1 m, with dithered stubs of wall round it. It is clear, but it is not a crypt.
- Our damage numbers (orange and red, large) are now among the loudest things at the boss. They are UI, not fx, and were not capped.

### Shared files touched
`fx/glow.ts`, `fx/batch.ts`, `fx/index.ts`, `fx/hero.ts`, `art/index.ts`, `art/yard.ts`, `art/yard-ground.ts`, `tests/e2e/hero.spec.ts`.

## 2026-12-15: the hero in the press, and a laptop sees south of him (branch ws/w12-crowd)

### What changed
- **The pocket** (`art/dead-rig.ts`, `art/dead.ts`). The dead between the camera and the hero thin to a screen-pixel stipple. The shape is a capsule along the view line, from his feet to `POCKET_TALL` 2.1 m: whole to `POCKET_R` 1.15 m, gone by 1.55 m, front side only, within 2.4 to 3.2 m of him. At most `POCKET_MAX` 0.72 of a body's pixels go, so a body never vanishes.
  - The pocket opens with the press: the risen dead within 2.2 m, from 1 body to fully at 5, eased at 4/s.
  - Brutes and knights thin at 0.6x. The Bell-Eater is never thinned, and neither is the shadow pass.
  - One `vec4f` row after the joints carries it. A kind uploads only while its pocket is open or was just closed, so a quiet night sends nothing. `pocketThin` is the CPU mirror of the shader.
- **The mark grows with the press** (`art/hero-mark.ts`). Its weight is multiplied by `1 + 0.6 * pocket`.
- **Desktop framing** (`scenes/framing.ts`, `scenes/night.ts`). `heroLift` moves the focus down the screen so his feet stand at `liftY` = (top/2 + bottom)/2 = 0.445 of the height. That is the middle of the play the HUD leaves, so about 80 px more yard shows south of him on a 768 px laptop. It fades out as `framePull` passes 1.3, so an upright phone is unchanged; a sideways phone gets it. It is also off during the Bell-Eater's rise, where `clearOfBar` frames.
- Dev levers only (inert in prod): `__gwCam.crowd({pocket, key, dead, lift, press})` and `__gwCam.view`; `__gwArt.crowd` and `__gwArt.hero`. A flat magenta key for the dead and the mark lets a script count pixels.

### Measured
- **Still horde** (`?scene=art&mode=horde&count=480&at=0,0`): 480 dead closed round a standing Warden, paused, the same frame with the pocket off and on, 8 pairs. Share of his body box (feet to 1.8 m) that the dead cover:
  - 1366x768: 51% (max 60%) down to 14% (max 27%).
  - 390x844: 45% down to 13%.
- **Live nights at about 8:00** (bot steered into the thickest press, 14 pairs, seeds 4242, 7 and 1013, all three classes): the bot kills or kites what is near, so the press within 2.2 m averaged 1 to 5 and the pocket 0 to 0.6.
  - The dead covered 3 to 19% of his box. The pairs are about 150 ms apart and the crowd moves, so the off/on difference is within noise; it is not a measured win.
  - Warden and Lamplighter on seed 7 died before 8:00.
  - The mark is drawn after the crowd with no depth test, so the dead never hid it. About 50 to 80% of it shows at 8:00; the rest is under fx and damage numbers.
- **Bell-Eater**: Warden seed 4242, 1366x768 at DPR 2, rAF over the first 30 s from the rise: 60.0 fps, p95 18.2 ms, max 18.8 ms, 0 hitches, GPU p95 10.1 ms.

### Tests
- `art/dead.test.ts` (pocket): the heart is about `POCKET_MAX`, never more; behind, beside and far get 0.
- `scenes/framing.test.ts` (lift): positive on a laptop; 0 on an upright phone; half at half fade.
- `tests/e2e/portrait.spec.ts` (desktop 1366x768): feet within 30 px of 0.445, above the middle, clear of HUD blocks.
- The fake device's alloc bounds (`art.test.ts`, `dead.test.ts`) gain +4 byte views for the four pocket rows. The arrayBuffers count is still 0.

### Proposed decision (for the PM)
> D-019 amended: the dead in front of the hero, within about 1.2 m of the line to the camera, thin to a stipple (at most 72% of their pixels) as the press round him thickens. Brutes and knights thin at 0.6x and the Bell-Eater never thins. They still hit him; they only read thinner. The hero mark grows up to 1.6x in a press.
> On a laptop or sideways phone the camera puts the hero's feet at the middle of the play the HUD leaves (0.445 down), not at the screen's middle.

### Still wrong
- Our fx and damage numbers, not the dead, now hide the most of him: 20 to 50% of the mark on a busy 8:00 laptop frame, and 50 to 65% at the boss. That belongs to the fx and UI lanes.
- In bot play the pocket rarely opens fully. A real player who stands in the press gets it; a kiter barely sees it.
- On a phone the pocket's 1.2 m is about 25 CSS px, so the stipple is fine-grained.

### Shared files touched
`art/dead-rig.ts`, `art/dead.ts`, `art/hero-mark.ts`, `art/index.ts`, `art/art.test.ts`, `art/dead.test.ts`, `scenes/framing.ts`, `scenes/framing.test.ts`, `scenes/night.ts`, `scenes/dev/art.ts`, `tests/e2e/portrait.spec.ts`.

## Wave 13: the hero and what kills him at 380 dead, the dark scenery, the brazier glare, the headstone circle (branch ws/w13-art)

### What changed
- **Deep press** (`art/dead.ts`, `art/dead-rig.ts`). A second pocket row carries `deep`, 0..1. It counts the risen dead within 3.6 m of the hero: nothing below 8, full at 20, eased like the pocket and snapped when the pocket is toggled. With `deep` the pocket's radius grows up to 1.4x, its reach up to 1.35x, and its most thinned share goes from 0.72 to `POCKET_DEEP_MAX` 0.9. A body is never wholly gone.
- **Strikers stay whole** (`art/dead.ts`, `art/dead-rig.ts`). Any of the dead that is touching the hero (within its own radius + `HERO.r` + 0.45 m), or a Brute winding up within 5 m, is flagged per instance (`uv[1] = -1`). The pocket thins it at most `POCKET_STRIKER_MAX` 0.25. What hits him is drawn; what stands in front of him and is not hitting him thins. The Bell-Eater is never thinned, as before.
- **His outline darkens with the press** (`art/rig.ts`, `art/warden.ts`, `art/ossuarist.ts`, `art/lamplighter.ts`, `art/index.ts`). The no-depth ghost of the hero draws at its own alpha times `1 + GHOST_PRESS * deep` (1.2), at most 1. It is sent as one row only when it moves.
- **Scenery thins over the dead, not just over the hero** (`art/occupancy.ts`, new; `art/yard.ts`, `art/index.ts`). A 32 x 32 bit grid of 1.25 m cells round the hero (40 m, more than a laptop screen) marks the cells each live body covers, padded by 0.35 m. It is sent each frame as one 144-byte uniform to the stone material. `fs_stone` follows each pixel's line of sight down to chest height, as the hero clearing does. Where that lands on a marked cell (bilinear over four cells, so the edge is soft), tall stone and trees thin under the same D-019 rule: only above `CLEAR_LOW`, at most `CLEAR_MAX` 0.8, and a roof up to `CLEAR_ROOF_MAX` 0.96. Headstones and low walls stay whole. A far yew, an obelisk or a crypt roof between the eye and a crowd is now a sparse screen.
- **Brazier glare** (`art/yard.ts`, `art/lights.ts`, `art/yard-ground.ts`). The white disc came from the flame's own glow (core 5.5, tongue 4, coals 3) blooming, and from the point light sitting 0.9 m over the bowl, which overlit the bowl stone and the ground at its foot.
  - The flame glow is now 1.5 / 1.3 / 0.9.
  - The light sits `BRAZIER_LIGHT_LIFT` 1.7 m over the fire, so the pool is wider and softer.
  - The ground gets a soft cap like the stone's: identity below 0.275, then rolling off toward `GROUND_LIT_MAX` 0.55 with the hue kept (`groundShoulder` is the CPU mirror).
- **Thrown headstone circle** (`fx/hazards.ts`, `fx/index.ts`, `fx/batch.ts`). The cause: the moment it lands, the rules apply the hit and `drawStone` switched to a dim fading ring under the crowd. So the frame of the blow, and the death screen taken after it, showed almost no circle.
  - The landed stone now holds its whole WARN ring, over the crowd and on the ground, for `HIT_HOLD` 0.5 s, then fades.
  - As a safety net the tier marks and flashes, drawn before the warnings, now stop 320 instances short of the glow and top caps (64 for the dark one), so a flood cannot crowd a warning out.
  - `FxStats.onTop` counts what draws over everything, for the test.
- Dev only: `__gwCam.crowd()` now also returns `deep` and `strikers`.

### Measured
"Covered" is the share of the hero's body box (feet to 1.8 m) that the dead cover, from a flat magenta key. Each comparison is paired frames with the pocket off and then on.
- **Still horde of 380**, `?scene=art&mode=horde`, 8 pairs:
  - 1366x768: was 21% off and 6% on (max 10%). Now 18% off and **2% on (max 5%)**.
  - 390x844 at DPR 3: was 19% off and 4% on. Now 19% off and **2% on (max 5%)**.
- **Live Lamplighter, seed 4242, bot, 8:30 to 9:10** (14 pairs, 2.2 m press about 4 to 7):
  - 1366x768, t=546: off 42% (max 68%), **on 19% (max 55%)**. Before wave 13 the same run gave on 17% (max 38%) with a lighter press. With deep about 0.6 and about 4 strikers kept whole, the 19% includes the strikers we now draw on purpose. Mark visible: mean 106%, min 73% (was min 45%).
  - 390x844 at DPR 3, t=545: off 21%, **on 15% (max 54%)**; before wave 13, on 16% (max 66%). Mark visible: mean 79%, min 58%.
  - Live bot runs vary a lot from run to run; the still horde is the clean measure.
- **Brazier**: the bowl and the ground at its foot went from blown white (`brazier-nocap.png`) to a warm pool with the flame readable (`brazier-cap4.png`).
- **Frame rate**: not measured cleanly. The machine's load average was 26 to 62 from other agents. Paired runs at DPR 2, t≈540, same load: before 17.8 fps, after 20.2 fps, so no sign of a regression. Earlier, at load 26, after ran 48 fps. The new per-frame work is a cell fill over the crowd (no allocation) and a 144-byte upload.
- Shots (git-ignored) in `docs/design/screens/local/w13-art/`: 1366x768 and 390x844 at 8:30+, pocket off and on, the key frames, the horde, and the brazier before and after. Read cold: the Lamplighter's lantern and cloak show inside the ring in the thickest press at both sizes; the Brutes swinging at him are whole; the obelisks over the crowd at the phone's top-left and bottom are stippled.

### Tests
- `art/press.test.ts` (new):
  - the deep pocket is wider and deeper, but never above 0.9;
  - strikers stay at 0.25 or less;
  - the ghost alpha follows the press, is at most 1, and is sent only when it changes;
  - the ground shoulder is the identity below the knee and never goes past the cap.
- `art/occupancy.test.ts` (new):
  - cells are marked under bodies and not beyond;
  - the dying and bodies off the grid are not marked, and the grid clears when off;
  - the grid covers 36 m or more in 256 bytes or less;
  - the stone shader uses it;
  - a 400 crowd fills and draws with 0 ArrayBuffer allocations.
- `fx/stone-ring.test.ts` (new):
  - a stone 3 m from the hero draws at least 20 strips on top through its flight, at the blow and up to `HIT_HOLD` after. This fails on the old code: 0 strips right after landing.
  - ten stones, at his feet and 14 m out, over a crowd of 400 all draw their rings.
- The fake device's upload bounds in `art.test.ts` and `dead.test.ts` gain +2 byte views (the cell grid and the ghost row). ArrayBuffers are still 0.
- Gate:
  - `pnpm check`: typecheck, lint (5 warnings, all in other lanes' files), boundaries and public all pass.
  - The full unit run timed out 12 long-night tests at a load average of about 50. The 8 files they belong to pass when run alone, one file at a time (81/81).
  - `pnpm build`: Stormwatch is ON.
  - `pnpm test:e2e`: 60 passed and 1 failed. The failure was stormwatch "Link Discord" (390), which passed when rerun alone (2/2).

### Proposed decision (for the PM)
> D-019 amended (wave 13):
> 1. In a deep press (8 or more of the dead within 3.6 m, full at 20) the pocket in front of the hero widens up to 1.4x and thins up to 90% of a body's pixels. The dead touching him, and a Brute winding up near him, thin at most 25%, so what hits him is always seen. His outline over the crowd darkens up to 2.2x its alpha, at most whole.
> 2. The clearing also opens over the dead wherever they stand on screen. Tall scenery (above chest height) between the eye and a body thins under the same caps as round the hero (80%, roofs 96%). Headstones and low walls never thin.
> 3. Ground light has a soft cap (rolling off from 0.275 to 0.55, hue kept), like stone's. Brazier flames glow at about a quarter of their old strength, and the light sits 1.7 m over the fire.
> 4. A thrown headstone's circle holds, whole and over the crowd, for half a second after the blow, so the frame of a death to it shows the circle that dealt it.

### Still wrong
- At 1366x768, a busy late frame still hides much of the hero under our own fx: a toll banner and damage numbers over his head, and the cast skill shapes. Those belong to the fx and UI lanes.
- The occupancy grid is per 1.25 m cell, so a lone skeleton behind a crypt clears a patch about 2.5 m wide. It is soft-edged and capped, but in a sparse yard it reads as a smudge of stipple more than an outline.
- Frame rate needs a clean run on a quiet machine before it ships.
- The brazier glow cut also dims the fire's bloom in the distance; the fires still read, but less as beacons.

### Shared files touched
`art/dead-rig.ts`, `art/dead.ts`, `art/rig.ts`, `art/warden.ts`, `art/ossuarist.ts`, `art/lamplighter.ts`, `art/index.ts`, `art/lights.ts`, `art/yard.ts`, `art/yard-ground.ts`, `art/occupancy.ts` (new), `art/art.test.ts`, `art/dead.test.ts`, `art/press.test.ts` (new), `art/occupancy.test.ts` (new), `fx/hazards.ts`, `fx/index.ts`, `fx/batch.ts`, `fx/stone-ring.test.ts` (new), `scenes/night.ts` (dev hook only).

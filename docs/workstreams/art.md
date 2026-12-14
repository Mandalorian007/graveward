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

### Round 2 (2026-12-14)

Merged `main` into the branch first (fx lane: no Pinned ground rings).

- **Brute** rebuilt: flesh trunk, dark hump, pale belly, shoulders and fists, and a big tusked skull with a brow in place of the sack. It now has a head and a face from the game camera.
- **Named** is a crimson stain that keeps the skull's planes (sockets, jaw, crown) with a thin rim and burning eyes, not a flat fill. **Grave** on the chest is veins with a faint under-glow on every kind. **Candlelight** lights only up-facing planes of head and shoulders.
- **Rim**: per-kind `rim` raised (shambler 0.2, brute 0.3); checked in the 400 horde.
- **Rise / hit / death** checked frame by frame with a new dev param `&act=rise|hit|die` on the art horde scene (slow motion x0.12, fired by `globalThis.__actGo = true`). Fixes: small kinds fall back before they turn to ash; a hit now leans the body back harder and shoves it half a step; the Bell-Eater rears to 1.4x its size with the bell blazing in the middle of its rise, then drops to its knuckles.
- Open: under the low orbit camera the front of a body facing away from the moon is near black (the game camera does not show this); the Bell-Eater's rear is about a sixth of the screen height, larger would need the scene camera, not mine; frame rate still not measured on a quiet machine.

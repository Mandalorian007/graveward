# Art direction

One cold night in a walled graveyard under a full moon. The world is grey: stone, earth, bone
and iron, lit well enough to read as a place. Three things in it have colour, and nothing else
does:

- the four state colours (fx lane) and pale gold (UI only), which the world never borrows;
- the brazier fires, a deep red-orange;
- the Warden's violet cloak and standard, so the player can always find him.

The code is in `games/graveward/art/`. Look at it in the dev scene:
`/?scene=art` (`mode=horde|empty|kind`, `cam=game|orbit`, `layers=<mask>`, `at=x,z` to stand the
Warden somewhere, keys listed on screen).

## Palette (`art/palette.ts`)

- **Surfaces** (`SURFACE`) are near-greys: cold for stone and iron, a touch warm for earth and
  bone. The ground is a mid grey so that dark bodies stand off it.
- **Lights and glows** (`GLOW_HEX`) are pale and near-grey too: moon `#b4b8c0`, sky fill
  `#64666a`, fog `#202123`, the Warden's sword `#e9ecf5`, dead eyes, grave-light, the hit
  flash `#7b7b81` and the dissolve ash. The moon and sky are kept almost neutral on purpose: a
  slightly blue fill turns every shadow and every dark iron surface navy, which reads as
  Pinned.
- **Fire** (`FIRE_HEX`): `#ff2e0e` and `#ff4216`, hue about 8° and 11°, well below
  candlelight's 30°.
- **The Warden** (`HERO_HEX`): cloak `#8f52c4` (violet, about 270°) and a duller lining. No
  enemy and no prop uses violet.
- **Reserved hues** are never used by art:

  | Reserved for | Hue |
  |---|---|
  | Fresh graves | 160 |
  | Pinned | 220 |
  | Candlelight | 30 |
  | Named | 340 |
  | Pale gold `UI_GOLD` | UI only |

  `palette.test.ts` enforces all of this:
  - every surface, light and glow has chroma ≤ 0.13 and, above a dark value, saturation ≤ 0.22
    (the state colours sit at three times that chroma or more);
  - the cloak stays at least 45° from every state hue and from the UI gold;
  - the fire is at least 18° redder than candlelight and 18° from every state hue;
  - no art colour equals a state colour or the UI gold.

## Light plan (`art/lights.ts`, `art/index.ts`)

`art.draw` sets `frame.lights` to its own `Lights` and fills the point lights.

- **Moon (the sun).** Low in the north-west: direction (0.62, −0.74, 0.4), colour moon × 1.15.
  It does the modelling and rakes long shadows across the yard. It casts a 2048² shadow over a
  34 m box centred on the camera.
- **Ambient.** Sky × 0.8, kept down so the moon's shadows are dark. Bodies carry a rim light
  and a darkening toward the feet in the rig shader, so they still stand off dark ground.
- **Fog.** Linear from 26 m to 78 m, density 0.85. The camera sits 22 m from the hero, so the
  ground he stands on stays clear and the far wall, trees and crypt step back into the haze.
- **Dawn (`setDawn`).** When the Bell-Eater has risen and is gone, or `tier` is 1 or more, the
  night turns to first light over a few seconds: the moon's light sinks, a cold pale light
  comes in low from the east (the shadows swing round), the fill and haze come up grey and the
  fires pale to a third. While the Bell-Eater stands the sky only begins to grey (0.12).
- **Post (`NIGHT_POST`).** `createWorldArt` lays this patch over the shell's post stack:
  - It turns off the engine preset's god rays, which drew a disc over the crypt.
  - It thins the floor mist to a cold band at the bottom of the screen (density 0.22).
  - It sets exposure to 1.12, contrast to 1.1 and saturation to 0.9.
  - It deepens the vignette to 0.7, so the corners fall away and the eye stays in the middle.
  - Bloom and ACES stay as the shell sets them.
- **Bloom is for true glow only.** A body's lit colour is capped below the bloom threshold in
  the rig shader. Only eyes, the knight's visor and blade line, the bell, the Warden's sword
  and the fires write emissive. The hit flash is a colour (the body turns paler for a blink: 0.6
  for the common dead, 0.3 for the great ones), so a crowd struck at once never whites out.

### Point lights (16 at most, the engine limit)

| Count | Owner | What |
|---|---|---|
| 5 | art | brazier fires: red-orange (`brazierLight`, paler than the flame), radius 8.5, a pool on the ground and on the dead who cross it, uneven flicker |
| 1 | art | the Warden's light: moon-silver, steady, radius 4.6, on light layer 2 (`HERO_LAYER`) |
| 2 | art | grave-light on the nearest Grave Knight and on the Bell-Eater: pale, no hue; it flares four-fold while one climbs out, and beats faster when the Bell-Eater is enraged |
| 2 | spare | held back |
| 6 | fx | skill flashes; fx pushes them after `art.draw` |

The Warden's light reaches only him and the ground (both carry layer 2). The dead stay in
moonlight, so he is the brightest figure and stands in a pale pool, and a crowd at his feet
does not white out. Lights with the default layers still reach everything.

## The yard (`art/yard.ts`)

All the yard draws in 5 draw calls.

- **Ground.** One plane shaded in WGSL, sharp at any zoom. The broad terms (earth and turf
  patches, moss, the path mask, and dark dug earth round every grave, tree, brazier and the
  crypt) are baked once at startup into a 512² texture (`bakeGround`); the shader takes one
  sample of it, one noise for the grain, and works out cobbles only where there is a path:
  - earth, turf and moss in broad soft patches;
  - cobbled paths from the dais to the gate, the crypt, the ringed cross and the south
    brazier, joined by a ring walk inside the wall, so any path leads to a landmark;
  - a ringed flagstone dais at the centre, where the Warden starts;
  - darker wild ground outside the wall.
- **Stone.** One merged mesh, cast once:
  - the crypt, trees, the obelisk and the ringed cross at exactly the `YARD_OBSTACLES` spots;
  - a low wall with pale coping and piers on the `ARENA_RADIUS` circle, and the gate pillars;
  - seeded headstones (slabs, crosses, small obelisks), each with a heaped grave mound, dark earth with one flank lit by the moon. They stay
    1.6 m clear of every obstacle and off the paths, grow sparse toward the centre, and face
    the camera's quarter with a little lean;
  - grass tufts.
- **Iron.** One merged mesh: railings on the wall, a half-open gate at −45° (the far top of
  the screen), and the brazier stands.
- **Fire.** One `InstanceList`: three flickering tongues and a bed of coals per brazier,
  emissive, so bloom does the glow.
- **Mist.** A few additive cards drifting just above the ground.

## Silhouettes (`art/bodies.ts`, `art/rig.ts`)

Every body is one merged mesh with a small joint table, posed in the vertex shader. A crowd
is one `InstanceList` per kind, keyed by enemy id. Per instance it carries the walk phase, the
gait, the dissolve, the reach toward the hero, the seed and the hit flash.

Each kind is told apart by shape and value first, at 30 px tall:

| Kind | Height | Reads as |
|---|---|---|
| Shambler | 1.7 m | small and hunched: a big pale skull on a dark wrapped body, arms forward |
| Wraith | 2.3 m | a smooth mid-grey cone with a pointed hood and a black face; no legs; it floats |
| Brute | 2.5 m | wide and round: big tan shoulders, a small bare skull sunk between them, a long maul |
| Grave Knight | 3.1 m | tall and near black: broad pale horns, a torn cloth cape, a greatsword carried upright with a line of grave-light down it, the tallest thing in a crowd |
| Bell-Eater | 4.5 m | huge and bone-pale: a dark hump with a ridge of spikes, thick ribs, long arms on the ground, torn shroud rags, a bell glowing inside |
| Warden | 2.2 m | a round steel helm with a violet crest, two broad pauldrons, a violet cloak that trails and ripples as he walks, a round shield with a violet centre on the left arm, a bright blade in the right, and a slim violet standard that tops out near 3.6 m, above the heads of the crowd |

`KIND_HEIGHT`, `KIND_RADIUS`, `WARDEN_HEIGHT` and `WARDEN_RADIUS` are exported from
`art/index.ts` for fx (marks above heads, rings at feet).

How the dead move through their states:

- **Rising (phase 0).** Times come from the rules (`KIND_STATS`): 0.8, 0.6 and 1.1 s for the
  common dead, who climb out pitched forward with their arms reaching.
  - The Grave Knight takes 2.0 s: the lit blade stands out of the earth first, he hauls
    himself out bent over it, then straightens with it on his shoulder.
  - The Bell-Eater takes 3.0 s: horns and claws break the ground and hold, it drags the hump
    up bent double, then rears past its full height and settles. Its grave-light flares.
- **Hit (`hitT`).** The body turns paler for a blink. No bloom.
- **Hurt (`hp01`).** They get slightly darker and more worn.
- **Dying (phase 2).** A noise dissolve with an ash edge over the rules' die time. The great
  ones go to their knees first.
- **Rage (`bossPhase` 2).** The Bell-Eater changes outline, not colour: it rears off its
  knuckles, throws its head back and its arms wide, stamps and sways on the spot, the bell
  swings hard, and the cracks in the bell and along its spine split open and burn with pale
  grave-light. The blend takes about a second.

No two of the dead are alike: each is up to 8% taller or shorter, 7% broader or thinner and 15%
lighter or darker than the next, by id, so a press reads as bodies.

The Warden's own signals: while `untouchableT` runs, a pale silver shell (the sword's colour,
no state hue) sits on his outline; when hurt, his edge flashes pale and his colours stay.

Rig conventions (`art/rig.ts`): vertex `uv.x` is the joint; `uv.y` above 0 is glow, 10 or more
glows only with the instance's charge (`uvRect.y`), below 0 is cloth weight (trails behind,
lifts and ripples with the gait). Cloth is built with `sheet` and `Parts.cloth` in `geo.ts`.

The dead never wear a state colour, and never violet. State marks belong to fx.

## Camera

The night camera (shell) sits 22 m from the hero, pitched 52° down, with yaw π/4 and a 40°
field of view. The yard is laid out for this camera:

- The crypt and its path lie toward the top of the screen.
- The gate is at the far top.
- Headstones face the camera's quarter.
- The moon throws shadows down and to the right.

The title backdrop draws the same yard with an empty `RunView`.

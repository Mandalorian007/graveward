# Art direction

One cold night in a walled graveyard. The world stays dark, low in saturation and cool. The
only warm light comes from the braziers. Anything bright and saturated belongs to the rules:
the four state colours (fx lane) and pale gold (UI only). The world never borrows either of
them.

The code is in `games/graveward/art/`. Look at it in the dev scene:
`/?scene=art` (`mode=horde|empty|kind`, `cam=game|orbit`, `layers=<mask>`, keys listed on
screen).

## Palette (`art/palette.ts`)

- **Surfaces** (`SURFACE`) are near-greys tinted toward olive or plum:
  - soil, moss and turf;
  - stone and lichen;
  - near-black iron;
  - bone in three ages;
  - a violet-grey shroud;
  - plate and cloth;
  - a desaturated bronze.
- **Glows** (`GLOW_HEX`) are the only strong colours in the world:

  | Glow | Hex | Hue | Use |
  |---|---|---|---|
  | Moon | `#a3adc2` | cold blue-grey | the sun and the ambient fill |
  | Brazier | `#ff2e0e` / `#ff4216` | about 8° and 11° | the fires; well below candlelight's 30° |
  | Sword | `#dfe4ff` | near white | the Warden's blade |
  | Dead eyes | `#d8d0ff` | pale violet | the eyes of the dead |
  | Witchfire | `#9a5cff` | violet, about 265° | the Grave Knight and the Bell-Eater |
  | Wraith | `#b9b0d6` | pale violet-grey | the wraith rim |

- **Reserved hues** are never used by art:

  | Reserved for | Hue |
  |---|---|
  | Fresh graves | 160 |
  | Pinned | 220 |
  | Candlelight | 30 |
  | Named | 340 |
  | Pale gold `UI_GOLD` | UI only |

  `palette.test.ts` enforces this. Any art colour with saturation ≥ 0.35 and value ≥ 0.25
  stays at least 18° from every state hue. No art colour equals a state colour or the UI gold.

## Light plan (`art/lights.ts`, `art/index.ts`)

`art.draw` sets `frame.lights` to its own `Lights` and fills the point lights.

- **Moon (the sun).** Direction (0.55, −1, 0.38) and colour moon × 1.7. It casts a 2048² shadow
  over a 34 m box centred on the camera.
- **Ambient.** Sky × 0.85, so the unlit side of a stone still reads.
- **Fog.** Linear from 30 m to 85 m, density 0.75, colour `#161b24`. The camera sits 22 m from
  the hero, so the play area stays clear and only the far fence and trees fade.
- **Post (`NIGHT_POST`).** `createWorldArt` lays this patch over the shell's post stack:
  - It turns off the engine preset's god rays, which drew a disc over the crypt.
  - It thins the floor mist to a cold band at the bottom of the screen (density 0.22).
  - It sets exposure to 1.1 and contrast to 1.08.
  - Bloom, the vignette and ACES stay as the shell sets them.

### Point lights (16 at most, the engine limit)

| Count | Owner | What |
|---|---|---|
| 5 | art | brazier fires: deep red-orange, radius 4.2 (lights its stand, no ground pool), uneven flicker |
| 1 | art | the Warden's sword, moon-silver, radius 4.5, follows the blade |
| 2 | art | witchfire on the nearest Grave Knight and on the Bell-Eater, violet |
| 2 | spare | held back |
| 6 | fx | skill flashes; fx pushes them after `art.draw` |

## The yard (`art/yard.ts`)

All the yard draws in 5 draw calls.

- **Ground.** One painted texture (1024² over 140 m):
  - soil, moss and turf patches;
  - worn paths from the centre to the gate and to the crypt;
  - a ringed flagstone dais at the centre, where the Warden stands;
  - wilder, darker ground outside the fence.
- **Stone.** One merged mesh, cast once:
  - the crypt, trees, the obelisk and the ringed cross at exactly the `YARD_OBSTACLES` spots;
  - the gate pillars and the grass tufts;
  - seeded headstones (slabs, crosses, small obelisks), each on a mound. Headstones:
    - stay at least 1.6 m clear of every obstacle and off the paths;
    - grow sparse toward the centre;
    - face the camera's quarter, with a little lean.
- **Iron.** One merged mesh: the fence on the `ARENA_RADIUS` circle, with a half-open gate at
  −45° (the far top of the screen), and the brazier stands.
- **Fire.** One `InstanceList`: three flickering tongues and a bed of coals per brazier,
  emissive, so bloom does the glow.
- **Mist.** A few additive cards drifting just above the ground.

## Silhouettes (`art/bodies.ts`, `art/rig.ts`)

Every body is one merged mesh with a small joint table, posed in the vertex shader. A crowd
is one `InstanceList` per kind, keyed by enemy id. Per instance it carries:

- the walk phase, the gait and the dissolve;
- the reach toward the hero;
- the seed;
- the hit flash.

| Kind | Reads as |
|---|---|
| Shambler | a hunched bone skeleton; it shuffles with its arms forward |
| Wraith | a hooded violet-grey robe with no legs; it floats and bobs, its sleeves reach, it has a pale rim |
| Brute | a big old-bone skeleton in rusted plate; it carries a thigh-bone club |
| Grave Knight | tall dark plate, a horned helm with a violet slit, a long violet blade |
| Bell-Eater | huge, long-armed, horned; a bell glows violet inside its ribs |
| Warden | silver plate, a plum cape, a round shield and a glowing sword; turns to `hero.yaw`, walks when moving, flashes white on `hurtT` |

How the dead move through their states:

- **Rising (phase 0).** They climb out of the ground over 0.9 s, pitched forward.
- **Hit (`hitT`).** A short white flash.
- **Hurt (`hp01`).** They get slightly darker and more worn.
- **Dying (phase 2).** A noise dissolve with an ash-white edge over 0.7 s.

The dead never wear a state colour. State marks belong to fx.

## Camera

The night camera (shell) sits 22 m from the hero, pitched 52° down, with yaw π/4 and a 40°
field of view. The yard is laid out for this camera:

- The crypt and its path lie toward the top of the screen.
- The gate is at the far top.
- Headstones face the camera's quarter.
- The moon throws shadows down and to the right.

The title backdrop draws the same yard with an empty `RunView`.

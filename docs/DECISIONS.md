# Decisions

The PM writes this file, and only the PM. It is append-only: a later entry supersedes an earlier one and says so. Lanes propose decisions in their logs.

## D-001: The pitch is canonical
- **Date:** 2026-12-14. **Status:** active.
- **Decision:** `docs/design/pitch.md`, transcribed from the user's artifact, defines the game. The first build is the pitch's "locked scope". Any deviation needs an entry here.
- **Why:** one source of truth for product questions while the user is away. **Source:** the user's kickoff brief.

## D-002: 3D isometric on the engine, art built from code
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - The game is real 3D: a fixed isometric-ish camera at 45° yaw and about 52° pitch, following the hero, as in the pitch scene.
  - All meshes are built procedurally from `geom` builders and engine materials, with no model or texture files. The dead are drawn through `InstanceList` crowds.
  - The pitch's three.js scene (`pitch-demo.html`) is the look reference to port.
  - The engine's `demos/arpg` is the code reference for the 3D work; Hearthwild (2D sprites) is a reference for structure only.
- **Why:** the pitch is 3D with bloom and instanced skeletons, and the engine has a working 3D ARPG demo on its public API.

## D-003: Lanes merge straight to `main`; ship when better
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - There is no long-lived integration branch. The PM merges each lane to `main` with `--no-ff`, titled "Merge ws/<lane>: <player-facing change>", after the gate passes on the merged result.
  - A build goes live as soon as it is better than what is live.
- **Why:** Hearthwild's integration branch drifted 183 commits from `main`, and its shipping lagged the work (`research/workflow-review.md`).

## D-004: State colours and the UI gold
- **Date:** 2026-12-14. **Status:** active.
- **Decision:** the four states use four well-separated hues (`STATE_COLOR` in `rules/types.ts`):

  | State | Colour | Hex |
  |---|---|---|
  | Fresh graves | soul green | `#3ee0a8` |
  | Pinned | cold iron blue | `#6f9dff` |
  | Candlelight | flame orange | `#ff9a2e` |
  | Named | epitaph crimson | `#ff3d78` |

  - The dead, the props, the hero and every other effect avoid these hues. Bone is off-white and wraiths are pale violet-grey. Braziers are a deeper red-orange than candlelight and never pool light on the ground like candlelight does.
  - Pale gold (`UI_GOLD`, `#f1d38a`) is the UI colour for "yours / this matches" and never appears in the world.
  - Health is a deep blood red in the HUD orb only.
- **Why:** pitch rule 1 for readable chains ("one colour and one mark, nothing else uses that colour"). Candlelight and the pitch's gold chain line would otherwise collide.

## D-005: First-build night shape
- **Date:** 2026-12-14. **Status:** active (numbers are rules-core's to tune).
- **Decision:**
  - The night is 10:00. The Bell-Eater rises at 10:00.
  - The first Grave Knight rises at 2:30, then one about every 90 s; each drops a reliquary.
  - XP pacing targets about 24 level-ups by dawn for an average build.
  - One Rite pick at dusk (0:00), from Salt, Open Gate and Mourning. Quiet Hour and the midnight Rite are held.
  - After the Bell-Eater, the dawn choice is leave or stay. Exits come at 15:00, 20:00 and 25:00 with stronger dead; 25:00 is the last exit in this build (Endless is held).
  - **Guard:** each owned Iron skill grants Guard, a damage reduction per enemy within melee reach, capped. The cap and the per-enemy value go in `game-design.md`.
- **Why:** the pitch's numbers and locked scope; exits are cheap in the sim and give "push your luck".

## D-006: Contracts are code stubs, written at M0
- **Date:** 2026-12-14. **Status:** active.
- **Decision:** every seam between lanes (C1–C16, `architecture.md`) exists at M0 as a typed stub with its final signature, and the night scene already wires them all. Lanes replace bodies, not signatures. Wave 1 runs all lanes in parallel, and each merge lights up its part of a game that already boots.
- **Why:** parallel lanes without an integration wave; every lane can see its work in the real game from day one.

## D-007: Platform
- **Date:** 2026-12-14. **Status:** active.
- **Decision:** desktop browsers with WebGPU (Chrome/Edge/Safari 26) come first. Touch (a virtual stick plus tap for choices) is supported from wave 1. Gamepad is supported through engine bindings. Without WebGPU, the engine's unsupported screen shows.

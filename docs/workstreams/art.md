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

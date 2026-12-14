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

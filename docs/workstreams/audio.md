# audio (wave 1) · Branch: ws/audio

**Owns:**
- `games/graveward/audio/**`
- `games/graveward/scenes/dev/audio.ts`

**Contracts:** you own C12 (`createSound` in `audio/index.ts`; keep the signature). You read C4 (`RunEvent`). Play through the engine's `ctx.audio` buses (music, sfx, ui); see the engine `src/audio/README.md` and Hearthwild's `games/hearthwild/audio/`.

**Goal:** a night that sounds like a graveyard: wind, distant bells, the creak of the dead rising. Every skill has its tool's voice: a spade whoosh, nails thunking, a wheel's rumble, a candle's soft ignite, the passing bell's toll (the signature sound), a coffin slam, grasping earth, raven caws. Chains get a satisfying, distinct confirmation sound. All of it is procedural WebAudio: synthesis, noise, filters and envelopes, with no files.

## Items
1. **SFX** for every `RunEvent` type and every skill's `cast` and `hit`. Voice-limit and rate-limit them: 300 dead dying must not clip or machine-gun. Pitch and volume variation. Spatial panning by world x relative to the hero.
2. **Chain stingers:** a short musical confirmation keyed to the state (graves low and earthy, pinned metallic, candlelight warm, named sharp). Bigger on `first`.
3. **Music:** an ambient night bed whose tension rises with `setIntensity(night01, life01)`. Moods for elite, boss and dawn (`setMood`). Generative and low-CPU, minor and modal, with bells and drones. It must not tire over ten minutes.
4. **UI sounds:** hover, pick, reroll, banish, open, close (`ui(kind)`).
5. Respect the buses and settings volumes (the shell lane wires the settings to the buses).
6. **Dev scene** `scenes/dev/audio.ts`: buttons or keys to trigger every sound and mood, and an intensity slider.
7. **Tests:** unit tests for the rate limiter and voice allocation (no AudioContext needed if you separate the logic).

## Done when
- `pnpm check` and `pnpm build` pass.
- Your log lists every sound and how it is made.
- A note on CPU cost.

## Log

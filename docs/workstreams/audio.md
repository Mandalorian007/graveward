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

### 2026-12-14 · wave 1 · audio

**What landed** (all under `games/graveward/`):
- `audio/index.ts`: C12 `createSound`, plus `createSoundFor` and `defineSounds`.
- `audio/bank.ts`: all 70 sounds as engine `SoundSpec`s, each with its bus, rate gate, priority, voice cap, pitch jitter and level.
- `audio/route.ts`: pure mapping from `RunEvent` to sounds (no allocation per event).
- `audio/limit.ts`: `RateGate` (min gap plus burst cap per sound), `FrameBatch` (folds one frame's repeats into one louder play), `VoicePool` (28 shared one-shot slots, priority stealing).
- `audio/score.ts`: pure generative music planner. `audio/music.ts`: the director that schedules it on the audio clock.
- Tests: `limit.test.ts` (15), `bank.test.ts` (5), `route.test.ts` (6), `score.test.ts` (13).
- `scenes/dev/audio.ts`: the sound gallery.

**How to see it:** `?scene=audio` in dev. Click once to wake audio. Keys: 1-6 moods, H horde burst (300 kills and 300 hits in one frame), J horde stream (300 over a second), C every cast, Space a random event. There are buttons for every event and every raw bank sound, and Night and Life sliders. The night (`/`) already calls `createSound`.

**Contract exposed (C12, signature unchanged):**
```ts
export type MusicMood = 'title' | 'night' | 'elite' | 'boss' | 'dawn' | 'silent';
export type UiSound = 'hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close';
export interface Sound {
  onEvents(events: readonly RunEvent[], count: number): void;
  setIntensity(night01: number, life01: number): void;
  setMood(mood: MusicMood): void;
  ui(kind: UiSound): void;
  dispose(): void;
}
export function createSound(ctx: GwCtx): Sound;
// Extra exports, not part of the contract:
export function createSoundFor(audio: AudioEngine, view: () => ArrayLike<number> | null): Sound;
export function defineSounds(audio: AudioEngine): void; // idempotent; call at boot to pre-render
```
Behaviour the other lanes should know:
- When the scene mood is `night`, the run's own events steer the music. `elite-rise` switches to `elite` until that enemy's `kill` arrives (or after 45 s). `boss rise` switches to `boss` and `boss dead` switches back. `dawn` switches to `dawn` and `death` to `silent`. Calling `setMood('night')` or `setMood('title')` resets all of that.
- Big stingers (first chains, level, union, vow, elite, boss, death) duck the music bus for about 1.4 s, using `setBusScale('music', …, 'gw-sting')`.
- Stereo position comes from `ctx.camera.view`: a sound's view-space x divided by 14 world units (half the view at the hero's depth), scaled by 0.75. Sounds off screen drop to 35% level at most. Hero events (hurt, shard, level, union and so on) play centred.

**The sounds and how each is made** (osc = oscillator, BP/LP/HP = band/low/high-pass filter, FM = frequency modulation; every noise source is seeded):
- Skill casts:
  - `cast.arc` Gravedigger's Arc: a white-noise whoosh with BP sweeping 500 to 2200 Hz, a pink body, then the earth bite (brown noise LP 380 Hz plus a sine thump falling 95 to 52 Hz).
  - `cast.nails` Coffin Nails: three staggered narrow BP white-noise whistles (3.2 to 5.2 kHz), panned left, centre and right.
  - `cast.wheel` Hearse Wheel: brown noise LP 300 Hz and a saw falling 52 to 44 Hz, both with an 11 Hz tremolo (the roll), plus fire crackle.
  - `cast.candle` Vigil Candles: pink noise with LP opening 280 to 2800 Hz (the ignite), a rising triangle and a little crackle.
  - `cast.bell` Passing Bell, the signature: an additive church bell on D3 using real bell partials (hum 0.5, prime 1 plus a 1.002 twin for the slow beat, minor tierce 1.2, quint 1.5, nominal 2, then 2.5, 3 and 4.2). Each partial decays at its own pace (up to 4.4 s). There is a BP noise strike and a sine hum on D2. 4.6 s long.
  - `cast.words` Last Words: BP white noise at 2.3 kHz gated by a 23 Hz tremolo (a chisel scrape), with a faint falling high sine.
  - `cast.coffin` Pallbearers: a sine thud falling 72 to 34 Hz, brown noise, a wooden triangle knock at 195 Hz through BP, a pink crack and a dust tail.
  - `cast.plot` Grasping Plot: brown noise with a 7 Hz tremolo (soil heaving), dense low crackle (crumbling earth) and a 58 Hz sine.
  - `cast.ravens` Murder of Ravens: two caws (a saw falling 640 to 512 Hz with 34 Hz vibrato, through a 1350 Hz throat formant, plus breath noise) and wingbeats (pink noise with a 9 Hz tremolo).
  - `cast.choir` Ossuary Choir: a sung D minor triad. Each voice is a pair of detuned saws with vibrato, through vowel formants (peaks at 720 and 1150 Hz).
  - Funeral March plays `cast.coffin` and then `cast.bell` at 70%: the coffin carries the bell, so every slam tolls.
- Skill hits:
  - `hit.arc`: sine thump 115 to 45 Hz with brown noise.
  - `hit.nails`: a dull sine thunk plus an FM iron ting (ratio 2.76) and a click.
  - `hit.wheel`: a BP crunch, crackle and a low thump.
  - `hit.candle`: an HP white sizzle with crackle.
  - `hit.bell`: an FM shimmer.
  - `hit.words`: a falling HP slice and a sine tick.
  - `hit.coffin`: a heavy sine thump with brown noise.
  - `hit.plot`: a pink LP thud.
  - `hit.ravens`: a falling BP swoop, then a peck click.
  - `hit.generic` (a hit with skill null): flesh and bone.
  - `hit.crit`: a bright crack (HP noise plus a high FM ping), layered on the hit.
  - Ossuary Choir's hits use `hit.candle`. The choristers repeat your Candle skills.
- The dead:
  - `kill.bones` (shambler): BP crackle clatter plus four quick triangle bone ticks.
  - `kill.wraith`: a pink BP sigh falling 800 to 280 Hz, with a wavering sine.
  - `kill.brute`: a heavy thud and crunch.
  - `kill.knight` (Grave Knight and Bell-Eater): falling armour, made of FM clangs (ratios 2.41 and 2.9), noise, a sub thud and rattle.
- States, quiet on purpose because the stinger is the reward:
  - `state.grave`: earth settling (brown LP noise and a low sine).
  - `state.pinned`: a cold FM iron clink.
  - `state.candle`: a soft warm whoomph (pink noise with LP opening, plus D4).
  - `state.named`: a sharp glint (BP 5.2 kHz noise and a high sine).
- Chain stingers, keyed to the state the chain passes through (what `from` leaves and `to` uses):
  - `chain.grave`: a falling fifth on low sines and hollow wood, with earth.
  - `chain.pinned`: two cold struck-iron FM notes (A5 and E6, ratio 3.01).
  - `chain.candle`: a warm D major triangle swell.
  - `chain.named`: sharp FM glints a tritone apart.
  - The four `.first` variants are bigger and longer (about 2 s). Grave falls three notes into a buried D2 bell with an earth tail. Pinned is a four-note iron arpeggio. Candlelight is a five-note major bloom. Named is three rising glints over a sub. Each one ducks the music.
- The hero and the night:
  - `hurt`: a sine gut punch with noise and a growl. It gets louder with the damage taken.
  - `shard`: a glassy two-sine tick. A streak of pickups climbs a pentatonic scale, up to an octave.
  - `level`: four rising FM chimes (D5, F5, A5, D6) over D4.
  - `elite.rise`: a long rumble, a creak (saw with a 13 Hz wobble through BP), and a low horn a minor second wide (D2 against Eb2).
  - `shrine.font`: three clear FM chimes and trickling water (BP noise with a 14 Hz tremolo).
  - `shrine.pyre`: a roar of noise with the filters opening, and crackle.
  - `shrine.storm`: a lightning crackle and a thunder roll.
  - `grave.sealed`: a stone slab set down, ringing a low D-A chord.
  - `union`: two bells (D3 and A3) with a chime, over a sung D.
  - `vow`: a sung Dm7 chord.
  - `boss.rise`: a huge D2 bell and a second D2 bell 6% sharp (cracked), a sub drop and a rumble.
  - `boss.dead`: five inharmonic FM partials shattering, with a low tail.
  - `dawn`: three bright bells (D5, F#5, A5) and a warm triangle D major chord.
  - `death`: a low A2 bell with a sine sinking to 52 Hz.
- Ambience:
  - `amb.wind`: an 8 s seamless loop of two pink BP noise bands and a brown band, each breathing on its own slow tremolo (0.125 to 0.5 Hz, exact divisors of the loop so the loop has no seam), plus a faint high whistle.
  - `amb.creak`: a saw with a 17 Hz wobble through a 950 Hz resonance (old wood under strain).
  - `amb.rise`: a groaning saw with soil crackle.
  - `amb.crow`: two distant caws, low-passed.
- UI:
  - `ui.hover`: a tiny sine tick.
  - `ui.pick`: two FM chimes (A5 then E6).
  - `ui.reroll`: a riffling pink noise with a 26 Hz tremolo and a rising blip.
  - `ui.banish`: a falling saw through LP, with a falling noise swish.
  - `ui.open` and `ui.close`: soft pink swells, LP opening for open and closing for close, each over a low sine.
- Music loops (8 s, frequencies snapped with `loopSafeFreq` so the loops have no seam):
  - `mx.drone`: D2 and A2 sines, an LP saw on D2 and a triangle on D3, each on a slow tremolo.
  - `mx.dread`: D3, Eb3 and Ab3 saws (a minor second and a tritone) with a BP noise breath. Its level follows tension.
  - `mx.dawn`: an open D major add9 chord on triangles.
- Music notes (one-shots, transposed by playback rate):
  - `mn.bell`: a small bronze bell on A4.
  - `mn.toll`: a far bell on D3 through LP 1.4 kHz.
  - `mn.glass`: a high sine on D6.
  - `mn.string`: a bowed swell of detuned saws on D3.
  - `mn.drum`: a frame drum.
  - `mn.heart`: lub-dub.

**The music** (`score.ts`) is in D:
- Modes: aeolian at rest; phrygian above tension 0.65 and for elite and boss; dorian on the title; ionian at dawn.
- Tempo: the night runs 56 bpm at rest and 72 at full tension. Elite is 76, the boss 88, dawn 54.
- Bells: each 8-bar phrase rolls whether it states a motif (one of 8, answered at bar 4 a step or a fourth away), wanders, or rests. Busier tension rolls fewer rests.
- Distant toll: every 8 bars at rest, then every 4, then every 2. Every bar for the boss, swinging to the tritone.
- Other layers: rare high glass notes when it is calm; bowed strings above tension 0.3 (a root and flat-second ostinato for elite and boss); drums for elite, boss and the last stretch of the night; a heartbeat below 60% life (four beats a bar near death).
- Yard ambience: creaks, the dead rising and crows, more often as the night goes on.
- Tension is `0.15 + 0.6·night + 0.35·hurt²`, eased in so one hit never makes the music lurch.
- The beds always run; only their levels move, on 1.2–2.5 s ramps, so moods cross-fade. A mood change fades the ringing notes over 1.5 s and starts a new phrase.
- Ten minutes is about 18 phrases. The test checks that no phrase with bells repeats another.

**Limiting the horde:**
- Each frame, all requests for one sound fold into one play. Its level is `1 + 0.25·log2(count)`, capped at 2×, and it pans to where the requests came from on average.
- Then each sound passes its gate. Hits allow one play per 35 ms and 10 per 0.5 s; kills 45 ms and 9; states 120 ms and 4; stingers 250 ms and 3 per 1.5 s.
- Then it takes one of 28 shared slots. A voice can only steal from voices of the same or lower priority (stingers are priority 3 and are never cut by trivia), and the stolen voice fades over 30 ms.
- On top of that: the engine's per-sound `maxVoices` and its master limiter. Pitch jitter per sound is ±0.3 to ±3 semitones, and level jitter ±10%.

**CPU note:**
- Every sound is rendered once with `OfflineAudioContext` when `createSound` is first called (`prepare`). Headless Chromium on this Mac took 542 ms to render all 70 (115 s of audio, mostly off the main thread). After that, a play is one `AudioBufferSourceNode` and a few gain/pan nodes. Nothing runs oscillators in real time.
- The music director is a 100 ms `setInterval` that plans one bar at a time: a handful of small objects per bar (every 3 to 4 s), never per frame.
- `onEvents` allocates nothing per event: cues are reused, and the batch, gate and pool are typed arrays. The engine's `play()` allocates its voice objects, but plays are capped by the gates.
- Measured in the gallery: 300 kills plus 300 hits in one frame gave 15 sfx voices. The 300-per-second stream held at about 27 to 30 sfx voices and 6 to 8 music voices.

**Verified:**
- `pnpm check` is green (55 tests, 39 of them audio) and `pnpm build` is green.
- Every spec passes the engine's `validateSpec`, and there were no spec warnings at render.
- In headless Chromium (Metal WebGPU): the gallery unlocks, every mood plays, and the voice counts above hold. The night route runs with sound and logs no audio errors.

**Assumed** (I could not listen, because the run was headless): the mix balance between sounds, and that the master limiter never audibly pumps in a horde. Both need a listen on speakers.

**Proposed decisions:** none that change a contract. Mood auto-steering (elite, boss, dawn, death) lives inside `Sound`, so the night scene only ever calls `setMood('night')`.

**Open issues:**
- The elite mood ends when the `kill` arrives for the `enemyId` from `elite-rise`. If rules reuses ids or never sends that kill, the 45 s timeout covers it.
- Mood timing uses `performance.now()`, not the game clock. A long pause during an elite fight can shorten the elite mood (cosmetic).
- `.gitignore`'s `build/` line also ignores `games/graveward/rules/build/`, so a fresh worktree is missing `rules/build/index.ts` and `tsc` fails on `rules/run.ts`. I copied the file in locally to run the gates; it is ignored and not committed. See requests.

**Requests:**
- PM / repo: anchor the ignore (`/build/`), or rename the folder, so that `games/graveward/rules/build/` is tracked.
- Shell: call `ctx.audio.pause()` and `unpause()` on the pause menu, and wire the settings sliders to the `music`, `sfx` and `ui` bus volumes. Optionally call `defineSounds(ctx.audio)` at boot (it is idempotent) so the sounds render while the title is up and not when the first night starts. Call `setMood('title')` on the title screen.
- UI: call `sound.ui('hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close')` from the choice panel and menus. The `Sound` instance belongs to the night scene today. If the UI needs it outside the night, the shell should hold one `Sound` for the session.

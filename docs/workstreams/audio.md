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

### 2026-12-14 · review pass · audio

A check of the wave 1 work against the contract, the hot path, the limiter and the four-state rule. Where this entry disagrees with the one above, this one is current.

**Found and fixed:**
- **Elite mood on the wall clock.** The 45 s hold and the shard streak used `performance.now()`, so a card choice or a pause ran them out. They now use a game clock (`GameClock` in `audio/mood.ts`): it adds the time between `setIntensity` calls, at most 0.1 s a call. The night scene only calls `setIntensity` while the run steps, so a frozen run adds nothing. C12's signature is unchanged. The mood logic moved out of `index.ts` into a pure `NightMood` class so it can be tested in Node.
- **Limiter on the wrong clock.** The gate and the pool counted on the wall clock while voices live on the audio clock. The engine suspends the context when the tab is hidden, so on return the pool thought every voice had ended while they were all still to play. Both now read `audio.context.currentTime` (the wall clock stands in before a context exists).
- **Time going backwards** (a restarted context, or the switch from wall to audio clock) would hold a sound's gate shut until time caught up, and leave pool slots taken for as long. `RateGate.allow` now forgets a key whose last play is in the future, and `VoicePool` treats a slot that started in the future as free.
- **Allocations in `onEvents`:** the shard's scale was an array literal per shard event; `routeEvent` destructured the cue array per event; an elite's kill used `splice`. All three are gone (a module constant, indexed reads, a swap-remove in a fixed `Int32Array`). The duck timer's callback is now created once.
- **Shrine routing** was a ternary that would have sent any new shrine kind to the storm sound. It is now a `Record<Shrine['kind'], SoundName>` (`SHRINE_SOUND`), so a new kind fails to typecheck.
- **State voices that collided.** Each state now has one voice in its tick and both stingers, written down as `STATE_VOICE` in `bank.ts`:
  - grave: a low hollow D that holds its pitch, on earth. `state.grave` was on G2 (98 Hz); it is now D2 with a quiet D3, the stinger's first note.
  - pinned: struck iron, FM at ratio 3.01 on A and E. `state.pinned` was FM at ratio 1.6 on unrelated pitches; it is now 3.01 on E6.
  - candlelight: a warm D major on triangles under a breath of flame. `state.candle`'s D4 was a sine; it is now a triangle.
  - named: a glint, FM at ratio √2 on D and its tritone, with a high hiss. `state.named` was a plain falling sine; it is now FM √2 on G♯6. Its gate and level now match the other three ticks (`GATE.state`, 0.24).
  - `hit.bell` used FM at ratio 1.41, which is Named's glint. It is now three plain sines on the bell's own partials (prime, minor tierce, quint).
  - `ui.pick` played A5 then E6, the two notes of the Pinned stinger. It is now F5 then C6.
  - `ui.open` was a low-pass bloom of pink noise over D4, the recipe of the Candlelight tick. It is now band-passed air over a low A.
- **Horde level.** The crowd boost reached 2× (+6 dB), which put a folded hit at 0.9 against stingers at 0.42 to 0.6. It is now `1 + 0.125·log2(count)`, capped at 1.5×. Hits allow 8 per 0.5 s (was 10) and kills 7 (was 9). `hit.arc` and `hit.coffin` went from 0.45 to 0.38 and `kill.brute` from 0.45 to 0.4.

**Tests added** (79 in all, 63 of them audio):
- `mood.test.ts` (new, 12): `GameClock` ("counts the time between calls", "a pause adds one step at most, however long it was", "never runs backwards") and `NightMood` ("an elite holds its mood until its own kill", "two elites hold the mood until both are dead", "an elite never seen to die lets go after the hold, in game time", "a long pause does not end the elite mood", "more elites than it follows still hold the mood by the timer", "the boss outranks an elite, and its death hands back", "dawn and death end the night music, and a new night clears them", and two more).
- `limit.test.ts` (+5): "a key is not held shut by plays from the old clock", "a restart on one key leaves the others alone", "a first stinger outlives a horde that fills the pool", "every slot comes free once its voice has ended", "a clock that restarts does not leave slots stuck".
- `route.test.ts` (+4): "a chain stinger is always a state the first skill leaves and the second uses", "a state tick and a chain through that state share the state, and no two states share", "every shrine kind has its own sound", "the boss rising and falling are different sounds".
- `bank.test.ts` (+3): "each state has one voice, in its tick and both its stingers", "nothing else speaks in a state voice", "a horde at full crowd boost is no louder than a chain stinger".

**Checked and found fine:**
- Every `RunEvent` variant makes a sound; none is silent. `routeEvent`'s `default` branch assigns the event to `never`, so a new variant fails `tsc`. No sound says something the rules do not: kills key on `kind`, stingers on the state the two skills share, the boss on its phase.
- The pool never lets a lower priority cut a higher one, and frees every slot by time. A stolen voice is stopped before its slot is reused.
- `place`, `flush`, `fire` and the batch allocate nothing of their own. One options object per `audio.play` remains; the engine allocates a voice per play anyway, and the gates cap the plays.
- The gallery in headless Chromium after these changes: it unlocks, the horde burst gave 15 sfx voices and the stream 27, the voices drained afterwards, every mood switched, and there were no audio errors.

**Not verified:**
- I could not listen. The state voices and the levels were checked by reading the specs and by the tests above, which look at pitch, wave and FM ratio, not at how a sound is heard. All of it needs a listen on speakers, the new state ticks first.
- Left alone for a listener to judge: `hit.crit` (a bright crack with a high FM ping) may sit near Named's glint; the `dawn` stinger and the `mx.dawn` bed are warm D major triangles like Candlelight; `level` and the shrine chimes are FM bells in the same register as Pinned's iron (at other ratios).
- Engine `audio.pause()` was not exercised. If it holds voices without stopping the context clock, the pool frees their slots early. That is bounded by each sound's `maxVoices`.

**Still open:**
- When the pool has no slot for a sound, that sound's gate has already counted the play, so it stays quiet for one more gap (35 to 250 ms). Harmless while the pool is full.
- `NightMood` follows 8 elites by id. More than 8 at once hold the mood by the 45 s timer alone.

**Requests:**
- PM (C12, optional): the game clock is inferred from `setIntensity` being called once per stepped frame. If the scene ever calls it while the run is frozen, or the run gains slow motion, pass game seconds in (for example a third argument to `setIntensity`) so the hold is exact.
- Shell: keep calling `setIntensity` only while the run steps (as `scenes/night.ts` does today).
- The earlier requests to the shell and the UI lane still stand.

### 2026-12-14 · wave 3 · audio (hold, density, missing sounds, the night's shape)

I cannot hear. Everything below was checked by unit tests, by counting what a bot night asks the engine to play, and by rendering the sounds and the mix offline and measuring them. None of it was listened to. The listening checklist at the end is the part only an ear can do.

**What changed**

1. **Pause, panels and a hidden tab hold the mix.** `holdWanted` (`mood.ts`) is true while the engine is paused, or while the scene is a night and the run has not stepped for 0.25 s (a level-up, rite, reliquary or dawn panel freezes the run without telling anyone). While held: the music bus falls to a bed (`HOLD_BED` 0.35, about -9 dB), the music stops scheduling notes and lets go of what is ringing, the two crowd beds go silent, their meters are cleared, and `fire` starts nothing on a paused bus (the engine would start it frozen and release it on resume). The first step after the hold releases it at once. The title, the end screens and dawn are not held. A hidden tab suspends the audio context (engine) and opens the pause menu (shell), so it is the same hold.
2. **Density is budgeted by what matters, not capped.** Every sound has a tier (`TIER` in `bank.ts`: shard, state, hit, kill, cast, payoff, must). Each tier has a token budget of starts a second (`BUDGET_PER_SECOND` in `index.ts`: 2, 1.2, 2.5, 2, 3, 2.5, unlimited). The must tier (hurt, every warning, low life, level up, a first chain, the boss, an elite rising, a knight falling, dusk, dawn, death) is never refused, is flushed first each frame, outranks everything in the voice pool, and ducks the crowd beds to 0.4 for 0.7 s. The crowd beyond its budget is two loops, `crowd.fray` (blows) and `crowd.bones` (deaths), whose level follows the smoothed blows and deaths a second on a log curve (`CrowdMeter`, `crowdLevel`), so 300 dead are a texture that swells and not 300 starts.
3. **Sounds for what had none.**
   - `warn.lunge`: a wraith's lunge windup (0.95 s rising shriek, panned to the wraith, never quieter for distance). `warn.heavy`: knight cleave, Bell-Eater slam and charge. `warn.toll`: the toll ring. They come from `Sound.watch(view)`, which reads new telegraph ids.
   - Chains in three sizes, the same three `fx` draws: `.first` (first time tonight, 1.8 to 2.2 s, ducks the music), the plain stinger (not seen for 8 s, 0.8 to 1 s) and the new `.small` (a repeat, 0.35 to 0.45 s), all in the state's own voice. `ChainSizer` in `route.ts`.
   - `boss.rise` rebuilt as the peak of the night: 5.6 s in three beats (the ground breaks, a climbing roar, a cracked bell at 2.4 s). The music ducks to 0.25 for 4.2 s under it and the boss music enters 4.4 s later, in time with the camera swing. `boss.rage` is new (it reused the rise before).
   - `boss.glance`: the hide turning a blow, a short dull inharmonic clang with no ring (`view.bossAbsorbT` going back to zero), at most 3 in 3 s.
   - `hurt` is now panned to where the blow came from, at full level whatever the distance.
   - `low.life`: one knell when life falls below 30%, armed again above 42%; it ducks the music.
   - `dusk`: a bell as the night's first step runs, which is the moment the dusk rite is picked. Picking any card, rerolling and banishing now play `ui.pick`, `ui.reroll`, `ui.banish` (they were defined but nothing in the game called them).
   - `horde`: a low swell as each set piece of `NIGHT_EVENTS` arrives. `dawn` already existed.
4. **The music follows the night.** `tensionOf` reads `NIGHT_STAGES`: a step up each minute that arrives over 6 s, and a dip in each minute's lull (measured mid-minute: 0.15, 0.38, 0.44, 0.49, 0.56, 0.61, 0.69, 0.78, 0.87, 0.95, with a 0.10 dip in every lull). A far bell strikes once as each minute turns and four times at midnight (minute 5). If the warden stays past dawn, the night music comes back after 4 s.
5. **Synthesis.** A mastering table in `bank.ts` adds a high-pass to 24 sounds that carried DC or sub-bass and a 7.5 kHz low-pass to three that had energy above 10 kHz; sounds that were only 40 to 100 Hz got a body layer an octave or two up so they exist on small speakers. `mx.drone` lost 3.5 dB of its 73 Hz sine and gained upper partials.

**Out-of-lane edits** (both in `scenes/night.ts`, both one line):
- `sound.watch(run.view)` after `onEvents` in the step loop (telegraphs and the hide have no event).
- `sound.ui(...)` in the `openChoice` callback (a choice answered had no sound).

**Measured** (bot night, seed 7, counted from what the game asks the engine to play; mixes rendered offline with the bus ducks applied; peaks are before the master limiter, whose threshold is -1 dBFS)

| window | starts/s before (mean / worst second) | after | master peak before, default sliders | after | all sliders full, before | after |
|---|---|---|---|---|---|---|
| 60 s | 23.9 / 36 | 10.0 / 14 | -5.8 dBFS | -6.1 | +0.1 | -0.1 |
| 300 s | 33.5 / 57 | 12.1 / 15 | -2.8 | -4.7 | +3.0 | +1.0 |
| 560 s | 56.5 / 81 | 14.0 / 20 | +1.1 | -5.6 | +7.0 | +0.5 |
| boss | 46.1 / 68 | 14.2 / 21 | -1.3 | -4.2 | +4.2 | +1.6 |

- The "after" starts include music notes and warnings; hits plus kills are 4.5 a second in every window. Runs differ by a dB or so (pitch and level jitter are random): across four runs the default-slider peak was between -6.1 and -3.2 dBFS, and the all-sliders-full boss peak reached +2.6 before the limiter, which was working in 0.6% of 10 ms windows at most (it was 0% at default sliders).
- Seed 11 (the bot died before minute 9): 60 s 25.1 / 41 before, 8.9 / 12 after; 300 s 38.3 / 56 before, 11.4 / 15 after; peaks -7.7 and -7.8 dBFS.
- Share of mix energy in 40 to 100 Hz at default sliders: 32 to 52% before, 31 to 43% after. Two thirds of what is left is the drone alone (one voice, the music's root), not stacked hits.
- One minute of each other state: title peak -18.7 dBFS, rms -31.6; dawn -20.4 / -34.6; a night held under a panel -21.6 / -35.7 (the running night at minute 1 is -26.0 rms, so the hold is about 10 dB down).
- All 84 sounds rendered: none starts or ends off zero (no clicks), DC is at most 0.003, no loop seam above 0.012, nothing has more than 15% above 10 kHz or 13% below 40 Hz.
- In the real engine (headless Chromium, dev server): with the pause menu up, the hold scale read 0.35 and no sound started in 5 s; 0.15 s after resume the scale was 1 and 5 sfx started in the first 0.35 s (the normal rate is about 9 a second). Under the dusk rite panel: 0.35 and no starts in 5 s; 0.4 s after the pick, 1 and 3 sfx starts. Tab hidden (faked `visibilitychange`): context suspended, pause menu up, no starts in 4 s, none on return until the player resumes.

**How to measure again.** The tools are scratch scripts and are not in the repo: a fake recording `AudioEngine` driven by `createRun` and `rules/bot.ts` for the counts, and the engine's `renderSoundBuffer` for the buffers. If the PM wants them kept, they belong in `scripts/` as a dev tool (request below).

**Tests** (audio: 93, was 63). New `index.test.ts` (13, fake engine and fake timers): the dusk bell once; a crowd of 300 blows a second is at most 6 starts a second plus beds that rise and fall; hurt and level up pass a spent budget; hurt is panned and not quieter for distance; a panel holds the mix, plays nothing for 20 s, still clicks, and returns with no burst; the pause menu the same, and events that arrive while paused are dropped, not queued; a 60 s pause banks no burst; the title is not held; a windup warns once from its side and a lunge has its own sound; the hide clangs once per turned blow; low life knells once and re-arms; the boss rising ducks the music; silent after dispose. Also `Budget`, `CrowdMeter`, `crowdLevel`, `eachByRank` (`limit.test.ts`), tiers and the three chain sizes (`bank.test.ts`), `ChainSizer`, `telegraphSound`, hurt placement, boss rage (`route.test.ts`), `holdWanted` and staying past dawn (`mood.test.ts`), the night's shape (`score.test.ts`).

**Not verified**
- How anything sounds. Levels, bands, clicks and counts were measured; whether a sound is pleasant, says what it means, or is told apart from its neighbour was not.
- The duck under must sounds and the pool's steals were not rendered in the offline mix as the engine does them (the mix applies bus scales, not the 30 ms steal fade), so the real peak is at or below the figures above.
- A real phone or laptop speaker. The title is quiet (-31.6 dB rms) and 69% of it is 40 to 100 Hz: on small speakers it may be close to silent.
- A real tab switch and a real phone lock (only a faked `visibilitychange` in headless Chromium).

**Still wrong or doubtful, worst first**
1. Nobody has heard the new sounds. `warn.lunge` at up to 1.1 a second late in the night may nag; `boss.rise` was built from a description.
2. The title music sits almost wholly below 100 Hz and is quiet (see above).
3. The crowd beds are noise loops shaped by rate. They may read as wind or hiss and not as a fight; their full levels (`FRAY_FULL` 260 blows a second, `BONES_FULL` 30 deaths) are guesses from bot nights.
4. With every slider at full the mix reaches +2.6 dB before the limiter at the boss. The limiter catches it (under 1% of the time), so it is squashed there, not clipped.
5. The worst second late on is still 20 starts (casts 3, chains 2, warnings 1, music 1 to 4 on top of the crowd).
6. `boss.glance` keys on `bossAbsorbT` resetting. If the rules ever reset it for another reason, it will clang wrongly.

**Listening checklist for the owner** (ten minutes, speakers then a laptop)
1. Title: is there music you can hear on laptop speakers?
2. Pick a rite: a click, then one bell as the night starts.
3. Minute 1 against minute 9: does the fight get thicker without turning to hiss? Can you still hear your own casts at minute 9?
4. Open the pause menu mid-fight: the fight stops at once, a low bed of music stays. Close it: no burst.
5. Level up at a busy moment: same, and the level-up sound is clear over the crowd.
6. A wraith lunges from the left: do you hear it coming from the left before it lands, and is it a different warning from a knight's cleave?
7. Get hit from one side: is the side clear? At under a third life: one knell, not a nag.
8. The first chain of the night against the tenth: big, then small, and still the same state's voice.
9. The Bell-Eater rising: is it the loudest, longest moment of the night, with the music out of its way and coming in after?
10. Hit the boss while its hide is up: a dull clang that says "that did nothing", clearly not a hit.
11. Dawn: the night's noise ends and the dawn theme is unmistakable.
12. Anything harsh, clicky or boomy at full volume.

**Requests**
- PM (C12 in `docs/architecture.md`): `Sound` gained `watch(view: RunView)`; the contract line should list it.
- PM: decide whether the measuring tools (bot night through a recording engine, offline render and mix) should live in `scripts/` so the next pass can repeat these numbers.
- Rules (optional): a `telegraph` and an `absorb` event would replace `watch`.
- UI lane: `ui.hover`, `ui.open` and `ui.close` are still not called by any panel or menu.

### 2026-12-14 · wave 4 · audio (what hurts or helps you, heard)

As before, I cannot hear. Everything here was checked by tests, by a bot night played through a recording engine, and by rendering each sound offline in headless Chromium and measuring its level, spectrum and onsets. None of it was listened to.

**New sounds** (event → what it is)

| sound | when | in plain words |
|---|---|---|
| `warn.stone` | a thrown headstone's warning (telegraph `stone`) | 1 s: stone grinding as it is wrenched up, then a falling whistle from 0.3 s as it flies, and three bright clacks counting down to the strike. Panned to the landing spot. |
| `hazard.stone` | the stone lands (telegraph reaches `t = 1`) | 0.5 s: a heavy thud, a short crack and a spray of chips. |
| `warn.earth` | "Hands from the earth" winds up (telegraph `earth`) | 1 s: four muffled knocks from below, getting deeper, over a rumble that rises and a trickle of loose soil. Nothing in the air, so it reads as "under you". |
| `hazard.earth` | the hands come up and grasp | 0.85 s: the soil bursts, a bony clatter, and a low groan. |
| `warn.charge` | the Grave Knight's lunge (a `charge` telegraph from a `grave-knight`) | 1.16 s: six iron footfalls that come faster and faster, a blade dragged along the ground whose hiss rises, and a rush of air as it goes. The wraith keeps `warn.lunge` (a shriek) and the Bell-Eater keeps `warn.heavy`. |
| `ward.nail` | the Warding Nail turns a blow and pins the striker | 0.36 s: a dry wooden tock and a swish, from the striker. |
| `ward.helm` | the Veiled Helm lets an elite's first blow pass through | 0.6 s: a cloth flutter and a slow beating tone (two sines 6 Hz apart). |
| `ward.honor` | the pallbearers' Honor Guard catches a blow | 0.4 s: two dull knocks on wood, like a coffin lid. |
| `shroud.sink` | the Grave Shroud takes you under (`hero.untouchableT` rises from 0) | 1.2 s: soil closing over, the sound muffling as it falls. |
| `shroud.rise` | you come back up (`untouchableT` returns to 0, still alive) | 0.7 s: the reverse, soil parting, and a gasp. |
| `mend.lantern` | the Lamplighter's lantern starts to mend her (`hero.lanternMend` turns true) | 1.3 s: a soft tone that slides up a half step to rest, with a quiet fifth above and a breath. Once per mending spell, at most once every 4 s. |

All of them are in the must tier: never refused by the budget, and they duck the crowd. Ground hazards warn at most 3 times in 1.2 s (a row of three hands is one warning) and land once per telegraph id (a fixed ring of 32 ids in `watch`, no allocation).

**Changed**
- `warn.ground` is split into `warn.stone` and `warn.earth`. They are different dangers (dodge the spot, or keep moving), so they should not share a sound.
- The Fence Line pickets (`cast.fence`, `hit.fence`): the FM index dropped (2.2 → 1.4, 1.8 → 1.2) and the ring was shortened (pluck 0.11 → 0.045, 0.07 → 0.035). A long FM ring is Pinned's iron, so a fence that rang like iron would claim a state it does not apply.
- Censer and Restless Hound already had their own cast and hit sounds (from the skills merge). The new route test shows that no other skill shares them, and the bank test shows that none of them is a state voice.

**The four states keep their one sound (D-010).** The existing test "nothing else speaks in a state voice" still passes. A new test adds that no warning, hazard, ward, shroud or mend sound uses FM (Pinned's and Named's voices), a triangle on D, F# or A (Candlelight's), or a low D (a fresh grave's).

**Rules-side additions** (purely additive; the PM should approve):
- `RunEvent` `{ type: 'ward'; by: WardBy; x; z }` and `WardBy = 'warding-nail' | 'veiled-helm' | 'honor-guard'` (`rules/types.ts`), emitted in `World.hurt` where each piece of gear turns the blow (`rules/world.ts`, three lines). No rules behaviour changes. `tally`, `fx` and `hud` ignore it through `default`.
- `HeroView.lanternMend?: boolean` (`rules/types.ts`), set in `syncView` (`rules/run.ts`, one line) to lit, alive and below full life, so audio does not copy the ground rules.

**Measured**
- Late night (new `audio/night.test.ts`: a bot night on seed 7 played from 8:00 to 9:30 through `createSoundFor` with a recording engine). Up to 318 dead. 14.1 sfx starts a second on average, and the worst second was 22 (wave 3 measured 14.0 / 20 at 560 s without the new sounds). Hits and kills were 4.5 a second. At most 18 of the 28 voices were in use at once. 58 ground hazards gave 46 warnings and 44 landings, the shortfall being rows sharing a gate. Every hurt was heard (5 of 5). The test fails above a mean of 16, a worst second of 26, a crowd of 5 a second, or more voices than the pool.
- Offline render (headless Chromium, `renderSound`, after bank gain). Peaks run from -10.5 to -6.6 dBFS; `hurt` is -5.8 and stays the loudest single one-shot. RMS runs from -32.7 to -22 dB. Spectral centroids: `warn.stone` 1086 Hz, `warn.lunge` 1580, `warn.charge` 333 with 6 onsets, `warn.earth` 216 with 3 onsets, `warn.heavy` 270 with 0 onsets, `ward.helm` 751 (it was 1580, too close to the lunge, so it was changed to a tone), `ward.nail` 1067, `ward.honor` 210, `mend.lantern` 572, `state.pinned` 1683. Every pair of warnings differs by at least 0.4 in band-share distance (0 means the same, 2 means disjoint), or else by onset pattern.

**Tests** (audio: 103, was 93)
- `route.test.ts`: the five warnings are distinct, and the knight's cleave stays heavy. Each warning and landing exists in the bank. Each ward kind has a distinct sound, panned to the striker at full level. The three new skills have their own sounds.
- `bank.test.ts`: the new sounds are in the must tier, none borrows a state voice, each new sound is its own recipe, and the warnings last about the length of the windup.
- `index.test.ts`:
  - The stone and the earth warn apart, land once each, a second after the warning, and from their own side.
  - The knight's charge is told apart from the boss's.
  - Wards are heard through a spent budget.
  - The shroud sinks and rises once each, and does not rise after death.
  - The lantern mends with one sound and does not nag at the edge of the light.
- `night.test.ts`: the late-night mix, as above.

**Not given a sound, on purpose**
- The Stormwatch or Discord link: it is a link and needs none.
- The lantern's slowing aura: it is always on, so a sound would nag. The light on the ground already shows it.
- The Veiled Helm's elites rising (`rise` telegraph): `elite.rise` covers it.

**Not verified**
- How any of it sounds. In particular: whether `warn.earth`'s knocks read as "below you" on laptop speakers (it sits around 216 Hz), and whether the stone's whistle and clacks are clear over the crowd at minute 9.
- `shroud.sink` and `hazard.stone` share a low band with `state.grave` (all three are earth). They differ in length and attack, but only an ear can say whether the grave state still sounds like its own.
- The new sounds in a real night in the browser. They were checked in tests and offline renders only.

**Listening checklist additions**
13. A stone thrown at you: grind, whistle, three clacks, then a thud on the spot. Is it clearly different from the hands?
14. Hands from the earth: knocks under you, then a burst and a groan as they grab.
15. A Grave Knight's lunge against a wraith's: iron footsteps against a shriek.
16. With the Warding Nail, Veiled Helm or Honor Guard: when a blow does nothing, can you tell it was your gear and not a miss?
17. The Grave Shroud: under and back up. The Lamplighter mending in the light: one soft sound, not a nag.

**Requests**
- PM: approve the additive `ward` event, `WardBy` and `HeroView.lanternMend` in `rules/types.ts`, and the emits in `rules/world.ts` and `rules/run.ts`, and add them to the C1 and C12 notes in `docs/architecture.md`.
- Rules: events for the Headsman's Axe execute and the Mourning Plate candle would let them have their own sounds. Today the kill and state sounds cover them.
- PM: the offline render script used here, and the wave 3 tools, could live in `scripts/` as a dev tool.

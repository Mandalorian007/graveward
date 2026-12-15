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

## D-008: Build rules settled after wave 1
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - The vow (Ossuary Choir) sits in its own slot beside the six skill slots. Once earned, its card is in every hand until taken or banished.
  - Endless ranks are per skill (`endless:<skill>`), +10% damage each.
  - Only new skills and new keepsakes can be banished. A reroll that cannot change the hand does not spend a reroll.
  - Funeral March takes the earlier slot at rank 6 with no Oath; both parents' Oaths are given up, and the card says so. It is a Bone skill, so the Choir does not repeat its toll.
  - Whetstone also lifts the mark. Tallow also covers the Arc's fresh graves.
  - The Rite of Salt is applied once, through `Modifiers`. Open Gate doubles the dead, not the shards per kill.
- **Why:** the vow rarely fit when it needed a free slot; the rest closes gaps the pitch left open, always on the side of the card telling the truth.

## D-009: Night rules settled after the rules join
- **Date:** 2026-12-14. **Status:** active (numbers live in `design/game-design.md`).
- **Decision:**
  - Card text is a promise: `rules/promise.test.ts` walks every card and checks a measurable effect in the sim. One chain table (`CHAINS` in `content/skills.ts`).
  - The Bell-Eater has 12,000 life, a 4 s grace on rising, and the field thins to 40% while it stands. It rages once at half life and says so (`boss` phase `rage`).
  - Instant-kill and percent-of-life effects deal a heavy blow capped at 250 to elites and the Bell-Eater; the cards say so.
  - The hero regenerates 0.5 life/s. Each toll strikes an enemy once. When the Last Words carve kills, the name passes to the next strongest.
  - Every telegraph can be dodged by a player who reacts in 0.5 s at the slowest hero speed (tested).
  - The end of a night reports `dawnAt` and what killed you.
- **Why:** a bot beat the boss on 82% of nights with a sensible build and 38% with a careless one, with a first chain at a median of 47 s; that is the shape we want before people play it.

## D-010: The world is quiet so the states can speak
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - Everything in the world is near-grey; only fire and the Warden carry colour. Violet (250°–300°) is the Warden's alone. Tests cap world chroma and keep every bright colour away from the four state hues.
  - Each state has one colour, one shape (the same in the world and the HUD) and one sound.
  - Bodies do not bloom on hit. Engine god rays are off and mist is thin.
  - Telegraphs are bone-white with a hot edge, never a state hue.
  - In the UI, gold means "yours / this matches" and nothing else; focus rings are bone and crits are white.
- **Why:** D-004 in practice. The first art pass had blue plates, violet glows and blooming flashes that drowned both the hero and the state marks.

## D-011: Model use
- **Date:** 2026-12-14. **Status:** active.
- **Decision:** every lane's output gets a review-and-polish pass on the strongest model before it merges, weighted to the lanes that decide how the game feels; wave 2 runs on it throughout.
- **Why:** the review passes found real bugs in every lane and rebuilt the art.

## D-012: Stormwatch, built switched off
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - Graveward reports nights to Stormwatch, the makers' hub, through the engine's Stormwatch client and outbox (`games/graveward/stormwatch/`, `docs/stormwatch.md`). Two events: `night_begun` and `night_ended`, each with `daily: true` on the daily night only. Practice-yard nights send nothing.
  - This amends non-negotiable 6: the only network calls ever allowed go to the Stormwatch hub. Its URL (`STORMWATCH_HUB_URL`) ships as `null`, so no build makes a request until a later decision turns it on.
  - Guards: `check:boundaries` allows network entry points only under `stormwatch/`; `check-dist` allows no address off the game's origin except the hub's; a unit tripwire holds the URL at `null`; an e2e runs a whole night on the production build with no request off its origin.
  - `tier` is counted from the result's marks, so `RunResult` is unchanged.
- **Why:** players get rewards on the hub (first dawn, Last Bell, dawns per class, night XP) without the game ever depending on the network. Linking Discord comes before any player-facing launch.

## D-013: Stormwatch switched on, with Link Discord

The owner approved switching Stormwatch on. Production builds report `night_begun` and `night_ended` (with `daily: true` only on the daily night; the practice yard sends nothing) to the hub at `https://opulent-cat-636.convex.site`, game id `graveward`, from the Pages origin. Dev servers never reach the real hub: they use a loopback `?sw_hub=` stand-in, and e2e routes every request to the hub origin. `check-dist` fails if Stormwatch is on and no built file names the hub.

Link Discord ships with it, as in last-rune D-055: the last title entry ("Link Discord", or "Linked as <name>" which opens Settings) and one Discord row in Settings with Unlink. Linking always asks first and keeps the save. Setting the URL back to `null` is the kill switch: no hub calls and no Discord UI anywhere.

## D-014: The Warden is a knight in steel and red, not violet
- **Date:** 2026-12-14. **Status:** active. **Amends:** D-010 (violet is no longer the Warden's).
- **Decision:**
  - The Warden wears the pitch scene's look: steel plate (`#8a8f98`), a deep red cloak (`#7e171b`, edge `#3e0c0e`), dulled brass trim and a pale blade, with no glow. The guard tests that once reserved violet now reserve this red for him.
  - His cloak sits near the life orb's red. That is accepted: one is in the world and the other is UI, and neither is a state hue.
  - No class may drift back toward the old violet (`#8f52c4` and its shades); the class colour tests name it.
- **Why:** the owner found the violet hero read wrong and asked for the pitch knight.

## D-015: Three classes: the Warden, the Lamplighter and the Ossuarist
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - The Ossuarist joins as the third pitch class: an umber gravedigger (`OSS_HEX`), Life 110, 4.8 m/s, starting with one of Pallbearers, Murder of Ravens, Grasping Plot or Restless Hound. His passive, Gravekeeper, opens fresh graves near him.
  - `ClassId` gains `'ossuarist'`. Stormwatch payloads carry it as `class`, and the hub grants "The Ossuarist's Dawn". Any new class, rite or payload field is told to the Stormwatch team before it ships.
  - Light round any hero's feet stays under the 0.12 readability bound; the Ossuarist meets it by hushing candles, chain rings and the chorister near the hero, never by loosening the bound.
- **Why:** the pitch promised three classes; parity is held by the paired class test (D-009).

## D-016: Unions, vows, Awakened Oaths and the sounds that go with them
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - Two skills that chain into each other can join as a union (the Breaking Wheel, the Carrion Verdict). A vow is a run-long promise taken at the midnight rite. Every skill has an Awakened Oath at its top rank.
  - A union's chain banner names the two skills it joins, never one name twice.
  - Additive contract: the `ward` RunEvent with `WardBy`, and `HeroView.lanternMend?`, so audio can voice guards, wards and the lantern's mending. Rules emit; audio only listens.
- **Why:** build depth for the survivors loop, kept readable: every new effect states its source on screen and in sound.

## D-017: The run knows the player's real screen (`Run.setView`)
- **Date:** 2026-12-14. **Status:** active.
- **Decision:**
  - The scene tells the run the window's shape (`ViewShape { aspect, pull }`, optional `Run.setView`). The director raises the dead just past the edge of the player's real screen, so an upright phone never sees them rise at its top and bottom.
  - Unset, a nonsense shape, or an unpulled shape within 1% of 16:9 is the 16:9 reference, so seeds, tests and desktop nights are byte-identical. Phones in landscape use their real shape and their nights differ slightly.
  - Upright phones fill the screen; the camera keeps 8.5 m of warning room on the short side.
- **Why:** the first phone layout let the dead rise in view, which reads as unfair.

## D-018: Tuned for a plain player, with a bot that plays like one
- **Date:** 2026-12-15. **Status:** active.
- **Decision:**
  - `rules/plain.ts` is a plain-player bot: keys held 1–3 s, turns 0.3 s late, misses a third of the warnings. Difficulty is judged against it as well as the skilled bots.
  - Targets for a first night: the plain player's median survival is past midnight and about a third to a half of its nights reach dawn. Skilled play reaches dawn on most nights; the challenge beyond that is staying past dawn (the tier).
  - Level-ups in the first minute: about three. Shards mend a badly hurt hero, scaled to missing life.
  - Class parity (D-009) holds for every bot.
- **Why:** the independent critic died before midnight in every class by hand while the old bot finished at full life; the bot was no guide.

## D-019: Your hero is always marked; your rings and their warnings never look alike
- **Date:** 2026-12-15. **Status:** active.
- **Decision:**
  - The hero carries pale bracket arcs and a facing pointer, drawn through scenery and the crowd, for every class. Not gold, not a state hue.
  - Shape language: the hero's own rings are dashed and faint; enemy warnings are filled, hatched or chevroned with a whole hot rim (D-010).
  - Tall scenery near the hero (and near the Bell-Eater while it is up) thins to a stippled ghost; ground, fences and the dead never do. At the boss the camera keeps the Bell-Eater clear of the skill bar.
  - Lit stone is capped per pixel, and fx lights share one budget at the hero's feet, so no flash can white him out.
- **Why:** the critic lost the hero mid-night and read warnings as his own rings.

## D-020: At the boss, its warnings are the loudest marks
- **Date:** 2026-12-15. **Status:** active.
- **Decision:** while the Bell-Eater is up, the hero's own glow, marks, lights and white particles are held under a loudness cap, and every boss warning at every point of its windup stays above 1.5× that cap. `fx.ring` takes a required style, `'mine'` or `'warn'`, so no ring can borrow the hero's language by default (D-019).
- **Why:** at the boss our own white effects outshone the attacks the player has to dodge.

## D-021: Shards that mend you say so; the Hound guards your feet
- **Date:** 2026-12-15. **Status:** active.
- **Decision:**
  - The `shard` event gains `mend?: number` (additive, D-018's shard mend). The life orb pulses pale and shows "+N" with a shard mark; the first sizeable mend of a session says "Shards mend you when you are badly hurt". Shard pale only: no state hue, no gold.
  - Between hunts a hound at heel snaps at the nearest of the dead within 1.8 m (one snap per 0.8 s for the whole pack).
  - Amends D-015: the Ossuarist's life is 105 (was 110), to hold class parity (D-009) after the Hound change.
- **Why:** a plain Ossuarist who started with the Hound fell before 2:30 on 6 of 9 nights; and life rising for no visible reason breaks "readable without a manual".

## D-022: One warning colour; numbers keep off the HUD and the hero; the dead thin round the hero
- **Date:** 2026-12-15. **Status:** active. Amends D-010, D-019, D-020.
- **Decision:**
  - Every enemy warning (telegraphs, rise rings, falling stones, earth hands, boss beats and rage) is one violet, WARN `#d066f5`, with a solid rim, filling from rim to centre as impact nears. No sparkle or star on any warning. It sits at least 45° of OK hue from the four states, UI_GOLD and the three classes (`fx/warn-hue.test.ts`). The hero's own rings stay pale, dashed and faint. Red marks only blows that landed.
  - Damage numbers: normal hits small and ash; chain payoffs keep their state colour at no more than 1.3× a normal number; no number over a HUD piece or inside the hero's 1 m pocket.
  - In a press, the dead between the camera and the hero thin to a stipple within about 1.2 m of him (never more than 72% of a body; Brutes and knights less; the Bell-Eater never). They still hit him.
  - On a laptop the camera puts the hero's feet at the middle of the play area the HUD leaves.
- **Why:** the w11 critic lost the hero from 7:00, read a deadly warning as a pickup, and lost the life value under a number.

## D-023: Choices wait out a wind-up; gold marks one best fit; a sound budget the mixer keeps
- **Date:** 2026-12-15. **Status:** active.
- **Decision:**
  - A level-up or casket waits (the night running) until a nearby elite or Bell-Eater wind-up lands, and for 1.5 s after an elite or the boss rises; never longer than 2.5 s (`rules/hold.ts`). Wind-ups of the common dead do not hold it.
  - Gold on a choice marks only the single best fit, with its reason in plain words.
  - The mixer starts at most 26 one-shot sounds in any second; lower-priority sounds give way first; warnings are never dropped, only queued.
  - The end screen offers the same class again or the class choice.
- **Why:** the w11 critic lost a boss wind-up under a level-up panel, and gold on every card meant nothing.

## D-024: No unseen deaths: a burst cap, Brute wind-ups, threat marks
- **Date:** 2026-12-15. **Status:** active. Amends D-016 (lantern mend) and D-018 tuning.
- **Decision:**
  - The hero loses at most 50% of life in any 3 s. While the cap is blocking blows, nothing mends.
  - To keep nights hard: the late damage ramp is steeper; headstones and earth hands (both telegraphed) hit harder; shard mend is 0.33; the Lamplighter's lantern mends 0.75 a second.
  - Brutes plant, rear back and light pale ash for 0.55 s before every blow or throw. Stepping out dodges the blow, and pinning cancels it.
  - Grave Knights and the Bell-Eater carry a name tag. Off screen, an edge pointer gives the name and distance.
  - Under 30% life the orb beats and the screen edge pulses, faster under 15%.
  - Contract (additive): `EnemyView.wind01?: Float32Array`.
- **Why:** the w11 critic died to Brutes without seeing the blow coming, losing 65-90% of life in the worst 3 s.
- **Open:** the plain Lamplighter reaches dawn on 18 of 30 nights against a target of 10-15; this goes to the w13 skill balance.

## D-025: The hero reads through a deep press; scenery thins over the dead; braziers dimmed
- **Date:** 2026-12-15. **Status:** active. Amends D-019.
- **Decision:**
  - In a deep press (8 or more of the dead within 3.6 m, full at 20), the pocket in front of the hero widens up to 1.4x and thins up to 90% of a body's pixels. The dead touching him, and a Brute winding up near him, thin at most 25%, so what hits him is always seen. His outline darkens up to 2.2x its alpha.
  - Tall scenery above chest height between the eye and any of the dead thins under the hero-clearing caps (80%, roofs 96%). Headstones and low walls never thin.
  - Ground light has a soft cap. Brazier flames glow at about a quarter of their old strength, with the light 1.7 m over the fire.
  - A thrown headstone's circle holds for 0.5 s after the blow, so a death to it shows the circle that dealt it.
- **Why:** the w13 critic lost a Lamplighter at 9:45 to a Brute hidden in 300+ dead and behind scenery.
- **Open:** the hero's own fx still cover him in late frames; that goes to the w13 fx lane.

## D-026: Choose, then begin; labels keep off the hero; best fit leans on the class
- **Date:** 2026-12-15. **Status:** active. Amends D-023.
- **Decision:**
  - On the class screen, a click, tap, number key, arrow or stick only selects a class. A gold "Begin the night" button starts the night; Enter or pad A presses it, and a double-click also begins. The screen opens on the class played last. On a phone the button sits under the cards.
  - Labels, banners and threat marks keep out of a box round the hero and his pocket (`ui/keepout.ts`).
  - The best-fit gold weights the class's starting skill 6, its second 3 and the rest 1.
  - The HUD is quieter: the mend tag only shows when it matters, tooltips become aria-labels, and class cards carry stat bars. The phone stick is smaller and fainter.
- **Why:** the user found that picking a class started the night at once. The w13 critic found labels over the hero and best-fit gold pulling builds away from the class.

## D-027: Our own effects step back round the hero in a press
- **Date:** 2026-12-15. **Status:** active. Amends D-019 and D-020.
- **Decision:**
  - In a press (8 or more risen dead within 3.6 m of the hero, full at 20), our own effects within 2.5 m of him step back in proportion. Each glow quad is held under 0.4 loudness and 0.4 bloom at full press, the same ceiling as at the Bell-Eater.
  - Our particles there come up to 75% fewer and 55% dimmer, and the frame's own particles are budgeted at 90 / press. A routine chain flash is up to 40% briefer; first chains and the night's chain keep their length.
  - Enemy warnings, the hurt flash and the shards that mend him are never held, so in a press a warning near him is always at least half again as loud as anything of ours.
- **Why:** the w13 critic's late frames at 8:30 lost the hero under our own sparks and stars.
- **Open:** damage numbers still cluster round him at high density (ui).

## D-028: Every skill has its own signature; shrines share a yard family
- **Date:** 2026-12-15. **Status:** active. Amends D-020.
- **Decision:**
  - Each skill owns a shape, a motion and a material, listed in `fx/signature.ts`. No two skills share shape and motion. Skills draw no near-white silver or storm bars and no white-hot cores. A state colour appears only where the skill applies that state.
  - Shrines, their effects and the gifts carried from them use the yard sigil (`SHAPE_RUNE`) and a column in yard cyan `#7fd3e6`. No skill uses either.
  - Homing shard tails are 0.6 m motes with no hot core.
- **Why:** the user saw many skills as the same white bars, and they matched the map's shrine buffs.
- **Open:** several skills are now faint in a busy frame. The Brutes' grey crosses and the level-up pillar are the remaining white bars.

## D-029: First load: a loading screen at once, ground painted in workers
- **Date:** 2026-12-15. **Status:** active.
- **Decision:**
  - `index.html` shows the name, the one-line pitch and "Loading the graveyard" from the first paint until the title is up, in the title's layout and face.
  - The ground's four textures are painted in inlined workers at boot while the GPU comes up. If a worker fails, the main thread paints that part.
  - The night's warm-up guarantee is unchanged: no pipeline is made more than 1 s into a night.
  - `scripts/perf-load.mjs` is the cold-load measure: Fast 3G + 4x CPU and unthrottled, gzipped like Pages, median of 5.
- **Why:** the user found the first load slow. Title clickable went from 1.85 s to 1.21 s unthrottled and from 8.2 s to 6.1 s on Fast 3G. Content now shows at 72 ms instead of 1.6 s.
- **Open:** script download (462 kB gzip) is the largest remaining cost; splitting the night out needs async scene loading in `game/flow.ts`.

## D-030: Skills read by size, shape, underlay and motion, never by white
- **Date:** 2026-12-15. **Status:** active. Amends D-028.
- **Decision:**
  - A skill carries its identity by silhouette size, shape, a dark underlay and motion, never by brightness or white. Every skill must be findable and nameable in a quiet frame at 1366x768 and 390x844.
  - The Brutes' grave crosses are dark weathered wood.
  - Level-up, union, vow and boss death use a tallow crown (`F_CROWN`, tallow particles), not a white pillar. The pillar is kept for the Named state.
- **Why:** after D-028, six skills were faint rather than distinct.
- **Open:** the Restless Hound is bone among bone dead.

## D-031: The dead come from a front; the night leaves an open side
- **Date:** 2026-12-15. **Status:** active. Amends D-016, D-018 and D-024.
- **Decision:**
  - Most of the dead (70% of the trickle, plus every pack and wave) come from a front: a 150° span facing a feature of the yard. It is held for 20–40 s, then swung 60–150°.
  - A 120° open side opposite the front raises nothing new, and it is kept at least 60° off the back of a walking player.
  - Full surrounds are scripted rings, exactly two a night (5:45 and 9:00), warned for 2 s by marks on the ground. The night opens with a wave on the first front.
  - The Brute wall: Brutes on the field are capped by minute (3 at minute 3 up to 9 at minute 9, twice under Open Gate). Only the three nearest close in. Headstones are thrown at most two at a time, 1.2 s apart, and never at a hero with no open path out.
  - Skill numbers (w13): Plot 4 dps, Candles 6 dps every 3 s, Pallbearers 56, Ravens 34, Wheel 14, Arc 25, Nails 16 every 0.95 s, Hound bite 115.
  - Warden Guard: reach 3.4, 6% per enemy, 25% cap per Iron skill, 75% overall. Lamplighter lantern: reach 2.6, mend 0.6 a second.
  - Open Gate's line says what it does: "Twice the dead, twice the shards. You level up faster."
- **Why:** the user found that the dead spawned all round at once, so play stayed in a small circle. A 90° way out is now open in 64–84% of seconds, against 5–56% before, and every driver covers more ground.
- **Open:** the plain Warden reaches dawn on 7 of 30 nights, Plot carries about half of most builds, and surrounds leave no readable gap. All three go to w14-balance.

- **Held (w14, end of night):**
  - **The surround gap (branch ws/w14-surround-gap):** each ring leaves one 72° way out on the open side. It works, but on its own it tips class parity: a kiting Warden reaches dawn on 17 of 32 nights against the Lamplighter's 26. It needs a Warden tune before it lands.
  - **The balance commit on ws/w14-balance:** it meets its targets (plain Warden 10 of 30 dawns, no skill's mean share over 40%) but breaks 8 checks. It waits for a tuning pass.

## D-033: Share cards carry a picture of the game
- **Decision:** the page has Open Graph and Twitter tags, plus a 1200×630 `public/social.jpg` and a 180×180 `public/apple-touch-icon.png`, as in Hearthwild and The Last Rune. `pnpm social` makes both from the game itself: the card is the title screen with the menu hidden, and the icon is the headstone favicon. `scripts/social/social-embed.test.ts` checks the tags and the image sizes.
- **Why:** a shared link showed no picture and no description. These are the only image files in the repo. They are captures of procedural art, made by a script, not hand-made assets, so non-negotiable 4 still holds for the game itself.

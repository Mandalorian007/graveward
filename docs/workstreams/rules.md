# Rules: the pacing pass (w3-pace)

Lane: `games/graveward/rules/*` (spawning, waves, difficulty, movement feel), `games/graveward/content/night.ts`, `docs/design/game-design.md`. The numbers live in the design doc; this is the log.

## What was wrong

The owner played and said "there are like no enemies". Measured on the build before this pass (bot, 8 seeds, and a keyboard night in the browser): the first kill came at 7 s (median), 3 kills by 10 s, 81 by 1:00, the first level at 25 s, and about 12 dead on screen in the first ten seconds, many of them walking in from far off. A critic's hand-played night then added: kiting is the natural play and it was dull (life at 100% for nine minutes, then gone in ten seconds), level 3 at 67 to 84 s, 100+ shards left lying, level 19 at dawn.

## What changed, as the player sees it

- **0:00.** Ten shamblers are already climbing out in a ring round you. The first falls at about 1.2 s. They die to one blow, walk at 2.1 m/s and touch for a fifth of their damage, so the first half minute is safe because the dead are weak, not because the yard is empty.
- **The dead come from the edge of the screen**, on every side, 0.8 to 3.2 m past it. `rules/view.ts` mirrors the night camera so the director knows where the edge is. Strays left far behind sink and rise again at the edge.
- **Each minute has a name, a count, a mix and set pieces** (`content/night.ts`; the table is in the design doc). Rings rise round you in sight; packs come in as a wedge from one side; the count drops for the last seconds of each minute and before a knight, then steps up.
- **Wraiths catch a runner.** 4.6 m/s at dusk against your 5, faster than you from about 2:50. They arrive at 1:00 in a pack.
- **Levels come fast, then steadily.** A second skill at 6 to 12 s, level 5 by 0:30, 8 or 9 by 1:30, 24 to 26 at dawn. Shards follow a walking warden, so a lap leaves nothing behind (never more than 28 loose).
- **The warden has weight.** Movement eases in over about a tenth of a second and slides 0.2 m to a stop. Pushing the fence no longer plays the walk.
- **The yard is 40 m to the fence** (was 30), eight seconds on foot, with eight more stones, trees and braziers in the outer band.
- **One Grave Knight at a time** before dawn, and two reliquaries never open within 25 s of each other.
- **Low life is a place you can stand.** Mercy after a hit 0.9 s (was 0.5), regeneration 1.2/s (was 0.5), ×3 under 40% life.

## Measured, before and after

Headless, the real rules, median over 8 seeds. "On screen" is the mean count inside the camera footprint over the bucket.

| Bucket | Before (bot) | After (kiter) | After (bot) |
|---|---|---|---|
| 0:00–0:10 | 12 | 14 | 16 |
| 0:10–0:30 | 19 | 27 | 28 |
| 0:30–1:00 | 16 | 24 | 26 |
| Minute 2 | 28 | 34 | 36 |
| 3 | 32 | 36 | 40 |
| 4 | 48 | 44 | 54 |
| 5 | 55 | 46 | 63 |
| 6 | 65 | 63 | 75 |
| 7 | 73 | 88 | 99 |
| 8 | 92 | 121 | 109 |
| 9 | 77 | 132 | 150 |
| 10 | 80 | 136 | 171 |

The on-screen means for the first minute are only half as much again as before. What changed more is how fast they die and are replaced: kills by 0:10 went from 3 to 16–18, by 1:00 from 81 to 180–255, by dawn from about 5,300 to 8,000–9,400.

| | Before | After |
|---|---|---|
| First kill | 7.0 s | 1.2 s |
| First level | 24.7 s | 8.1 s (worst 11.7 s) |
| Bot nights won | 5 of 8 | 15 of 20 (deaths at 350, 388, 466, 482, 517 s) |
| Boss fight | | 30–107 s, median 56 s |
| Level at dawn | 22 | 26 (bot), 24 (kiter) |
| Kiter, 10 seeds | | 3 won, 3 alive at 12:00, 4 died between 5:23 and 6:40 |
| Casual driver | | 5 of 8 won |
| Standing still | | none dead before 0:30; 7 of 10 dead between 1:42 and 2:40 |

In the browser (keyboard schedule through Playwright, 1280×720, seed 1):

| Time | Before: kills, level, life | After: kills, level, life |
|---|---|---|
| 0:03 | 0, 1, 100 | 2, 1, 100 |
| 0:10 | 5, 1, 96 | 20, 3, 99 |
| 0:30 | 43, 3, 100 | 100, 5, 100 |
| 1:00 | 103, 5, 78 | 259, 7, 99 |
| 1:30 | 206, 7, 51 | 536, 9, 78 |
| 2:00 | dead at 1:54 | 821, 11, 32 |

Seeds 2 and 3 after: 99 and 79 kills at 0:30, 220 and 180 at 1:00, life 38 and 44 at 2:00. Seeds 2 and 3 before: 37 and 33 kills at 0:30, 95 and 88 at 1:00, dead at 1:20 and 1:29. The same keyboard schedule died inside two minutes on all three seeds before and lives through it on all three now, though at 32 to 44 life: the schedule walks straight lines through the crowd and takes no care. 667×375 seed 1 tracks 1280×720 (same 16:9 footprint). The keyboard schedule stops at 2:00; later minutes were watched with the bot only.

The bot in the browser, seed 1 (the dev bot route does not die, so this shows the screen and the kill pace, not survival): kills at 1:00, 5:00, 8:00 and 9:55 were 85, 2,059, 5,021 and 6,969 before and 271, 3,500, 7,237 and 10,214 after; level at 9:55 was 25 before and 26 after. At 5:00 the ring of 44 stands round the warden; at 8:00 the crowd fills the frame to the fence. One still at 5:00 shows life as "111 of 110"; I did not trace it.

Read cold from the stills: at 0:03 the ring is plain and reads as "they are coming for me"; at 0:30 a pack of a dozen walks in from one side; at 0:50 about eighteen are in sight; at 1:30 the ring and a pack overlap and the screen is busy. Stills taken on the minute (1:00, 2:00) land at the bottom of the lull and show seven to twelve dead: that is the designed breath, but it is the thinnest the screen gets and is worth a look by the owner.

## The cap

`NIGHT.aliveCap` = 480, in `rules/director.ts`. It is the one number. A plain night asks for 340 in the last minute and peaks near 400 with a set piece; the Open Gate reaches the cap. The enemy store holds 640. I did not measure frame time: the perf lane should say whether 480 holds on an integrated GPU, and turn this number if not.

## Movement review

- Hero 5 m/s. Shambler 2.1 (42%), brute 1.5 (30%), wraith 4.6 (92%), knight 2.0; the common dead gain 30% by dawn, so wraiths pass the hero at about 2:50 and shamblers end at 2.7.
- `moveHero` eases velocity to the stick with a 0.05 s time constant (0.04 s to stop), integrated exactly so one long frame and many short ones agree. From rest: 4.3 m/s after 0.1 s, 0.25 m behind an instant start over any run. Releasing the stick slides 0.2 m.
- `moving` is true only when the feet covered at least a fifth of full speed, so the walk does not play against the fence. Velocity is clipped to what the wall allowed.

## The PM's five items

1. **Kiting.** Added `kiteInput` (`rules/bot.ts`) and `rules/pace.test.ts` holds the night to it. Met: second skill by 15 s (8 s), level 5 by 90 s (by 30 s), 22+ at dawn (24), loose shards under 30 (28). **Partly met: life dips every minute.** The kiter's lowest life is 66 to 91% in minutes 2 to 6 and the test holds that; in minutes 7 to 10 a build that has survived barely gets touched (90 to 95%). The test says so and does not assert it.
2. **Movement.** Done, above.
3. **The yard.** `ARENA_RADIUS` 30 → 40 in `rules/yard.ts` (C17, PM-owned, changed on the PM's suggestion), with eight more obstacles.
4. **Reliquaries.** `RELIQUARY_GAP` = 25 s; plus one knight at a time.
5. **The rite at dusk.** `RunOptions.rite?: RiteId` (additive, in `rules/types.ts`, documented in `docs/architecture.md`), and `ritesFor(seed)` to list what to offer.

## Tests

- New: `rules/pace.test.ts` (16 tests): on-screen and alive counts per bucket across seeds 1–8 for two drivers, rising minute on minute, under the cap; first kill, levels, shards, life cost; spawn distance from the screen edge; movement; reliquary gap; the rite option.
- Changed: `rules/review.test.ts` standing-still is now "lives past 0:30, dead inside three minutes on most seeds"; `rules/sim.test.ts` first chain bound moved from 3:00 to 3:30, because fodder that dies in one blow gives a chain fewer bodies to land on.

## An edit outside the lane

`tests/e2e/night.spec.ts` (the shell lane's) failed on this branch: three tests answered the first level-up at 16× or 32× speed and then expected no choice to be pending. Levels now come a couple of seconds of play apart at the start, which is under a tenth of a second at that speed, so the next choice was already open. I changed four lines: two tests now ask for level 2 instead of "no level-up pending", and the phone test runs at 2× with the bot answering later choices before it pauses. Nothing they check about the panels changed. Green three runs in a row. The shell or UI lane should look at it, since the dusk flow will touch the same file.

## Requests

- **Scenes (night camera):** take distance, pitch, yaw and field of view from `rules/view.ts` (`VIEW`) or keep them in step by hand. If they drift the dead will pop in on screen or walk in from too far.
- **Scenes / UI:** the footprint assumes 16:9. On a taller window (phone portrait, 4:3) the dead will rise in sight at the top and bottom. Either letterbox or pass the aspect to the rules (would need a contract field).
- **fx (`fx/fake-view.ts`) and art (`art/horde.ts`)** repeat `arenaRadius: 30`. Read `ARENA_RADIUS`.
- **Art (yard):** the fence and ground need to reach 40 m; eight new entries in `YARD_OBSTACLES`.
- **fx test** (`fx/fx.test.ts`) leans on one seed (2) reaching boss rage with an immortal bot. It passes, but it is sensitive to tuning; a few seeds with "most" would be sturdier.
- **UI:** pass `rite` in `RunOptions` from the dusk step and offer `ritesFor(seed)`.
- **Perf:** confirm 480 alive.
- **PM, for `docs/DECISIONS.md`:** yard radius 40; mercy 0.9 s, regeneration 1.2/s and the second wind; shards drift to a walking warden; one knight at a time; the Bell-Eater at 7,000 life (was 9,000; the hide still fixes the shortest fight near 27 s); late toughness ×13 at dawn (was ×8); first-chain bound 3:30.

## Still wrong, worst first

1. **The last four minutes do not threaten a strong build.** The screen is full (120 to 170 on it) but life stays above 90% for a kiter who got that far. Making the late dead tougher starves weak builds of kills and levels, so it needs a different lever: a ranged or lunging kind, which is new enemy behaviour and new art.
2. **Outcomes split by build.** Four of ten kiters die between 5:20 and 6:40 while the rest finish untroubled. The middle of the night is the wall, not a ramp.
3. **Standing still lasts too long for some seeds** (three of ten still up at 3:20), since the second wind holds a guard-heavy start.
4. **The first chain comes about 30 s later** than before.
5. **Weak builds' boss fights run past 100 s** (longest 107 s; the goal was 45 to 90).

## Not verified

- Frame rate at the new counts.
- Minutes 2 to 10 by hand: the keyboard schedule covers 2:00; the rest is the bot in the browser and headless drivers.
- The yard at 40 m in the browser beyond what the stills show (the fence is in shot and in the right place in the stills I read; I did not walk the whole rail).
- Any aspect other than 16:9.

---

# Round 2 (w3-pace2): lulls with the dead in them, a late night that bites

Branch `ws/w3-pace2`. Item (1) of the round, the radius fallout, moved to the map lane part-way through; see "Edits outside the lane".

## What changed, as the player sees it

- **A lull is fewer, not none.** The night now holds a number of the dead inside the camera's frame, not only a number alive in the yard (`NightStage.screen`: 50 in minute 1, 88 in minute 5, 175 in minute 10; 80% of that in a lull). When kills or a fast walk empty the frame the dead come up four times as fast, just inside the rim of the screen, in sight. Minute 1's emptiest lull moment went from 6 of the dead (worst seed) to 23; minute 5's from 5 to 48.
- **Running meets the dead.** 60% of the crowd rises ahead of a walking warden.
- **Wraiths lunge.** A wraith 3 to 8 m off stops, shows the charge lane for 0.9 s, and goes down it. Before 6:00 only at a warden who is standing still: that is what now ends a standing player between 1:10 and 1:34 on every seed (it was 7 of 10 by 2:40). From 6:00 at anyone, aimed ahead of your walk, so a straight line stops being safe. No new body: it is the wraith, and the lane is the Bell-Eater's `charge` telegraph, narrower.
- **Pinned wears off.** Nothing is held more than 3.5 s at a stretch, and it cannot be pinned again for 2 s. At 8:00 the bot stood at full life inside a ring of 400 Pinned dead; the pin skills refreshed their pins for ever. This is a change to the state (skill side), not the horde. The share of the dead Pinned late is still 37%: they are held in turns, not for good.
- **The dead hit softly for longer and harder at the end.** There are about twice as many on screen in the first five minutes, so the soft start now runs to 6:00 (was 1:30), life grows slowly to the middle of the night and steeply after (×2.1 at 5:00, ×14 at dawn), and damage is ×2.3 at dawn (was ×1.8). Set pieces between 4:30 and 7:00 are smaller.
- **Life reads true.** Full life is a whole number in the rules, so the HUD cannot show "111 of 110".
- **The Bell-Eater** has 8,400 life (the fuller night levels the warden to the same 26, with XP per level raised to match) and never uses the same attack three times running when another is in reach.

## Measured (eight seeds, 1 to 8; merged main before, this branch after)

Fewest dead in frame during each minute's lull, after 0:20, worst seed / median seed:

| Minute | Before, kiter | After, kiter | After, bot |
|---|---|---|---|
| 1 | 6 / 14 | 23 / 30 | 25 / 30 |
| 2 | 12 / 20 | 24 / 34 | 24 / 35 |
| 3 | 10 / 19 | 27 / 41 | 37 / 40 |
| 4 | 7 / 23 | 37 / 41 | 33 / 47 |
| 5 | 5 / 17 | 48 / 53 | 38 / 54 |
| 7 | 19 / 31 | 60 / 64 | 41 / 62 |
| 10 | 38 / 74 | 98 / 111 | 96 / 113 |

The fewest in frame at any moment after 0:20, per seed: 25, 30, 28, 28, 19, 28, 23, 26 (before: 5, 10, 6, 10, 4, 7, 7, 6).

Mean in frame per minute, median seed, kiter: 42, 53, 56, 65, 75, 81, 92, 109, 139, 161 (before: 23, 35, 35, 46, 46, 59, 86, 123, 124, 161).

| | Before | After |
|---|---|---|
| Standing still, ten seeds | 7 of 10 dead by 2:40, three alive at 4:00 | all ten dead between 1:10 and 1:34 |
| Kiter deaths | 4 of 8, at 4:25, 6:44, 6:52, 7:19 | 4 of 8, at 5:24, 7:21, 7:25, 9:44 |
| Bot deaths | 1 of 8 | 3 of 8, at 7:06, 7:22, 9:50 |
| Twenty bot nights (`sim.test.ts`) | 15 see dawn | 13 or more see dawn (the test's floor) |
| Kiter life under 60% twice in minutes 7 to 10 | 1 seed of 8 | 1 seed of 8 |
| Kiter's lowest life, median seed, minutes 2 to 6 | 83, 85, 59, 63, 74% | 99, 98, 95, 95, 96% |
| Kiter's lowest life, median seed, minutes 9 and 10 | 96, 100% | 85, 80% |
| Median level at dawn | 24 | 26 |

## The targets, plainly

- **Floor of about 25 at minute 1: met** (median 30, worst seed 23). **About 60 by minute 5: not met**: median 53, worst 48 (kiter) and 38 (bot). Raising the floor further put the kiter's deaths back in the 5:00 to 7:00 wall, so it stops here.
- **A standing player dies before 2:00 on every seed: met**, and held by a test.
- **Kiter life under 60% twice in minutes 7 to 10 on most seeds: not met** (one seed of eight). The last two minutes do cost a strong build life now (median low 80 to 85%), minutes 7 and 8 do not.
- **The 5:20 to 6:40 death cluster softens: partly.** The same four kiter seeds still die, on average about 70 s later (two of them now at 7:21 and 7:25, one at 9:44). The night still splits into builds that are never touched and builds that die.

## Is Pinned freezing the night?

Yes, it was. Coffin Nails and Grasping Plot re-pin faster than a pin runs out, so late in the night a third or more of the yard stood Pinned without end and nothing reached the warden. The fix is on the state: 3.5 s at most, then 2 s free (`PIN`, `rules/world.ts`). Removing the rule in an ablation (kiter, eight seeds) changed deaths little either way, so it is not what kills weak builds; it is what lets the late dead move at all.

## The far larger yard

What the director does now depends on the camera and the hero only:

- The floor counts the dead in the camera's frame (hero plus the camera's lead). Rises are placed from the edge of that frame. The yard only says "not past the fence" (`World.yardRadius`, a field so a test or the map lane can move it).
- The spatial grid is centred on the hero (88 m across) and no longer reads the yard's size. It had a bug that showed only near the fence at 40 m: queries past the grid's edge found nothing. Fixed.
- Reliquaries are spaced in time (25 s), not distance. Shards drift to the hero wherever they fell.
- `pace.test.ts`, "a far larger yard": the same four seeds at radius 40 and at radius 110 (7.5 times the area), kiter and bot: the mean in frame over the first three minutes is within 15%, and the lulls hold the same floor.

Still tied to the yard's shape, for the map lane: `collide(..., yardRadius)` in `motion.ts` and `director.ts` assumes a circle (a non-round yard needs an `inYard(x, z)` and a `pushIntoYard` in `rules/yard.ts`, and I will call those instead); `SHRINE_PLACES` and `YARD_OBSTACLES` are fixed coordinates near the middle; the kiter laps at half the radius and the bot reads `view.arenaRadius`; `run.ts` fills `view.arenaRadius` from the constant.

## What would make travelling worth it (proposals, none built)

1. **Districts that are held.** Each quarter of the yard (the chapel, the potter's field, the gate, the old rows) has a Grave Knight standing in it with its own pack from dusk. They do not chase past their border. Kill it and the reliquary is there, on the ground, where it fell. This turns "a knight every 90 s, wherever you are" into "there are five knights in the yard; go and get them, in the order you choose". The timed knight stays as the one that comes for you if you never go.
2. **Bells to silence before dawn.** Four small bells hang in four corners. Each one you stand under for 3 s (as a grave is sealed now) takes one thing from the Bell-Eater: a tenth of its life, its rage summons, the third slam. The boss is then a sum of what you did with the night. The HUD's dawn clock shows the bells still ringing.
3. **Something that pulls.** The nearest unclaimed thing (held district, bell, font, open grave) shows as a pale mark at the edge of the screen in the direction to walk, and the yard's lamps on the path toward it burn. No map needed.
4. **Something that pushes.** The ground remembers: the longer you fight within about 15 m of one spot, the more open graves break out there (they already exist, and sealing them already pays). Standing your ground is a choice with a price; moving on is the relief.
5. **Shrines that are spent stay spent, and the next is far.** Fonts and shrines are placed by district, not near the middle, so healing is a walk through the dead and not a step back.
6. **Packs with a home.** Brute packs rise at the district's landmark and walk from there, so the player learns where the heavy dead come from and can choose to be elsewhere.

What I would need from the map lane for any of these: district polygons or centres in `rules/yard.ts`, and `inYard`.

## Edits outside the lane

- Committed before the scope change (commit "Yard radius: the art test, the horde and the fake view read it from the rules"), three files that are now the map lane's: `art/art.test.ts` (reads `GROUND_SIZE` instead of a hardcoded 160), `art/horde.ts` and `fx/fake-view.ts` (`arenaRadius: ARENA_RADIUS` instead of 30). A few lines each; nothing since. Because of the first, the ground-bake test **passes on this branch**; the map lane should expect a conflict there and may drop my edit.
- I did not edit `rules/yard.ts` or the yard art, and did not shoot the yard at 40 m (dropped with item 1).
- `rules/promise.test.ts` (in lane): the ravens test held a pin for 5 s; now 3 s, under `PIN.most`.

## Requests

- **HUD (`ui/hud.ts`, near the life readout):** life is shown with `Math.ceil(hp)` over `Math.round(hpMax)`. The rules now keep full life whole, which removes "111 of 110", but showing `Math.min(ceil(hp), round(hpMax))` would make it impossible.
- **fx:** a wraith's lunge is a `charge` telegraph with `r` 0.7 and `len` 9 (the Bell-Eater's is 1.6 and 14). It draws correctly today as a thin white lane. A wraith in its windup has speed 0 and faces down the lane; a crouch or a flare on the wraith itself would help the player find which one is coming.
- **Audio:** a short cue when a lunge windup starts (there may be four at once late).
- **Map lane:** `inYard(x, z)` / `pushIntoYard(p, r)` in `rules/yard.ts`; shrine and font places per district; keep `VIEW` in `rules/view.ts` as the one camera truth.
- **fx test** (`fx/fx.test.ts`) still leans on seed 2 showing every boss warning. It failed this round on dice (no toll in a 43 s fight); the Bell-Eater's new "never three the same" rule makes it sure, not lucky.
- **PM, for `docs/DECISIONS.md`:** the on-screen floor; the wraith's lunge; Pinned 3.5 s at most then 2 s free; soft start to 6:00; life ×14 and damage ×2.3 at dawn; XP square term 2.7; the Bell-Eater at 8,400 and no attack three times running; the practice yard at 6:00 toughness.
- **Perf:** more of the dead are in frame all night (175 at the end, peaks over 220 for the bot). Not measured in the browser this round.

## Tests

`rules/threat.test.ts` (new): the lunge warns and hurts; the slowest warden walks out of it after a 0.5 s reaction; it never starts on a walking warden before 6:00; a pin calls it off; pin fatigue; whole life. `rules/pace.test.ts`: the lull floor on eight seeds for kiter and bot (worst and median per minute), the far larger yard, new rails for the count in frame, the rim rule for rises. `rules/review.test.ts`: standing dies inside two minutes on every seed.

## One night on the keyboard (seed 6, real time, died at 6:03)

How it was driven, honestly: a script held W, A, S and D in a browser at normal speed, in legs of 10 to 16 seconds that I chose from a paused still after each leg. Cards were taken by the bot's picker. So the route is a person's but the reflexes are not: nothing dodged inside a leg. Stills are `docs/design/screens/local/w3-pace2/hand-s6-NN-tSSS.jpg`.

- **0:00 to 1:00.** Never empty. About a dozen dead at 0:10, a column of forty coming down the path by 0:40, a first pin on a group by the chapel at 0:24. Life sat at 99 to 100. Five cards in 24 seconds is fast; the fifth skill was on the bar before the first minute ended.
- **1:00 to 2:00.** I stood still for nine seconds on purpose at 0:59. A wraith's lane drew straight through the hero, and standing cost 30 life in four seconds. It read at once as "that lane is for me". Walking again, a second lunge caught me at 1:36 (49 of 100) because the leg stopped for two seconds. A level-up brought life back to full at 1:40.
- **2:00 to 3:00.** The quiet minute. Thirty to forty dead in frame the whole time and nothing able to hurt a walking player: life 98 to 100. It looks busy and feels safe. This is the dullest stretch.
- **3:00 to 4:00.** The Grave Knight arrives at 2:25 and the screen fills behind it. Pressed against the east fence at 3:07 with fifty dead on the open side: 88, then a slow bleed to 77, then a three-second stop at 3:34 cost 30 more. 41 of 100 at 3:52 with a lunge lane under my feet. The first minute that felt dangerous.
- **4:00 to 5:00.** A heal at 3:55 (back to 90) took the fear away, then a steady bleed, 83 to 50, with the knight still alive behind a crowd. I could not tell from the stills what was hitting me: no single hit, no lane, just touches in a crush.
- **5:00 to 6:03.** Brutes. By 5:54 a wall of thirty or more brutes filled the top right of the screen, and life went 50, 35, 27, 17. I ran down and left and they caught me anyway: "A Brute's touch killed you", 6:03, level 19, 5,780 slain, three kinds of chain found.

What it tells me. A night walked without dodging dies in the same 5:20 to 6:40 window as the simulated deaths, to the same thing: brutes arriving faster than a mid build clears them. The kiter gets through that window because it never stops; a person will stop. The lunge is the best new thing in the night. Minutes 7 to 10 were not reached by hand.

## Gate

- `NODE_ENV=development pnpm check`: pass, 33 files, 573 tests. `art.test.ts` "the ground bake" passes on this branch only because of the out-of-lane commit named above; the map lane owns it now.
- `pnpm build`: pass, `check-dist` ok.
- `pnpm test:e2e`: **23 pass, 1 fails.** `tests/e2e/hero.spec.ts` "the Warden in open ground is his lit body at every facing, never a wash" fails every time, alone or in the suite (six runs): bright steel 502 to 596 where it wants over 600, or the tinted share 0.78 to 0.82 where it wants over 0.85. It is the hero lane's dev scene and reads no pacing rule. It fails the same way with main's `art/horde.ts` put back, so my radius edit is not the cause. I did not run it on main itself. Left red, not skipped.
- Run e2e without `NODE_ENV=development`: with it set, the preview build keeps the dev routes and `check-dist` rightly refuses it.

## Still wrong, worst first

1. **The night is decided between 5:20 and 6:40, not at the end.** Four of eight kiters and the keyboard night die there (about 70 s later than before, no fewer). The brute pack at 6:00 on top of the stage change is the cause. The softening target is not met.
2. **A good mover is barely touched from 2:00 to 8:00.** The kiter's median low is 95 to 100% in those minutes; merged main had 59 to 85%. The soft start to 6:00 that makes the floor fair also removed the bite. The keyboard night was hurt, but by standing, not by the horde.
3. **Late threat is short of target.** The kiter dips under 60% after 6:00 on three of eight seeds and twice on only one. The bot on seed 4 in the browser ended at full life, level 25. The empty middle is gone (the ring now presses in) but a strong build still shrugs.
4. **Minute 5 lull is about 50 in frame, not 60** (kiter 48 worst, 53 median; bot 38 worst).
5. **The crush hides the cause.** In minutes 4 to 6 by hand, life drained with no readable source. This needs the view (hit flashes on the dead that touch you), not the rules.
6. **Five cards in the first 24 seconds** is a lot of reading for a new player while the first dead arrive.

## Not verified

- Frame rate with the higher counts in frame. Nothing was measured in a browser this round.
- Real hands. The keyboard night was legs of held keys, not live play.
- Minutes 7 to 10 and the Bell-Eater by keyboard; only the bot's stills cover them.
- The lunge's sound, and whether four lanes at once late can be read.
- The yard at radius 40 was not shot; that passed to the map lane.
- Screens other than 16:9: the floor counts a 16:9 frame.
- The far larger yard only as a number in the rules (2.75 times the radius); no non-round yard exists to test against.

## 2026-12-14 · Wave 4: three new skills (ws/w4-skills)

Fence Line (Iron), Censer (Candle) and Restless Hound (Bone). They are dealt with the nine (DEALT_SKILLS is now 12). Each has rules, content, a procedural look (`fx/wave4.ts`), sound, a glyph, three chains, six ranks and an Oath, and every card line is checked in `promise.test.ts`. The lane was started by an agent that hit its limit (commit 3f28780) and finished by a second.

**What each does, as the player sees it**
- **Fence Line** leaves Pinned. A row of silver iron pickets bursts up across the thickest of the dead, or across a brute that comes within 6 m. The row spears and pins what it lands on, and the common dead cannot cross it while it stands. Numbers: 85 damage, every 2.5 s, 7 pickets (11 at rank 3), stands 2.5 s. *Why it leaves Pinned:* three skills cash Pinned in and only two leave it. A pinned row is also the shape the Wheel and the coffin want.
- **Censer** uses Candlelight. Pale thuribles orbit you and leave dark ash smoke that slows the dead. Smoke over candlelight catches fire in the Candlelight amber ("Smoke and flame"). Damage 16.
- **Restless Hound** uses Fresh graves and Named. A bone-white quadruped runs down the toughest common dead and drags it back. Bite 95. It now drops its prey 3.2 m out, not at your feet, and the prey stays dazed for 2 s. At 1.9 m and 1 s it was feeding "A Brute's touch" deaths.

**Rule found while tuning.** At rank 1 a fence must not stand longer than its cooldown. A row that never comes down makes standing still safe: review.test "standing still does kill you" failed on seed 4. Rank 4's +2 s does make a lasting wall, and that is the reward.

**Balance (bot, `scoreCard` picks)**
- Branch, 20 `night-N` seeds: 13/20 see dawn, the same as the old 9-skill pool on these seeds (13/20). 15/20 reach 10:00.
- Merged with main b366bbc (pace3), 40 `bal-N` seeds: 15/40 see dawn, against 12/40 for main alone.
- How each skill did when the bot took it:

| Skill | Tree | Nights taken | Dawn | Share of damage | Mean rank |
|---|---|---|---|---|---|
| Fence | branch | 7 | 2 | 31% | 3.9 |
| Hound | branch | 3 | 2 | 33% | 6.0 |
| Censer | branch | 1 | 1 | 4% | — |
| Fence | merged | 20 | 5 (25%) | 18% | 1.9 |
| Hound | merged | 12 | 4 (33%) | 19% | 4.2 |
| Censer | merged | 5 | 3 (60%) | 6% | — |

- On the merged tree, for comparison: Plot 42%, Arc 71% and Wheel 14% dawn rates. Viable, none dominant.
- The bot likes the fence for its Pinned chains, so it is the most-picked new skill. It is also the one most often stuck at rank 1.
- The censer is rarely dealt into a build that has candles. Its numbers are thin.

**Gate (branch):** `NODE_ENV=development pnpm check` passes (33 files, 614 tests). Plain `pnpm build` passes (check-dist ok). Plain `pnpm test:e2e`: 24 passed, none skipped.

**Merge note for the PM**
- `git merge-tree` shows one conflict, in the `fx/index.ts` imports. Keep both lines (`createWave4` and main's `createWeight`).
- The merged tree typechecks.
- On the merged tree, main's `pace.test.ts` "the danger of the night" fails at every fence damage I tried. The cause is that the 12-skill deal reshuffles the 8 walker seeds, so each value flips a different 8-seed threshold. Main alone passes all 23 pace tests.

| Fence damage | Failing pace tests on the merged tree |
|---|---|
| 75 | minute 5 low 0.48 < 0.55, and deaths spread 3 < 4 |
| 85 | minute 8 low 0.907 > 0.90, and deaths spread 3 < 4 |
| 95 | minute 8 low 0.909 > 0.90 only |
| 105 | minute 8 low 0.94 > 0.90 only |
| 115 | minute 8 low 0.93 > 0.90 only |

- Main's sim and review tests pass on the merged tree.
- Those thresholds belong to the pace lane and were measured on the 9-skill pool. They need re-measuring with 12 skills dealt. I did not edit them.

**Edits outside rules/skills** (all additive):
- `rules/types.ts`: SkillId gains three ids (contract, additive).
- `rules/world.ts`: SKILL_ORDER.
- `content/skills.ts`
- `content/content.test.ts`
- `fx/index.ts`
- `fx/parts.ts`
- `fx/wave4.ts` (new)
- `audio/bank.ts`
- `audio/route.ts`
- `ui/glyphs.ts`
- `rules/skills/skills.test.ts`
- `rules/promise.test.ts`

**Proposed for DECISIONS.md (PM):**
- "Wave 4 deals Fence Line, Censer and Restless Hound with the nine. Fence leaves Pinned (it does not use it). Hound drops its prey short of the hero."
- "A ground skill at rank 1 never stands longer than its cooldown."

**Played in the browser** (`?scene=night&seed=N&bot=walk`; the bot takes the skill first and ranks it at every level-up; shots about 2.5 s after ranks 1, 3, 5 and the Oath, in `docs/design/screens/local/w4-skills/`, git-ignored):
- Fence Line, seed 5 (Oath at 3:44, 2079 slain, life full): silver picket rows, the dead caught in them marked blue, the Oath row crossing the pack.
- Restless Hound, seed 17 (Oath at 1:16): a white bone quadruped that runs at the pack, bites and drags prey back to the Warden.
- Censer, seed 19 (Oath at 3:21): two pale thuribles circle the Warden on chains, grey smoke behind them, candle flames where the smoke has passed.

**Frame time at the Oath** (headless Chromium, software WebGPU, two captures running at once; 5 s at speed 1): fence 71 frames (median 83 ms), hound 81 frames (67 ms), censer 95 frames (67 ms). This renderer cannot reach 60 fps, so the numbers compare the skills with each other and say nothing about a real GPU. A coffin-nails baseline died at 9:18 before its Oath, so there is no like-for-like control. The fx pool is allocated at setup; `update`/`render` do not allocate.

**Not verified:** frame time on an integrated GPU; real hands.

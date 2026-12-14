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

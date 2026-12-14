# Game design: the numbers

Every number the night runs on, as the rules use it today. The source of truth is the code; each section names the file and the constant block, so this page can be checked against it. Distances are metres, times are seconds, the sim steps at 1/60 s.

## The hero (`rules/world.ts`, `HERO`)

| What | Value |
|---|---|
| Speed | 5 m/s (times `Modifiers.moveSpeed`; 4.4 with Pallbearer's Tread, the slowest there is) |
| Getting up to speed | eases toward the stick with a 0.05 s time constant (86% of full speed in 0.1 s, 0.25 m lost over a run); stopping uses 0.04 s and slides about 0.2 m |
| Life | 100 × `Modifiers.maxLife`, +10% per elite killed under the Rite of Mourning |
| Body radius | 0.5 |
| Mercy after a hit | 0.9 s, no contact damage |
| Mending (`mend`) | 2.4 life per second at the edge of death, falling in a straight line to nothing at full life. Hits add up: steady harm settles you at a level you can read on the bar, and the last of your life comes back fastest. It was a flat 1.2 a second (three times that under 40%), which paid back every hit of the middle of the night |
| Guard reach | 2.4 m |
| Guard per nearby enemy | 3% per Iron skill owned |
| Guard cap | 15% per Iron skill, 45% at most |

`moving` in the view is what the feet did, not what the stick asked: pushed against the fence or a stone the warden is standing (`rules/motion.ts`, `moveHero`). The yard is 40 m from the middle to the fence (`rules/yard.ts`, `ARENA_RADIUS`), eight seconds on foot.

Guard is damage reduction from the dead pressed against you, and only Iron skills (Arc, Nails, Wheel) grant it. `guard01` on the HUD is the live reduction. Death ends the night: a `death` event, then `Pending: ended` with `won: false` and `death: { by, attack, text }`, where `text` is plain words such as "A Brute's touch" or "The Bell-Eater's slam".

A blow goes through, in order: the Grave Shroud (below 30% life you sink for 2 s and take nothing, once a minute), the Veiled Helm (the first hit from each elite misses), the Honor Guard's block (one blow every 6 s), then guard and damage. Every `hurt` event says who (`by`), with what (`attack`) and from where (`x`, `z`).

## The dead (`rules/enemies.ts`, `KIND_STATS`)

Base values at dusk. Life and damage scale with the night (see the director).

| Kind | Life | Speed | Radius | Contact damage | Shard XP | Rise / die (s) | Notes |
|---|---|---|---|---|---|---|---|
| Shambler | 10 | 2.1 | 0.45 | 6 | 1 | 0.8 / 0.6 | Fodder: many, slow, one blow each at dusk |
| Wraith | 7 | 4.6 | 0.4 | 5 | 1 | 0.6 / 0.5 | The one that catches a runner: nearly your speed at dusk, faster than you by dawn; fragile; drifts through the crowd (ghost 0.85); lunges (below) |
| Brute | 60 | 1.5 | 0.8 | 12 | 4 | 1.1 / 0.8 | Slow and heavy; knocks you back; pins hold it 70% as long |
| Grave Knight | 700 | 2.0 | 1.0 | 24 | 30 | 2.0 / 1.4 | Elite; pins hold it 35% as long |
| The Bell-Eater | 8400 | 1.6 | 1.8 | 30 | 0 | 3.0 / 3.0 | Boss; pins hold it 15% as long; its hide (below) caps how fast it can be hurt |

The store holds 640 of the dead. Every enemy goes rising, then active, then dying (`phase`), so art can show the dead climbing out and falling.

### The wraith's lunge (`rules/lunge.ts`, `LUNGE`; held by `rules/threat.test.ts`)

A wraith 3 to 8 m from you stops, shows a `charge` lane (the Bell-Eater's warning, 9 m long and 1.4 m wide) for 0.9 s, then goes down it at 16 m/s. Caught in the lane you take 2.6 times a wraith's touch (13 at dusk, about 30 at dawn), and the soft start does not soften it.

- **Before 6:00 it only goes for a warden who is standing** (slower than 1.5 m/s) and aims at where they stand. Walk and it never starts. This is what ends a standing player before 2:00.
- **From 6:00 it goes for anyone** and starts to aim ahead of your walk, up to 0.75 s ahead by 8:30: running in a straight line is then the path that fails; turn, or step out of the lane. A lunge that lands keeps the next from landing for 2 s.
- How many may lunge at once is the stage's `lunge`: 0 in the first minute, 4 through minute 6, then 1, 2, 4 and 6 for minutes 7 to 10. One starts every 2.4 s divided by that number.
- A Pinned or stunned wraith cannot lunge, and one pinned in its windup loses the lunge and the warning.
- Fairness is the same rule as every telegraph: react in 0.5 s, then the slowest warden walks out of the lane with room to spare.

### The Grave Knight (`rules/elites.ts`, `KNIGHT`)

- **Cleave:** it stops, raises its blade and shows a wedge for 1.2 s. The wedge reaches 3.8 m over a 120° arc. Anything still inside when it lands takes 22 damage and a knockback of 6.
- It starts a cleave when you are within 3.4 m. The cooldown is 2.4 s. Its first cleave comes 1.5 s after it rises.
- It rises with an `elite-rise` event. Its kill drops a reliquary.

### The Bell-Eater (`rules/elites.ts`, `BOSS`)

It rises at 10:00 with `boss: rise`, waits 4 s, then attacks every 2.6 s (every 1.7 s once enraged). Each attack is telegraphed and stands still while it winds up.

**Its hide** (`rules/world.ts`, `BOSS_HIDE`): however hard the build hits, the bell loses at most 3.5% of its full life a second, with 1.5 s of that saved up so one great blow still lands whole. A hit past what the hide allows lands for less, or for nothing (no `hit` event). The shortest fight there can be is about 27 s.

| Attack | Windup | Shape | Damage |
|---|---|---|---|
| Slam | 1.5 s | A circle of 3.0 m on your spot | 22 |
| Charge | 1.1 s | A 14 m lane, 3.2 m wide; it then charges down it at 16 m/s | 20 |
| Toll | 1.0 s | A ring that grows from it to 9 m at 6 m/s and stops; you are hit if the 0.9 m front passes you | 14 |

- **Phase two, below half life:** a `boss: rage` event fires once (`RunView.bossPhase` goes from 1 to 2), 12 shamblers rise around it, and slams come in volleys of three. The second and third slam land where you stand then, each with its own 1.2 s warning and a 2.4 m circle.
- **No attack three times running** while another is in reach: a toll breaks a run of slams or charges.
- **Fairness:** every windup leaves room for a player who takes 0.5 s to react and then walks straight out at the slowest hero speed (`REACTION`; `rules/review.test.ts` checks each shape).
- Instant kills (Death Knell, Six Feet Under, Here Lies' burst) never one-shot an elite or the Bell-Eater: they take a heavy blow of at most 250 instead (`HEAVY_BLOW`).
- Its kill sends `boss: dead`, then `dawn`, and the night is won.
- Telegraphs are in `RunView.telegraphs`. The Veiled Helm adds a `rise` telegraph where an elite will climb out, 3 s ahead; the elite still rises on time (the Bell-Eater at 10:00 exactly).

## The night (`rules/director.ts`, `NIGHT`; the plan is data in `content/night.ts`)

The night is ten one-minute stages. Each has a name, a count of the dead it keeps alive, a mix of kinds, and set pieces at fixed times. The count steps up over 8 s at the start of each minute (`stepIn`), and drops to 45% (`lullShare`) for the last 5 to 10 s of the minute and the 8 s before a Grave Knight, so every spike is heard coming.

**The floor (`NightStage.screen`, `LULL_SCREEN`).** The count alive is not what the player sees, so the night also holds a number of the dead inside the camera's frame: 50 in the first minute, 58, 66, 76, 88, 96, 104, 122, 146 and 175 after. In a lull the floor falls to 80% of that: a lull is fewer, not none. When the frame is short of its floor (a burst of kills, a fast walk) the dead rise four times as fast as usual (`floorHaste`) and climb out just inside the rim of the frame (`rimDepth`), in sight, as a ring does. The floor is counted in the camera's frame (hero plus the camera's lead) and never looks at the size of the yard. Measured on eight seeds, the fewest in frame during a lull after 0:20 (worst seed / median seed, kiter): 23 / 30 in minute 1, 24 / 34, 27 / 41, 37 / 41, 48 / 53 in minute 5, 82 / 93 in minute 9. Round 1 had 6 / 14 in minute 1 and 5 / 17 in minute 5.

Safety at dusk comes from what the dead are, not from an empty yard: ten shamblers are already climbing out in a ring round you at 0:00, they fall to one blow, they walk at 2.1 m/s against your 5, and their touch starts at 30% (`softStart`) and reaches full at 4:00 on a square curve (`softUntil`). Standing still lives past 0:30 on every seed tested and dies between 1:08 and 1:17 on all eight: the first wraiths arrive at 1:00 and lunge at a warden who does not move.

### The curve (`NIGHT_STAGES`, `NIGHT_EVENTS`; held by `rules/pace.test.ts`)

"On screen" is the mean count of the dead inside the camera's footprint over the minute, median of eight seeds, for the kiter and the bot. "Alive" is what the stage asks for.

| Minute | Name | Alive | In frame (floor) | Measured kiter / bot | Kinds | Lunges | Set pieces |
|---|---|---|---|---|---|---|---|
| 0 | The first to rise | 14 → 48 | 50 | 42 / 41 | Shamblers | 0 | 0:00 a ring of 10 rises round you; 0:30 a pack of 12 |
| 1 | Wraiths | 72 | 58 | 53 / 51 | 16% wraiths | 4 | 1:00 a pack of 8 wraiths; 1:30 a ring of 18 |
| 2 | The first knight | 86 | 66 | 56 / 55 | 18% wraiths | 4 | 2:00 a pack of 20; 2:30 the Grave Knight |
| 3 | The heavy dead | 102 | 76 | 65 / 65 | 20% wraiths, 3% brutes | 4 | 3:00 a pack of 4 brutes; 3:30 a ring of 22 |
| 4 | The yard fills | 124 | 88 | 75 / 74 | 22% wraiths, 4% brutes | 4 | 4:00 a knight; 4:30 a pack of 12 wraiths |
| 5 | Midnight | 146 | 96 | 81 / 82 | 22% wraiths, 5% brutes | 4 | 5:00 a ring of 30; 5:30 a knight |
| 6 | The long dark | 180 | 104 | 92 / 92 | 26% wraiths, 7% brutes | 1 | 6:00 a pack of 6 brutes; 6:30 a pack of 16 wraiths |
| 7 | No ground left | 230 | 122 | 109 / 117 | 28% wraiths, 8% brutes | 2 | 7:00 a ring of 44; a knight; 7:30 a pack of 10 brutes |
| 8 | The small hours | 285 | 146 | 139 / 139 | 30% wraiths, 10% brutes | 4 | 8:00 a ring of 60; 8:30 a pack of 30 wraiths; a knight |
| 9 | Before the bell | 340 | 175 | 161 / 184 | 32% wraiths, 12% brutes | 6 | 9:00 a ring of 70; 9:30 a pack of 12 brutes; a 10 s hush; the Bell-Eater at 10:00 |

"In frame" is the mean over the whole minute (the floor is what the night steers to; kills and the lull hold the mean under it). Before 6:00 the lunges are only for a warden who stands still.

About 55 to 70% of the dead alive are on screen for a player who keeps moving; the rest are the next few seconds of arrivals just past the edge.

- **A ring** rises in sight, 1 m inside the edge of the screen and at most 9.5 m out, all round you: the encirclement. Rings of more than 34 stand two deep.
- **A pack** rises together in a wedge just past one edge of the screen and walks in as a body.
- **The cap** (`NIGHT.aliveCap`, 480): the most the night keeps alive at once, whatever the minute, rite or tier. It is the one number to turn if frames run short. A plain night peaks near 400 (340 in the last minute plus its set piece); the Open Gate reaches the cap. The store holds 640.

### Danger (round 3; held by `rules/pace.test.ts`, "the danger of the night")

The measure is the kiter (a warden who walks and keeps the dead behind them) over sixteen seeds.

| | Target | Measured |
|---|---|---|
| Dawn | 50 to 65% | 8 of 16 |
| Deaths | spread over minutes 4 to 10 | 3:36, 4:39, 4:53, 5:24, 8:11, 8:21, 9:39, 9:44 (none from 5:30 to 8:00) |
| Lowest life, minutes 2 to 10, median of those still up | 55 to 85% | 74, 62, 78, 74, 73, 71, 82, 69, 56% |
| Times under half life from 7:00 | two | one on the median night |
| Standing still | dead before 2:00 | dead at 1:08 to 1:17 on eight seeds |

### Where the dead rise (`rules/view.ts`)

The rules mirror the night camera (distance 22 m, pitch 52°, field of view 40°, 16:9) and know its footprint on the ground: from your feet the screen ends 7.9 m toward the camera, 14.2 m away from it and 23 m out at the far corners. 667×375 is the same 16:9 shape, so the same footprint. The crowd rises 0.8 to 3.2 m past that edge (`edgeMin`, `edgeMax`), on every side, weighted by how much edge each side has. A walking warden meets 60% of them ahead, within 1.5 rad of the way they are going (`aheadShare`, `aheadArc`), so running does not outpace the night. The crowd rises out of sight unless the frame is short of its floor: then they climb out up to 4.4 m inside the rim, never at your feet. Nothing rises far off: the common dead left more than 5 m past the edge, unhurt and unmarked, sink and rise again at the edge (`strayPast`).

### The rest of the numbers

| What | Value |
|---|---|
| Dawn (the Bell-Eater rises) | 600 s |
| Rises per second | half the shortfall, clamped to 2 at least and 40 at most |
| Life of the crowd | a table, one number a minute (`NightStage.life`), straight lines between: ×1, 1.05, 1.2, 1.4, 1.8, 2.6, 4.2, 6.5, 9.5, 13, and ×17 at dawn (`dawnLife`); times (1 + 0.6 × tier). One power curve could not follow a build that leaps when its Oaths arrive |
| Life of a set piece | what a pack raises is tougher again than the table: × (1 + 10 × (t/600)³) (`heavy`: ×1.3 at 3:00, ×3.2 at 6:00, ×7.1 at 8:30, ×9.6 at 9:30); a ring × (1 + 3 × (t/600)³) (`heavyRing`). The trickle between is what any build cuts down; the harm of the late night comes in pieces you saw rise |
| Life of knights and the Bell-Eater | (1 + 13 × (t/600)^3.6) × (1 + 0.6 × tier), as before (`eliteRamp`, `eliteCurve`): ×14 at 10:00 |
| Damage scale | (1 + 1.3 × (t/600)^3) × (1 + 0.25 × tier) × the soft start (30% at dusk, full from 4:00): ×1.16 at 5:00, ×1.7 at 8:00, ×2.3 at 10:00 |
| Walking speed of the common dead | +30% by dawn (`speedRamp`): wraiths pass your speed at about 2:50 |
| First Grave Knight | 2:30 |
| Then | every 90 s ± 10 s; none in the 20 s before the Bell-Eater; never a second while one still stands before dawn (the next comes 14 s after it falls) |
| While the Bell-Eater stands | the field target drops to 40% |
| Exits after dawn | 15:00, 20:00, 25:00 |
| Elites after dawn | every 60 s; a set piece every 40 s |

- **Dawn:** beating the Bell-Eater opens `Pending: dawn` with leave or stay. Staying raises the tier by one: the dead get 60% more life, 25% more damage and 15% more of them. The next exit then comes at 15, 20 or 25 minutes and asks again. Staying past 25 minutes ends the night won.
- **The Rite** is sworn before the night: pass `rite` in `RunOptions` (one of `ritesFor(seed)`) and the night starts with it. Without it, it is the first pending of the night, before the first step. All three come through `Modifiers` (`computeModifiersInto`, folded only when the build changes). Salt doubles ground radius (graves, candles, plots, trenches) and halves ground duration, once. Open Gate doubles the dead on the field; each still drops its one shard, so there are twice the shards. Mourning gives every skill +10% damage and you +10% life per elite killed, for the rest of the night.
- **The practice yard** (`practice` in `RunOptions`) keeps a steady 60 of the dead at their 6:00 toughness, with no rite, elites or boss. You are healed to full below 25% life.

### Open graves

| What | Value |
|---|---|
| First | 1:15 |
| Then | every 70 s, at most 3 open |
| A dead climbs out | every 2.5 s |
| Seal it | stand within 1.4 m for 1.5 s |
| Reward | `grave-sealed`, and 4 shards of 2 XP |

## Shards and levels (`rules/run.ts`, `XP`)

- Each kill drops one shard worth the kind's XP (above).
- Shards follow you (`XP.driftAfter`, `driftAccel`, `driftMax`): a shard 1.5 s old starts toward a walking warden, gathering speed at 5 m/s² up to 11 m/s, so running a lap never leaves the night's worth behind. Stand still and they lie where they fell.
- Shards gather (`SHARD_GATHER`): past 16 on the ground a new shard joins the nearest one within a reach that grows with the count (1.2 m, plus 0.05 m for each shard past 16), and at 28 it joins the nearest anywhere. Measured: never more than 28 loose. The XP is summed, never lost; `ShardView.xp` is each shard's worth, and fx draws a gathered shard bigger and brighter.
- Shards fly home once inside `Modifiers.pickupRadius` (2.5 m), accelerating at 40 m/s². They are taken at 0.6 m.
- XP to the next level is round(4 + 3l + 2.7l²), where l = level − 1. That is 4 to reach level 2, 10 for level 3, 304 for level 11 and 1377 for level 23 (the square term was 2; the fuller screen feeds more kills). The night kills about 8,000 to 9,500 (it was about 5,300), and the curve is cut to that: a second skill at 6 to 12 s, level 5 by 0:30, level 9 by 1:30, about 24 to 26 by dawn.
- Each level opens `Pending: level-up` with three cards from `dealCards`. Reroll and banish are C13's `rerollCards` and `banishCard`. A reroll that could not change the hand spends nothing; `RunHud.canReroll` says so, so the HUD can grey the button.
- Each elite kill opens `Pending: reliquary` with `rollReliquary` (and `availableUnion`). Two never open within 25 s of play of each other (`RELIQUARY_GAP`); the second waits. A reliquary is also owed once, at once, when both halves of the union first hold rank 6; if the union is turned down it waits in the next elite's reliquary. A reliquary ends only by taking a piece (or the union); a replaced piece pays one reroll through `applyGear`.
- The order when several are owed: dawn, then level-ups, then reliquaries.

Measured over twenty bot nights (`rules/sim.test.ts`, the real build system), the median level at 10:00 is 26; the kiter's is 26.

## Shrines (`rules/shrines.ts`, `SHRINE`, `SHRINE_PLACES`)

Step within 1.5 m to use one. Each recharges after use; `ready01` climbs back to 1.

| Shrine | Where | Effect | Recharge |
|---|---|---|---|
| Font | (−20, −14) and (20, 15) | Heals 50% of your life | 70 s |
| Pyre | (13, −20) | A beam into the nearest elite within 24 m: 180 damage per second for 4 s | 80 s |
| Storm stone | (−13, 7) | For 6 s, every 0.35 s, arcs strike up to 4 of the dead within 7 m for 14 each | 60 s |

## The nine skills (`rules/skills/*.ts`)

Every skill casts itself. Damage is the base × the rank multipliers × `Modifiers.damage[trait]` × Mourning × endless ranks (+10% each). Cooldowns are multiplied by `Modifiers.cooldown` (and by Restless Boots: ×0.8 moving, ×1.25 standing). Ranks run 1–5; rank 6 is the Oath (or the Awakened Oath when chosen).

**The card text is the rule.** `content/skills.ts` holds the words; `rules/promise.test.ts` walks every card in content (each skill's first line, ranks 2–5, Oath, Awakened Oath and "uses" lines, every keepsake rank, gear item, rite, the union and the vow) and measures the sim doing what the words say. A card with no test fails the suite.

| Skill | School, trait | Damage | Cooldown | Shape |
|---|---|---|---|---|
| Gravedigger's Arc | Iron, swing | 21 | 1.3 | A 120° swing out to 3.2 m; 0.22 s swing; knockback 3. What it kills leaves a fresh grave |
| Coffin Nails | Iron, thrown | 11 per nail | 1.25 | 3 nails in a fan, 24 m/s, out to 13 m; each pins for 1.3 s and stops at the first enemy |
| Hearse Wheel | Iron, thrown | 11 (×3 on the Pinned) | 3.6 | Rolls out 9 m at 11 m/s and back at 14; radius 0.9; knockback 4 |
| Vigil Candles | Candle, ground | 7/s | 2.4 | A candle where you stand with 2.6 m of light for 6 s; 4 at once; lights the dead (Candlelight) |
| Passing Bell | Candle, toll | 12 | 3.8 | A ring that spreads to 5.5 m at 15 m/s; each toll strikes each of the dead once |
| Last Words | Candle, mark | 40 carve | 4.5 | Names the strongest enemy within 12 m; the Named take +25% from everything. With nobody new to name, it carves the Named again |
| Pallbearers | Bone, summon | 44 per slam | 2.8 | A coffin circles you at 3.2 m and slams a 2 m circle; knockback 5 |
| Grasping Plot | Bone, ground | 6/s | 4.2 | A 2.2 m plot within 9 m that holds (Pins) what walks in, for 3.5 s |
| Murder of Ravens | Bone, summon | 24 per dive | 1.7 | 3 ravens circle you and dive the dead within 10 m at 18 m/s |

### Ranks (the card's words, and the number behind them)

| Skill | 2 | 3 | 4 | 5 |
|---|---|---|---|---|
| Arc | 40% more damage | Sweeps a full half-circle (180°) | 40% more damage, and graves last longer (15 s, not 9) | A second swing behind you (0.14 s later) |
| Nails | 40% more damage | Five nails in the fan instead of three | 40% more damage, and pins hold a second longer (2.3 s) | Nails pass through the first enemy and pin the one behind it too |
| Wheel | 40% more damage | A second wheel, rolling the other way | 40% more damage, and the wheel rolls 50% farther (13.5 m) | Wheels are 50% bigger |
| Candles | Candles burn longer (×1.5) | 50% more scorch damage | Two candles at a time (the second 2.6 m behind you) | A wider pool of light (×1.3) |
| Bell | 40% more damage | The toll spreads 50% farther (8.25 m) | 40% more damage, and the toll stuns the dead for half a second | The toll knocks the dead back three steps (3 m for the common dead; heavier ones less) |
| Last Words | 50% more carving damage | Two enemies are Named at once | The Named take 50% more damage from everything, up from 25% | When the Named dies, the name passes to the strongest enemy near it (10 m) |
| Pallbearers | The coffin slams more often (every 2.1 s) | 50% more slam damage | A second coffin | A wider slam (×1.35) |
| Plot | 40% more damage | Two plots open at a time | 40% more damage, and plots stay open two seconds longer | Plots are 50% wider |
| Ravens | 40% more damage | Two more ravens join the flock (5) | 40% more damage, and dives on the Pinned hit three times as hard, up from twice | Each dive also hits a second enemy close by (within 2.5 m) |

### Oaths (rank 6)

| Skill | Oath | Awakened Oath |
|---|---|---|
| Arc | **Sexton:** fresh graves pull the dead within 3.8 m toward them (2.4 m/s) | **Six Feet Under** (Whetstone): each swing opens a 1.7 m trench for 2.6 s that swallows the common dead below 35% life (elites and the Bell-Eater are not swallowed) |
| Nails | **Nailed Shut:** a pinned enemy that dies (whoever kills it) bursts into three nails, aimed at its neighbours within 4.5 m, that fly 5 m and pin | – |
| Wheel | **Last Ride:** on the way back the wheel leaps (22 m/s) to the nearest pinned enemy within 8 m, up to six times, before it rolls home | – |
| Candles | **Wake:** standing in candlelight heals you 3 life per second | **Thousand Lights** (Tallow): candles 0.5–8 m apart join by walls of fire (12/s, up to 6 walls, rebuilt twice a second) |
| Bell | **Death Knell:** any enemy under 15% life when the toll reaches it dies outright. Elites and the Bell-Eater take a heavy blow (250) instead | – |
| Last Words | **Here Lies:** when the Named dies it bursts within 4 m for a quarter of its full life. Elites and the Bell-Eater take at most the heavy blow | – |
| Pallbearers | **Honor Guard:** the coffins shove the dead aside (shove 7, 4 damage), and every 6 s the bearers catch one blow meant for you | **Procession** (Black Ribbon): the coffins march to the nearest elite within 22 m at 7 m/s, slamming every 0.8 s, then come back |
| Plot | **Potter's Field:** anything that dies on a plot leaves a fresh grave, one at most every 0.7 s (`fieldEvery`; uncapped, the field fed itself and did half of all harm in the night) | – |
| Ravens | **Unkindness:** the flock leaves you and circles the Named (within 26 m), diving at it with a 0.3 s pause until it dies. With no Named it behaves as before | – |

If a Last Words carve itself kills, the name goes to the next strongest at once, at any rank, so a cast is never wasted.

### Union and vow

- **Funeral March** (Passing Bell + Pallbearers, both at rank 6; taken from a reliquary): owned as `{ id: 'funeral-march', rank: 6 }` in place of both. Two coffins march with the bell aboard. Each slam deals 42 in a 2.5 m circle every 2.1 s and tolls a 6.5 m ring. The toll is a plain one: both Oaths are given up, so it does not knell, stun or push. It still makes candlelight flare, rings again from the Named, and tolls twice with the Bell-Ringer's Rope. A `union` event fires when it is taken. The March is a Bone skill, so after the union the Choir no longer repeats the bell; the union card says so when you own the Choir (`UNION_NOTE`).
- **Ossuary Choir** (the vow: two Bone skills at rank 6; it takes no skill slot and is always last in `build.skills`, so count slots with `skillSlotsUsed`): two choristers walk 1.8 m behind you, 1.3 m apart. Each repeats every Candle cast (Candles, Bell, Last Words) 0.6 s later from where it stands, at 50% strength (75% at rank 2, full at rank 4; a third chorister at rank 3, a fourth at rank 5; Black Ribbon adds more). With no Candle skill they toll a small 6 m bell of their own every 5 s, and the card says "You own no Candle skills yet." A `vow` event fires when it joins the build.

### Gear, keepsakes and rites in the rules

Numbers come from `content/gear.ts` `params`, `content/keepsakes.ts` `effects` and `content/rites.ts`; the rules read them, they do not repeat them.

| Gear | In the rules |
|---|---|
| The Long Spade | Arc reach ×2, cooldown ×1.35 |
| Nailer's Hammer | Nails fly in one line, 0.35 m apart, and pass through everything |
| Veiled Helm | A `rise` telegraph 3 s before each elite climbs out; the first hit from each elite misses |
| Epitaph Mask | Last Words names an elite within 20 m first; every Named enemy drops three extra shards |
| Mourning Plate | 30% more life; taking a hit lights a Vigil Candle at your feet, at most every 2 s (your Candles' rank if owned) |
| Grave Shroud | Below 30% life you sink for 2 s (nothing touches you) and leave a fresh grave; once a minute |
| Pallbearer's Tread | 12% slower; nothing knocks you back |
| Restless Boots | Cooldowns ×0.8 while you move, ×1.25 while you stand |
| Bell-Ringer's Rope | Passing Bell and Funeral March toll again 0.8 s later |
| Rosary of Teeth | Every chain that fires heals 1 life, at most 5 a second |

| Keepsake (ranks 1–3) | In the rules |
|---|---|
| Whetstone | Swings +25/50/75% damage, carvings +15/30/45% |
| Spare Nails | +1/2/3 projectiles on Nails and Wheel |
| Tallow | Graves, candles, plots and trenches last 25/50/75% longer |
| Black Ribbon | +1/2/3 coffins, ravens and choristers |

## States (`STATE_BIT`)

| State | Who leaves it | How it lives |
|---|---|---|
| Fresh grave | Gravedigger's Arc: anything it kills. Also Potter's Field and the Grave Shroud | A `grave` ground effect, 0.9 m, for 9 s (15 at Arc rank 4), times Tallow and Salt; at most 14 (`GRAVE_CAP`), the oldest closes first |
| Pinned | Coffin Nails (1.3 s; 2.3 s at rank 4), Grasping Plot (while inside) | A per-enemy bit; the dead cannot move. Elites are held for less time (`pinMul`). Nothing is held more than 3.5 s at a stretch however often it is pinned again, and one that has come free cannot be pinned for 2 s (`PIN` in `rules/world.ts`) |
| Candlelight | Vigil Candles (and the Mourning Plate's candle) | A per-enemy bit, set each step for the dead inside a candle's light |
| Named | Last Words | A per-enemy bit until death; the Named take +25% (+50% at rank 4) from everything. If the carve kills, the name passes to the next strongest |

A `state` event fires when a state lands: on each pin, each Named, each candle placed (with `enemyId: null`) and each grave.

## Chains (`content/skills.ts`, `CHAINS`)

One table names the nine chains (`CHAINS`, with `chainFor(state, to)`); the rules and the UI both read it. A chain fires when a skill cashes in a state that is truly there: the enemy has the bit, or the grave or candle is on the ground. The first time each one fires in a night its `chain` event has `first: true`, and the UI names it. Repeats of the same chain are folded to one event per 0.12 s.

| Id | Name | Leaves → uses | What it does |
|---|---|---|---|
| `nailed-and-broken` | Nailed and broken | Pinned → Hearse Wheel | The wheel hits the Pinned three times as hard and breaks the pin |
| `crushed-in-place` | Crushed in place | Pinned → Pallbearers | The coffin crushes the Pinned for three times the damage |
| `pecked-where-they-stand` | Pecked where they stand | Pinned → Ravens | The ravens hit the Pinned twice as hard (three times at rank 4) |
| `a-light-for-the-dead` | A light for the dead | Fresh grave → Vigil Candles | A candle lights itself on every fresh grave within 3.5 m of you; these are free (up to 8) |
| `the-graves-hold` | The graves hold | Fresh grave → Grasping Plot | The plot rises from a grave within 9 m, twice as wide; the grave is spent |
| `toll-for-the-flame` | Toll for the flame | Candlelight → Passing Bell | Every candle the toll reaches flares: 22 (scaled with the toll's damage) to everything in its light |
| `the-bell-knows-the-name` | The bell knows the name | Named → Passing Bell | The toll rings again, whole, from where the Named stands |
| `carried-by-candlelight` | Carried by candlelight | Candlelight → Pallbearers | The coffin slams twice as hard in candlelight |
| `carrion-call` | Carrion call | Named → Ravens | The ravens dive at the Named first |

For Pinned chains, `from` is whichever skill set the pin. Funeral March fires the bell's and the coffin's chains with `to: 'funeral-march'`.

## What fx draws (`SkillActor.part` and ground `kind`)

These strings are the whole list; fx can switch on them.

| Skill | Actor parts | Ground kinds |
|---|---|---|
| Gravedigger's Arc | `swing` (120°), `swing-half` (the half-circle from rank 3); `t` runs 0→1 through the swing | `grave`, `trench` (Six Feet Under) |
| Coffin Nails | `nail` (in flight, the Oath's burst nails too) | – |
| Hearse Wheel | `wheel`, `wheel-leap` (Last Ride, while it leaps; same id as the wheel) | – |
| Vigil Candles | – | `candle`, `fire-wall` (Thousand Lights; runs from `x, z` to `x2, z2`) |
| Passing Bell | `bell` (over you as it tolls), `ring` (`t` is radius / max, `scale` the radius in metres), `echo` (the toll again from the Named) | – |
| Last Words | `epitaph` (carved over the Named; `t` 0→1 through the carve) | – |
| Pallbearers | `coffin`, `bearer` (4 per coffin), `slam` (`t` 0→1, radius in `scale`) | – |
| Grasping Plot | – | `plot` |
| Murder of Ravens | `raven` | – |
| Funeral March | `coffin`, `bearer`, `slam`, `ring`, `echo` (all with `skill: 'funeral-march'`) | – |
| Ossuary Choir | `chorister`, and `ring` for its own toll (with `skill: 'ossuary-choir'`) | – |

Telegraph kinds: `cleave`, `slam`, `charge`, `toll`, `rise`. A `charge` now also comes from a wraith (`r` 0.7 m half-width, `len` 9 m, `enemyId` the wraith): the same lane, a quarter the width of the Bell-Eater's. `RunView` also carries `shrineFx`, `bossPhase` (0 none, 1 standing, 2 enraged), `stormT`, `pyreT` and `tier`.

## The bot (`rules/bot.ts`)

- It moves by summing repulsion from the dead nearby and a hard push out of telegraphs. It drifts toward shards, goes to a font below 50% life, and seals open graves when calm. It steers clear of obstacles, and the pull back from the fence grows with the square of how close it is, so a crowd cannot pin it on the rail.
- **The kiter** (`kiteInput`) is what a player does without thinking: it runs a lap of the yard at half its radius, leans away from whatever is within 6 m, steps out of telegraphs, and never turns back for a shard or a font. It turns in from the last 7 m before the fence, as a player does. The pacing tests hold the night to what it gets.
- **Cards:** it goes wide first: a new skill until it holds five, then ranks and Oaths. Going deep on three left some nights with a tenth of the harm of others by 6:00.
- **Other choices:** the Rite of Mourning, then any union, then the first gear (or salvage), and it leaves at dawn.

## Fun on paper (forty bot nights, the real build system)

This table is from before round 3 and has not been run again. After round 3 the bot sees dawn on 7 of 20 nights (5 of 16 on the danger seeds), against the kiter's 8 of 16.

| | Sensible bot | Careless (a blind card each level, salvages all gear) |
|---|---|---|
| Sees dawn | 33 of 40 (82%) | 15 of 40 (38%) |
| Median level at 10:00 | 22 | 20 |
| First chain, median | 47 s (latest 151 s) | 63 s (latest 310 s; one night had none) |
| Different chains a night, median | 4 (2 to 6) | 4 (0 to 6) |
| Bell-Eater fight, median | 79 s | 97 s |
| Nights with the vow / the union | 5 / 0 | 0 / 0 |

Every one of the nine skills is in winning builds. Damage per second while owned (sensible bot): Bell 590, Plot 460, Nails 320, Wheel 300, Candles 280, Last Words 210, Ravens 185, Pallbearers 135, Arc 90. The Arc and the Pallbearers are low on their own and earn their slot through graves, guard and the coffin's chains. `rules/sim.test.ts` holds the band: 5 to 13 of 20 nights won, a first chain inside three minutes on 18 of 20, and a median level of 19 to 26.

## Open worries for the PM

1. **The union never showed up in forty bot nights, and the vow in five.** Both need two rank-6 skills and (for the union) a reliquary after that. Real players who aim for them will see them more, but they are late-night rewards as tuned.
2. **Six Feet Under does not swallow elites** (the trench kills the common dead only). The pitch text ("swallows weakened enemies") is kept verbatim and does not say so.
3. **Unkindness does nothing new without a Named enemy,** so it needs Last Words in the build. The card says "circles the Named"; a player without Last Words may still take it.
4. **Honor Guard blocks one blow every 6 s.** "Block enemies and their shots" is the pitch's line; nothing in this night shoots.
5. **The pitch says Pallbearer's Tread stops pins too.** Nothing in the night pins the hero, so the card now says only "nothing can push you".
6. **The win rate is a bot's.** It dodges telegraphs perfectly and never gets greedy. Expect people to do worse at first.

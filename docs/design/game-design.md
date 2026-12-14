# Game design: the numbers

Every number the night runs on, as the rules use it today. The source of truth is the code; each section names the file and the constant block, so this page can be checked against it. Distances are metres, times are seconds, the sim steps at 1/60 s.

## The hero (`rules/world.ts`, `HERO`)

| What | Value |
|---|---|
| Speed | 5 m/s (times `Modifiers.moveSpeed`; 4.4 with Pallbearer's Tread, the slowest there is) |
| Life | 100 × `Modifiers.maxLife`, +10% per elite killed under the Rite of Mourning |
| Body radius | 0.5 |
| Mercy after a hit | 0.5 s, no contact damage |
| Regeneration | 0.5 life per second, always |
| Guard reach | 2.4 m |
| Guard per nearby enemy | 3% per Iron skill owned |
| Guard cap | 15% per Iron skill, 45% at most |

Guard is damage reduction from the dead pressed against you, and only Iron skills (Arc, Nails, Wheel) grant it. `guard01` on the HUD is the live reduction. Death ends the night: a `death` event, then `Pending: ended` with `won: false` and `death: { by, attack, text }`, where `text` is plain words such as "A Brute's touch" or "The Bell-Eater's slam".

A blow goes through, in order: the Grave Shroud (below 30% life you sink for 2 s and take nothing, once a minute), the Veiled Helm (the first hit from each elite misses), the Honor Guard's block (one blow every 6 s), then guard and damage. Every `hurt` event says who (`by`), with what (`attack`) and from where (`x`, `z`).

## The dead (`rules/enemies.ts`, `KIND_STATS`)

Base values at dusk. Life and damage scale with the night (see the director).

| Kind | Life | Speed | Radius | Contact damage | Shard XP | Rise / die (s) | Notes |
|---|---|---|---|---|---|---|---|
| Shambler | 12 | 1.7 | 0.45 | 7 | 1 | 0.8 / 0.6 | Many and slow |
| Wraith | 7 | 3.3 | 0.4 | 6 | 1 | 0.6 / 0.5 | Fast and fragile; drifts through the crowd (ghost 0.85) |
| Brute | 60 | 1.25 | 0.8 | 14 | 4 | 1.1 / 0.8 | Slow and heavy; knocks you back; pins hold it 70% as long |
| Grave Knight | 700 | 2.0 | 1.0 | 24 | 30 | 2.0 / 1.4 | Elite; pins hold it 35% as long |
| The Bell-Eater | 9000 | 1.6 | 1.8 | 30 | 0 | 3.0 / 3.0 | Boss; pins hold it 15% as long; its hide (below) caps how fast it can be hurt |

The store holds 640 of the dead. Every enemy goes rising, then active, then dying (`phase`), so art can show the dead climbing out and falling.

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
- **Fairness:** every windup leaves room for a player who takes 0.5 s to react and then walks straight out at the slowest hero speed (`REACTION`; `rules/review.test.ts` checks each shape).
- Instant kills (Death Knell, Six Feet Under, Here Lies' burst) never one-shot an elite or the Bell-Eater: they take a heavy blow of at most 250 instead (`HEAVY_BLOW`).
- Its kill sends `boss: dead`, then `dawn`, and the night is won.
- Telegraphs are in `RunView.telegraphs`. The Veiled Helm adds a `rise` telegraph where an elite will climb out, 3 s ahead; the elite still rises on time (the Bell-Eater at 10:00 exactly).

## The night (`rules/director.ts`, `NIGHT`)

The first of the dead hit softly: contact damage starts at 25% (`softStart`) and climbs to full by 0:50 (`softUntil`), so a player who only stands and looks lives past 0:30. Not in practice mode.

| What | Value |
|---|---|
| Dawn (the Bell-Eater rises) | 600 s |
| Dead on the field | 18 + 260 × (t / 600)^1.15, so 18 at dusk and about 278 at 10:00 |
| Waves | the target swells and ebbs ±30% on a 50 s period |
| Rises per second | half the shortfall, clamped to 2 at least and 30 at most |
| Wraiths from | 0:45 |
| Brutes from | 2:30 |
| Life scale | (1 + 7 × (t/600)^1.3) × (1 + 0.6 × tier): ×1.9 at 2:00, ×3.8 at 5:00, ×8 at 10:00 |
| Damage scale | (1 + 0.6 × t/600) × (1 + 0.25 × tier): ×1.6 at 10:00 |
| Rise distance | 14–18 m from you |
| First Grave Knight | 2:30 |
| Then | every 90 s ± 10 s; none in the 20 s before the Bell-Eater |
| While the Bell-Eater stands | the field target drops to 40% |
| Exits after dawn | 15:00, 20:00, 25:00 |
| Elites after dawn | every 60 s |

- **Dawn:** beating the Bell-Eater opens `Pending: dawn` with leave or stay. Staying raises the tier by one: the dead get 60% more life, 25% more damage and 15% more of them. The next exit then comes at 15, 20 or 25 minutes and asks again. Staying past 25 minutes ends the night won.
- **The Rite** is the first pending of every night, before the first step. All three come through `Modifiers` (`computeModifiersInto`, folded only when the build changes). Salt doubles ground radius (graves, candles, plots, trenches) and halves ground duration, once. Open Gate doubles the dead on the field; each still drops its one shard, so there are twice the shards. Mourning gives every skill +10% damage and you +10% life per elite killed, for the rest of the night.
- **The practice yard** (`practice` in `RunOptions`) keeps a steady 60 of the dead at their 5:00 toughness, with no rite, elites or boss. You are healed to full below 25% life.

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
- Shards gather (`SHARD_GATHER`): past 90 on the ground a new shard joins the nearest one within a reach that grows with the count (1.2 m, plus 0.05 m for each shard past 90), and at 220 it joins the nearest anywhere. The XP is summed, never lost; `ShardView.xp` is each shard's worth, and fx draws a gathered shard bigger and brighter.
- Shards fly home once inside `Modifiers.pickupRadius` (2.5 m), accelerating at 40 m/s². They are taken at 0.6 m.
- XP to the next level is round(5 + 3l + 0.58l²), where l = level − 1. That is 5 to reach level 2, 9 for level 3, 93 for level 11 and 352 for level 23 (the square term pays back what gathered shards give).
- Each level opens `Pending: level-up` with three cards from `dealCards`. Reroll and banish are C13's `rerollCards` and `banishCard`. A reroll that could not change the hand spends nothing; `RunHud.canReroll` says so, so the HUD can grey the button.
- Each elite kill opens `Pending: reliquary` with `rollReliquary` (and `availableUnion`). A reliquary is also owed once, at once, when both halves of the union first hold rank 6; if the union is turned down it waits in the next elite's reliquary. Salvaging is `salvageReliquary` (one reroll).
- The order when several are owed: dawn, then level-ups, then reliquaries.

Measured over twenty bot nights (`rules/sim.test.ts`, the real build system), the median level at 10:00 is 22, with a range of 17 to 29.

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
| Plot | **Potter's Field:** anything that dies on a plot leaves a fresh grave | – |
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
| Pinned | Coffin Nails (1.3 s; 2.3 s at rank 4), Grasping Plot (while inside) | A per-enemy bit; the dead cannot move. Elites are held for less time (`pinMul`) |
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

Telegraph kinds: `cleave`, `slam`, `charge`, `toll`, `rise`. `RunView` also carries `shrineFx`, `bossPhase` (0 none, 1 standing, 2 enraged), `stormT`, `pyreT` and `tier`.

## The bot (`rules/bot.ts`)

- It moves by summing repulsion from the dead nearby and a hard push out of telegraphs. It drifts toward shards, goes to a font below 50% life, and seals open graves when calm. It steers clear of obstacles and the fence.
- **Cards:** it goes deep before wide: ranks and Oaths on what it owns, a new skill when one chains with what it has or a slot would otherwise sit empty.
- **Other choices:** the Rite of Mourning, then any union, then the first gear (or salvage), and it leaves at dawn.

## Fun on paper (forty bot nights, the real build system)

| | Sensible bot | Careless (a blind card each level, salvages all gear) |
|---|---|---|
| Sees dawn | 33 of 40 (82%) | 15 of 40 (38%) |
| Median level at 10:00 | 22 | 20 |
| First chain, median | 47 s (latest 151 s) | 63 s (latest 310 s; one night had none) |
| Different chains a night, median | 4 (2 to 6) | 4 (0 to 6) |
| Bell-Eater fight, median | 79 s | 97 s |
| Nights with the vow / the union | 5 / 0 | 0 / 0 |

Every one of the nine skills is in winning builds. Damage per second while owned (sensible bot): Bell 590, Plot 460, Nails 320, Wheel 300, Candles 280, Last Words 210, Ravens 185, Pallbearers 135, Arc 90. The Arc and the Pallbearers are low on their own and earn their slot through graves, guard and the coffin's chains. `rules/sim.test.ts` holds the floor: 13 of 20 nights won, a first chain inside three minutes on 18 of 20, and a median level of 19 to 26.

## Open worries for the PM

1. **The union never showed up in forty bot nights, and the vow in five.** Both need two rank-6 skills and (for the union) a reliquary after that. Real players who aim for them will see them more, but they are late-night rewards as tuned.
2. **Six Feet Under does not swallow elites** (the trench kills the common dead only). The pitch text ("swallows weakened enemies") is kept verbatim and does not say so.
3. **Unkindness does nothing new without a Named enemy,** so it needs Last Words in the build. The card says "circles the Named"; a player without Last Words may still take it.
4. **Honor Guard blocks one blow every 6 s.** "Block enemies and their shots" is the pitch's line; nothing in this night shoots.
5. **The pitch says Pallbearer's Tread stops pins too.** Nothing in the night pins the hero, so the card now says only "nothing can push you".
6. **The win rate is a bot's.** It dodges telegraphs perfectly and never gets greedy. Expect people to do worse at first.

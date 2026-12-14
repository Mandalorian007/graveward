# Game design: the numbers

Every number the night runs on, as the rules use it today. The source of truth is the code; each section names the file and the constant block, so this page can be checked against it. Distances are metres, times are seconds, the sim steps at 1/60 s.

## The hero (`rules/world.ts`, `HERO`)

| What | Value |
|---|---|
| Speed | 5 m/s (times `Modifiers.moveSpeed`) |
| Life | 100 (plus `Modifiers.life`) |
| Body radius | 0.5 |
| Mercy after a hit | 0.5 s, no contact damage |
| Regeneration | 0.5 life per second, always |
| Guard reach | 2.4 m |
| Guard per nearby enemy | 3% per Iron skill owned |
| Guard cap | 15% per Iron skill, 45% at most |

Guard is damage reduction from the dead pressed against you, and only Iron skills (Arc, Nails, Wheel) grant it. `guard01` on the HUD is the live reduction. Death ends the night: a `death` event, then `Pending: ended` with `won: false`.

## The dead (`rules/enemies.ts`, `KIND_STATS`)

Base values at dusk. Life and damage scale with the night (see the director).

| Kind | Life | Speed | Radius | Contact damage | Shard XP | Rise / die (s) | Notes |
|---|---|---|---|---|---|---|---|
| Shambler | 12 | 1.7 | 0.45 | 7 | 1 | 0.8 / 0.6 | Many and slow |
| Wraith | 7 | 3.3 | 0.4 | 6 | 1 | 0.6 / 0.5 | Fast and fragile; drifts through the crowd (ghost 0.85) |
| Brute | 60 | 1.25 | 0.8 | 14 | 4 | 1.1 / 0.8 | Slow and heavy; knocks you back; pins hold it 70% as long |
| Grave Knight | 700 | 2.0 | 1.0 | 24 | 30 | 2.0 / 1.4 | Elite; pins hold it 35% as long |
| The Bell-Eater | 12000 | 1.6 | 1.8 | 30 | 0 | 3.0 / 3.0 | Boss; pins hold it 15% as long |

The store holds 640 of the dead. Every enemy goes rising, then active, then dying (`phase`), so art can show the dead climbing out and falling.

### The Grave Knight (`rules/elites.ts`, `KNIGHT`)

- **Cleave:** it stops, raises its blade and shows a wedge for 1.0 s. The wedge reaches 3.8 m over a 120° arc. Anything still inside when it lands takes 22 damage and a knockback of 6.
- It starts a cleave when you are within 3.4 m. The cooldown is 2.4 s. Its first cleave comes 1.5 s after it rises.
- It rises with an `elite-rise` event. Its kill drops a reliquary.

### The Bell-Eater (`rules/elites.ts`, `BOSS`)

It rises at 10:00 with `boss: rise`, waits 4 s, then attacks every 2.6 s (every 1.7 s once enraged). Each attack is telegraphed and stands still while it winds up.

| Attack | Windup | Shape | Damage |
|---|---|---|---|
| Slam | 1.2 s | A circle of 3.2 m on your spot | 22 |
| Charge | 0.9 s | A 14 m lane, 3.2 m wide; it then charges down it at 16 m/s | 20 |
| Toll | 0.8 s | A ring that grows from it to 13 m at 9 m/s; you are hit if the 0.9 m front passes you | 14 |

- **Phase two, below half life:** 12 shamblers rise around it, and slams come in volleys of three, 0.45 s apart.
- Its kill sends `boss: dead`, then `dawn`, and the night is won.
- Telegraphs are in `RunView.telegraphs` (see Requests: not yet in the contract).

## The night (`rules/director.ts`, `NIGHT`)

| What | Value |
|---|---|
| Dawn (the Bell-Eater rises) | 600 s |
| Dead on the field | 18 + 260 × (t / 600)^1.15, so 18 at dusk and about 278 at 10:00 |
| Waves | the target swells and ebbs ±30% on a 50 s period |
| Rises per second | half the shortfall, clamped to 2 at least and 30 at most |
| Wraiths from | 0:45 |
| Brutes from | 2:30 |
| Life scale | (1 + 4 × t/600) × (1 + 0.6 × tier): ×5 at 10:00 |
| Damage scale | (1 + 0.4 × t/600) × (1 + 0.25 × tier): ×1.4 at 10:00 |
| Rise distance | 14–18 m from you |
| First Grave Knight | 2:30 |
| Then | every 90 s ± 10 s; none in the 20 s before the Bell-Eater |
| While the Bell-Eater stands | the field target drops to 40% |
| Exits after dawn | 15:00, 20:00, 25:00 |
| Elites after dawn | every 60 s |

- **Dawn:** beating the Bell-Eater opens `Pending: dawn` with leave or stay. Staying raises the tier by one: the dead get 60% more life, 25% more damage and 15% more of them. The next exit then comes at 15, 20 or 25 minutes and asks again. Staying past 25 minutes ends the night won.
- **The Rite** is the first pending of every night, before the first step. Salt doubles ground radius and halves ground duration (rules-core applies it in `run.ts`). Open Gate doubles the dead on the field, and so the shards. Mourning gives +8% damage per elite killed, for the rest of the night.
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
- Shards fly home once inside `Modifiers.pickupRadius` (the stub's base is 2.5 m), accelerating at 40 m/s². They are taken at 0.6 m.
- XP to the next level is round(5 + 3l + 0.38l²), where l = level − 1. That is 5 for level 2, 8 for level 3, 43 for level 11 and 146 for level 24.
- Each level opens `Pending: level-up` with three cards from `dealCards`. Reroll and banish call back into C13.
- Each elite kill opens `Pending: reliquary` with `rollReliquary` (and `availableUnion`). Salvaging adds one reroll.
- The order when several are owed: dawn, then level-ups, then reliquaries.

Measured over twenty bot nights (`rules/sim.test.ts`, the C13 stub's cards), the median level at 10:00 is about 24, with a range of 19 to 30.

## Shrines (`rules/shrines.ts`, `SHRINE`, `SHRINE_PLACES`)

Step within 1.5 m to use one. Each recharges after use; `ready01` climbs back to 1.

| Shrine | Where | Effect | Recharge |
|---|---|---|---|
| Font | (−20, −14) and (20, 15) | Heals 50% of your life | 70 s |
| Pyre | (13, −20) | A beam into the nearest elite within 24 m: 180 damage per second for 4 s | 80 s |
| Storm stone | (−13, 7) | For 6 s, every 0.35 s, arcs strike up to 4 of the dead within 7 m for 14 each | 60 s |

## The nine skills (`rules/skills/*.ts`)

Every skill casts itself. Damage is the base × the rank multipliers × `Modifiers.damage[trait]` × Mourning × endless ranks. Cooldowns are multiplied by `Modifiers.cooldown`. Ranks run 1–5; rank 6 is the Oath (or the Awakened Oath when chosen). Where the pitch gives ranks verbatim, the code follows them. For the other six, rules-core's reading alternates "hits harder" (×1.4 or ×1.5) and "changes shape", until rules-build's copy lands.

| Skill | School, trait | Damage | Cooldown | Shape |
|---|---|---|---|---|
| Gravedigger's Arc | Iron, swing | 16 | 1.3 | A 120° swing out to 3.2 m; 0.22 s swing; knockback 3 |
| Coffin Nails | Iron, thrown | 9 per nail | 1.25 | 3 nails in a fan, 24 m/s, out to 13 m; each pins for 1.3 s |
| Hearse Wheel | Iron, thrown | 20 | 3.2 | Rolls out 9 m at 11 m/s and back at 14; radius 0.9; knockback 4 |
| Vigil Candles | Candle, ground | 3.5 per tick (7/s) | 2.4 | A candle with 2.6 m of light for 6 s; 4 at once; lights the dead (Candlelight) |
| Passing Bell | Candle, toll | 12 | 3.8 | A ring that spreads to 7 m at 15 m/s; push 3 |
| Last Words | Candle, mark | 24 carve | 4.5 | Names the strongest enemy within 12 m; the Named take +25% from everything |
| Pallbearers | Bone, summon | 30 per slam | 2.8 | A coffin circles you at 3.2 m and slams a 2 m circle; knockback 5 |
| Grasping Plot | Bone, ground | 6/s | 4.2 | A 2.2 m plot within 9 m that holds (Pins) what walks in, for 3.5 s |
| Murder of Ravens | Bone, summon | 13 per dive | 2.0 | 3 ravens circle you and dive the dead within 10 m at 18 m/s |

### Ranks

| Skill | 2 | 3 | 4 | 5 |
|---|---|---|---|---|
| Arc (pitch) | +40% damage | A full half-circle (180°) | +40% damage; graves last 15 s, not 9 | A second swing behind you, 0.14 s later |
| Nails | +40% | 5 nails, a wider fan | +40%; pins last 1.9 s | Each nail pierces 3 of the dead, not 1 |
| Wheel | +40% | Rolls 13 m; a 1.3× wheel | +40% | A second wheel, the other way |
| Candles (pitch) | Burn 1.5× longer | +50% scorch | 8 candles at once | 1.3× wider light |
| Bell | +40% | Carries to 9.5 m | +40% | Tolls twice, 0.45 s apart |
| Last Words | +50% carve | The Named take +50% | +50% carve | Two Named at once |
| Pallbearers (pitch) | Slams 25% more often (every 2.1 s) | +50% slam damage | A second coffin | A 1.35× wider slam |
| Plot | +40% | A 1.3× wider plot | +40%; holds 1.4× longer | Two plots at once |
| Ravens | +40% | Two more ravens (5) | +40% | Each dive strikes twice |

### Oaths (rank 6)

| Skill | Oath | Awakened Oath |
|---|---|---|
| Arc | **Sexton:** fresh graves pull the dead within 3.8 m toward them (2.4 m/s) | **Six Feet Under** (Whetstone): each swing opens a 1.7 m trench for 2.6 s that swallows any non-elite below 35% life |
| Nails | **Iron Rain:** 10 nails go up and fall on the dead within 7 m after 0.4 s, each striking and pinning a 0.9 m circle | – |
| Wheel | **Black Carriage:** the wheels never come back; they circle you at 4.5 m, hitting each enemy again every 0.6 s | – |
| Candles | **Wake:** standing in candlelight heals you 3 life per second | **Thousand Lights** (Tallow): candles within 8 m join by walls of fire (12/s, 0.8 m wide, up to 6 walls); 2 more candles at once |
| Bell | **Death Knell:** the dead a toll kills toll too (3 m, half damage) | – |
| Last Words | **Epitaph:** a Named that dies bursts for 25% of its life (at most 260) within 4 m, and the name passes at once to the strongest within 10 m | – |
| Pallbearers | **Honor Guard:** the coffins shove the dead aside (shove 7, 4 damage), and every 6 s the bearers catch one blow meant for you | **Procession** (Black Ribbon): the coffins march to the nearest elite within 22 m at 7 m/s, slamming every 0.8 s, then come back |
| Plot | **Potter's Field:** a closing plot drags everything in it under for 45 damage | – |
| Ravens | **Unkindness:** a raven that kills dives again at once | – |

### Union and vow

- **Funeral March** (Passing Bell + Pallbearers, both at rank 6): two coffins march with the bell aboard. Each slam deals 42 in a 2.5 m circle every 2.1 s and tolls a 6.5 m ring. A `union` event fires when it is taken.
- **Ossuary Choir** (the vow: two Bone skills at rank 6): two choristers walk 1.8 m behind you, 1.3 m to either side. They repeat every Candle cast (Candles, Bell, Last Words) 0.6 s later from where they stand, up to 16 queued. With no Candle skill they toll a soft 6 m bell for 7 every 5 s. A `vow` event fires when it joins the build. It always steps last, so it echoes this step's casts.

### Gear the rules read (`Modifiers.flags`)

| Gear | In the rules |
|---|---|
| The Long Spade | Arc reach ×2, swings ×1.35 slower |
| Veiled Helm | The first hit from each elite misses (seeing them before they rise is for fx) |
| Mourning Plate | Taking a hit lights a Vigil Candle at your feet, at most every 2 s, using your Candles' rank if owned (the extra life comes from `Modifiers`) |
| Pallbearer's Tread | Nothing knocks you back (the slower step comes from `Modifiers`) |
| Bell-Ringer's Rope | Passing Bell tolls one more time |

## States (`STATE_BIT`)

| State | Who leaves it | How it lives |
|---|---|---|
| Fresh grave | Gravedigger's Arc: anything it kills | A `grave` ground effect for 9 s (15 at Arc rank 4); at most 36 |
| Pinned | Coffin Nails (1.3 s), Grasping Plot (while inside) | A per-enemy bit; the dead cannot move. Elites are held for less time (`pinMul`) |
| Candlelight | Vigil Candles | A per-enemy bit, set each step for the dead inside a candle's light |
| Named | Last Words | A per-enemy bit until death. If the carve kills, the name passes to the next strongest |

A `state` event fires when a state lands: on each pin, each Named, each candle placed (with `enemyId: null`) and each grave.

## Chains (`rules/chains.ts`)

A chain fires when a skill cashes in a state another skill left. The first time each one fires in a night, its `chain` event has `first: true`, and the UI names it. Repeats of the same chain are throttled to one event per 0.12 s.

| Id | Name | Leaves → uses | What it does |
|---|---|---|---|
| `nailed-and-broken` | Nailed and broken | Nails (Pinned) → Hearse Wheel | ×2.5 damage; the pin shatters |
| `crushed-in-place` | Crushed in place | Nails or Plot (Pinned) → Pallbearers | The slam deals ×2 to the pinned |
| `pecked-where-they-stand` | Pecked where they stand | Nails or Plot (Pinned) → Ravens | ×2 damage, and the hit is a critical |
| `a-light-for-the-dead` | A light for the dead | Arc (Fresh grave) → Vigil Candles | A candle within 7 m moves onto the grave: 1.35× radius and scorch, 1.5× duration |
| `the-graves-hold` | The graves hold | Arc (Fresh grave) → Grasping Plot | The plot rises from the grave: 1.35× radius, ×2 damage, 1.3× duration; the grave is spent |
| `toll-for-the-flame` | Toll for the flame | Candles (Candlelight) → Passing Bell | Every candle the toll reaches bursts: 22 (scaled with the toll's damage) to everything in its light |
| `the-bell-knows-the-name` | The bell knows the name | Last Words (Named) → Passing Bell | A second toll echoes around the Named (4 m, the Named take ×1.5) |
| `carried-by-candlelight` | Carried by candlelight | Candles (Candlelight) → Pallbearers | A slam in candlelight is 1.4× wider and deals ×1.6 |
| `carrion-call` | Carrion call | Last Words (Named) → Ravens | Ravens dive the Named first, for ×1.5 |

For Pinned chains, `from` is whichever skill set the pin (`World.pinner`).

## What fx draws (`SkillActor.part`)

| Skill | Parts |
|---|---|
| Gravedigger's Arc | `swing` (the 120° swing), `swing-half` (the half-circle swing from rank 3); `t` runs 0→1 through the swing |
| Coffin Nails | `nail` (in flight), `nail-fall` (Iron Rain; `y` is the height) |
| Hearse Wheel | `wheel` |
| Passing Bell | `bell` (the bell swinging over you as it tolls), `ring` (`t` is radius / max, `scale` the radius), `echo` (a Named echo), `knell` (Death Knell) |
| Vigil Candles | no actors: `candle` and `fire-wall` ground |
| Last Words | `epitaph` (carved over the Named; `t` 0→1 through the carve) |
| Pallbearers | `coffin`, `bearer` (4 per coffin), `slam` (`t` 0→1, radius in `scale`) |
| Grasping Plot | no actors: `plot` ground (and `trench` from the Arc's Six Feet Under) |
| Murder of Ravens | `raven` |
| Funeral March | `coffin`, `bearer`, `slam`, `ring` |
| Ossuary Choir | `chorister`, and `ring` for its solo toll |

## The bot (`rules/bot.ts`)

- It moves by summing repulsion from the dead nearby and a hard push out of telegraphs. It drifts toward shards, goes to a font below 50% life, and seals open graves when calm. It steers clear of obstacles and the fence.
- **Cards:** ranks on skills it owns first, new skills while it has slots, and Oaths at rank 6.
- **Other choices:** the Rite of Mourning, then any union, then the first gear (or salvage), and it leaves at dawn.
- Over the twenty test seeds it beats the Bell-Eater on about 12 nights. The boss fight runs 40 s to 4 minutes. The step cost is about 0.04–0.1 ms at 300 of the dead.

## Mismatches for the PM

1. **Open Gate, "twice the shards".** It comes from twice the dead, each dropping its normal shard. Doubling each shard as well would have given four times the XP and broken the level curve.
2. **The Rite of Salt is applied by rules-core** (in `effectiveMods` in `run.ts`). rules-build must not also apply it in `computeModifiers`, or it doubles twice.
3. **Ranks and Oaths for six skills** (Nails, Wheel, Bell, Last Words, Plot, Ravens) are rules-core's reading. `content/skills.ts` copy must match the tables above, or the code changes to match it.
4. **Last Words' mark is an epitaph,** a carved word over the Named (`part: 'epitaph'`), not a quill.
5. **Bell-Eater life is 12000,** far above the brief's spirit of "a boss". At 10:00 a bot build deals 100–300 damage per second, so this gives a 40–120 s fight. Under 5000, the fight lasted seconds.
6. **The Bell-Eater's arrival thins the field to 40%** and gives a 4 s grace before its first attack. Without that, a third of the bot nights died in the first 20 s of the fight.
7. **Hero regeneration (0.5/s)** is not in the pitch. Without it the bot died on most seeds before 10:00, since fonts are two and far.
8. **The practice yard holds the dead at 5:00 toughness.** At dusk toughness every skill one-shots, and no state or chain can show.
9. **Rage (phase two) sends no event.** Art cannot react to it until the contract has one (see Requests).

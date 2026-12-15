# Build design (rules-build lane)

This document covers the build half of a night: cards, ranks, Oaths, keepsakes, gear, rites, the union and the vow. Code lives in `games/graveward/rules/build/` (C13) and `games/graveward/content/` (C16 plus `keepsakes.ts`, `gear.ts`, `rites.ts`, `cards.ts`). Copy and numbers live in one place, `content/`, and the rules read them from there. If this document and the code disagree, the code wins; please report the mismatch.

To print a seeded night of deals, run `pnpm exec tsx games/graveward/rules/build/deal-print.ts <seed> <levels>`.

## Level-up cards

### Card ids (C5)

| Kind | Id | Meaning |
|---|---|---|
| `skill` | `skill:<skill>` | A new skill at rank 1. Also used for the vow (`skill:ossuary-choir`), which takes no skill slot. |
| `rank` | `rank:<skill>:<n>` | Rank `n` (2 to 5) for a skill you own. |
| `oath` | `oath:<skill>:oath` or `oath:<skill>:awakened` | Rank 6. Sets `OwnedSkill.oath`. |
| `keepsake` | `keep:<keepsake>` | A new keepsake at rank 1. |
| `keepsake-rank` | `keep-rank:<keepsake>:<n>` | Rank `n` (2 or 3) for a keepsake you carry. |
| `endless` | `endless:<skill>` | One endless rank for that skill (`OwnedSkill.endless += 1`). |

Endless ranks are per skill (`endless:<skill>`): each one adds to `OwnedSkill.endless`. The PM has confirmed this.

### How a hand of three is dealt (`fillHand`)
1. **The vow comes first.** Once Ossuary Choir is earned it is the first card of every hand, rerolled hands included, until you take it or banish it. It does not need a free skill slot.
2. **Weighted draws without repeats** from the candidate pool:

   | Candidate | Weight |
   |---|---|
   | New skill (only while fewer than 6 skills) | 1, or 1.5 up to level 5 |
   | Next rank (2 to 5) of an owned skill | 1 |
   | Oath (owned skill at rank 5) | 1.3 |
   | Awakened Oath (rank 5 and the keepsake carried) | 1.6 |
   | New keepsake (only while fewer than 4) | 0.6 |
   | Next keepsake rank (2 or 3) | 0.7 |
   | Any card that chains with something you own (`chainsWith` not empty) | × 1.5 |
   | A card from the hand you just rerolled | × 0.2 |

3. **At least one card advances something you own** (a rank, an Oath, a keepsake rank or an endless rank). If the draw has none, the last drawn card is swapped for a weighted pick among the advancing candidates. If there are none of those either, it becomes an endless rank.
4. **Anything still missing is an endless rank.** Skills at their top rank come first; any owned skill is used only as a last resort. After a reroll, the endless ranks from the old hand go to the back of that queue.

**A hand can be shorter than three** only when fewer than three legal cards exist (for example one skill owned and everything else banished). It never holds the same card twice. The UI must lay out one or two cards.

Both Oath cards can sit in the same hand. They are the choice between the Oath and the Awakened Oath, and taking one closes the other.

**Slots:** six skills and four keepsakes, plus **one vow slot** that only Ossuary Choir can fill. With six slotted skills no new-skill card is dealt (the vow still is). With four keepsakes no new-keepsake card is dealt.

- `skillSlotsUsed(build)` counts the six: every skill except the vow. Use it, not `build.skills.length`, which can be 7.
- `vowSkill(build)` returns the owned Choir or `undefined`. `VOW_SKILL` is its id.
- The vow is always the **last** entry of `build.skills`. A skill taken after it is inserted before it, and the union leaves it last. The HUD can draw the first six entries as the skill row and the vow in its own place beside them.

**`applyCard` checks the card against the build** and ignores one that is not legal: an unknown id, a seventh slotted skill, the union's skill (that comes only from `applyUnion`), the vow before it is earned, Passing Bell or Pallbearers once Funeral March is owned, an Oath the skill does not have, and an Awakened Oath without its keepsake.

**Top rank:** 6 for a skill with an Oath. 5 for Ossuary Choir, which has no Oath. Funeral March arrives at 6. Past the top rank, only endless ranks are dealt.

### `chainsWith` (the gold line)
- **Skill, rank and Oath cards:** owned skills (not the card's own) where one leaves a state the other uses (`chainLinks` in `content/skills.ts`, read from the pitch table), plus the Choir link: the Choir chains with every owned Candle skill, and the reverse.
- **Keepsake cards:** owned skills with a trait the keepsake boosts, plus owned skills whose Awakened Oath it would unlock (the skill has no Oath yet).
- **Endless cards:** always empty.

### Card copy (`cardText`, `unionText` in `content/cards.ts`)
- Every body is a full sentence ending in a full stop.
- **Kickers:** `New skill · Bone`, `Rank 3`, `Oath · Vigil Candles rank 6`, `Awakened Oath · Vigil Candles rank 6 · needs Tallow`, `New keepsake`, `Keepsake · Rank 2`, `Endless rank 4`, `Vow earned · Takes no skill slot`, `Union · Passing Bell + Pallbearers`.
- **Gold line on a skill card:** when every match does the same thing, the full sentence ("With your Coffin Nails and Grasping Plot: The coffin crushes the Pinned for three times the damage."). When matches do different things, "Works with your A and B." A Candle skill card adds "Your Ossuary Choir repeats it." when the Choir is owned.
- **Gold line on a keepsake card:** "Boosts your A and B." A new keepsake also says "Unlocks an Awakened Oath for your Vigil Candles: Thousand Lights." Its rank cards do not repeat that.
- **Vow card:** the gold line is "Repeats your Passing Bell and Last Words." With no Candle skill owned the body ends "You own no Candle skills yet.", so the card does not promise something the build cannot use.
- **Union (`unionText(union, build)`):** for the reliquary's union offer. The body states the cost: "It replaces your Passing Bell and Pallbearers and frees a skill slot. You give up both of their Oaths: Death Knell and Honor Guard." The Oath names are read from the build.

### Rerolls, banishes, salvage
- You start each night with **2 rerolls and 1 banish** (`START_REROLLS`, `START_BANISHES`).
- `rerollCards(build, hand, level, rng)` spends a reroll and deals a fresh hand that avoids the old one where it can (× 0.2, and old endless ranks go last). When three or fewer legal cards exist, the same hand comes back and the reroll is still spent. It returns `null` when none are left.
- **Only new things can be banished** (`canBanish(card)`: kind `skill`, the vow included, or `keepsake`). Ranks, Oaths and endless ranks of what you own are simply left unpicked, so a banish can never lock up your own build. The UI should grey out the banish on other cards.
- `banishCard(build, hand, cardId, level, rng)` spends the banish. It adds the card's family (`skill:<id>` or `keep:<id>`) to `build.banished`. That skill or keepsake never comes back tonight. The new card takes the banished card's place in the hand; the other two do not move. It returns `null`, and spends nothing, when no banish is left, the card is not in the hand, or the card cannot be banished.
- A reliquary cannot be turned down. `applyGear(build, id)` returns the piece it replaced; that piece is salvaged and pays one reroll (`SALVAGE_REROLLS`). An empty slot pays nothing. There is no cap.

## Skills: ranks and Oaths

Ranks 2 to 5 alternate between hitting harder and changing shape. Rank 6 is an Oath. The copy in `content/skills.ts` is the spec: rules-core implements exactly what each line says. "40% more damage" multiplies the skill's base damage. The rank 2 and rank 4 multipliers stack (1.4 × 1.4 = 1.96).

| Skill | 2 | 3 | 4 | 5 | Oath |
|---|---|---|---|---|---|
| Gravedigger's Arc (pitch) | 40% more damage | Sweeps a full half-circle | 40% more damage, and graves last longer | A second swing behind you | **Sexton:** fresh graves pull nearby dead toward them. Awakened (Whetstone): **Six Feet Under**, the swing opens a trench that swallows weakened enemies. |
| Coffin Nails | 40% more damage | Five nails in the fan instead of three | 40% more damage, and pins hold a second longer | Nails pass through the first enemy and pin the one behind it too | **Nailed Shut:** a pinned enemy that dies bursts into three nails that pin its neighbours. |
| Hearse Wheel | 40% more damage | A second wheel, rolling the other way | 40% more damage, and the wheel rolls 50% farther | Wheels are 50% bigger | **Last Ride:** on the way back, the wheel leaps from pinned enemy to pinned enemy, up to six times. |
| Vigil Candles (pitch) | Candles burn longer | 50% more scorch damage | Two candles at a time | A wider pool of light | **Wake:** standing in candlelight heals you. Awakened (Tallow): **Thousand Lights**, flame arcs between candles, building walls of fire. |
| Passing Bell | 40% more damage | The toll spreads 50% farther | 40% more damage, and the toll stuns the dead for half a second | The toll knocks the dead back three steps | **Death Knell:** any enemy under 15% life when the toll reaches it dies outright. |
| Last Words | 50% more carving damage | Two enemies are Named at once | The Named take 50% more damage from everything, up from 25% | When the Named dies, the name passes to the strongest enemy near it | **Here Lies:** when the Named dies it bursts, hitting everything near it for a quarter of its full life. |
| Pallbearers (pitch) | The coffin slams more often | 50% more slam damage | A second coffin | A wider slam | **Honor Guard:** the bearers block enemies and their shots. Awakened (Black Ribbon): **Procession**, the coffins march through the horde to the nearest elite. |
| Grasping Plot | 40% more damage | Two plots open at a time | 40% more damage, and plots stay open two seconds longer | Plots are 50% wider | **Potter's Field:** anything that dies on a plot leaves a fresh grave. |
| Murder of Ravens | 40% more damage | Two more ravens join the flock | 40% more damage, and dives on the Pinned hit three times as hard, up from twice | Each dive also hits a second enemy close by | **Unkindness:** the flock leaves you and circles the Named, diving at it without pause until it dies. |
| Ossuary Choir (vow) | The choir repeats at 75% strength, up from 50% | A third chorister | The choir repeats at full strength | A fourth chorister | None (top rank 5) |

### Base behaviour the copy assumes (rules-core owns the base numbers)
- **Last Words:** the Named take **25% more damage from everything** at ranks 1 to 3 (the skill's first line now says so). Rank 4 makes it 50%.
- **Murder of Ravens:** a dive on a Pinned enemy hits **twice as hard** at ranks 1 to 3. Rank 4 makes it three times.
- **Ossuary Choir:** **two choristers** stand behind you. Each repeats your Candle skill casts a beat later at **50% strength** (the skill's first line says "at half strength").
- "Near it", "close by" and "a beat later" as sized in the rules: 10 m for Last Words rank 5, 2.5 m for Ravens rank 5, 4 m for Here Lies, 0.6 s for the Choir.
- **Instant kills are capped on the strong.** Death Knell, Six Feet Under and Here Lies never one-shot an elite or the Bell-Eater; they deal a heavy blow (at most 250) instead. The Death Knell and Here Lies cards say so.
- Every line in this table is measured against the sim in `rules/promise.test.ts`. The numbers behind the words are in `game-design.md`.
- "Three steps" for the Bell's rank 5 is a 3 m knockback.
- "50% farther", "50% bigger" and "50% wider" are × 1.5 on range, radius and radius.
- Death Knell says "any enemy". If the Caretaker should be immune, the line needs "except the Caretaker"; tell this lane.

### What each skill does with the states it uses (`useText`)
These lines are the gold chain line on cards, and rules-core implements them as the chain behaviour. Name the chains in `game-design.md`.

| Skill | Uses | Line |
|---|---|---|
| Hearse Wheel | Pinned | The wheel hits the Pinned three times as hard and breaks the pin. |
| Vigil Candles | Fresh graves | A candle lights itself on every fresh grave you pass. |
| Passing Bell | Candlelight | The toll makes candlelight flare, scorching everything in it. |
| Passing Bell | Named | The toll rings again from where the Named stands. |
| Pallbearers | Candlelight | The coffin slams twice as hard in candlelight. |
| Pallbearers | Pinned | The coffin crushes the Pinned for three times the damage. |
| Grasping Plot | Fresh graves | Plots rise from fresh graves, twice as wide. |
| Murder of Ravens | Named | The ravens dive at the Named first. |
| Murder of Ravens | Pinned | The ravens hit the Pinned twice as hard. |
| Funeral March | Candlelight | The coffin slams twice as hard in candlelight, and the toll makes it flare. |
| Funeral March | Pinned | The coffin crushes the Pinned for three times the damage. |
| Funeral March | Named | The toll rings again from where the Named stands. |

### Endless ranks
Each endless rank gives that skill **10% more damage** (`ENDLESS_DAMAGE_PER_RANK`). Read it with `endlessMultiplier(owned)`, which returns `1 + 0.1 × endless`. Endless ranks are not folded into `Modifiers`, because `Modifiers` is per trait, not per skill.

## Keepsakes (`content/keepsakes.ts`)
Four slots, three ranks each. Each rank's numbers replace the rank below; they do not stack.

| Keepsake | Traits | Rank 1 | Rank 2 | Rank 3 | Awakens |
|---|---|---|---|---|---|
| Whetstone | swing, mark | `damage.swing` 1.25, `damage.mark` 1.15 | 1.5, 1.3 | 1.75, 1.45 | Six Feet Under (Arc) |
| Spare Nails | thrown | `extraProjectiles` 1 | 2 | 3 | none |
| Tallow | ground | `groundDuration` 1.25 | 1.5 | 1.75 | Thousand Lights (Candles) |
| Black Ribbon | summon | `extraSummons` 1 | 2 | 3 | Procession (Pallbearers) |

"Blades" in the pitch's Whetstone line covers Last Words: it carves, so it has the `mark` trait.

### How skills should read keepsake modifiers (proposal to rules-core)
- `extraProjectiles` (N):
  - Coffin Nails add N nails to the fan.
  - Hearse Wheel adds ⌈N / 2⌉ wheels (1, 1, 2), spread evenly around you.
- `extraSummons` (N):
  - Murder of Ravens adds N ravens.
  - Ossuary Choir adds N choristers.
  - Pallbearers add N bearers per coffin. Each extra bearer gives the slam 15% more damage and 10% more radius.
  - Funeral March reads it as Pallbearers.
- `groundDuration` and `groundRadius` scale every `GroundEffect` the hero's skills leave: graves, candles, plots, the trench and fire walls. Open graves that spawn the dead are the director's and are not scaled.

## Modifiers (C2)
`computeModifiers(build)` returns a new block. `computeModifiersInto(build, out)` fills a block you own and does not allocate: it uses indexed loops only and writes `flags` in place (an unchanged list is not touched at all). Flags come in a fixed order: gear by slot (`GEAR_SLOTS`), then rites in the order taken. Call it when the build changes, not every frame.

| Field | Base | Sources |
|---|---|---|
| `damage[trait]` | 1 | Whetstone |
| `extraProjectiles` | 0 | Spare Nails |
| `groundDuration` | 1 | Tallow × Rite of Salt (0.5) |
| `groundRadius` | 1 | Rite of Salt (2) |
| `extraSummons` | 0 | Black Ribbon |
| `cooldown` | 1 | gear `mods.cooldown` (none in the first build) |
| `pickupRadius` | 2.5 m (`BASE_PICKUP_RADIUS`) | gear `mods.pickupRadius` (none in the first build) |
| `maxLife` | 1 | Mourning Plate (1.3) |
| `moveSpeed` | 1 | Pallbearer's Tread (0.88) |
| `flags` | `[]` | one per worn item (its id), one per rite (`rite:<id>`) |

Ranks, Oaths and endless ranks are not in `Modifiers`. Skills read their own `OwnedSkill`.

## Gear (`content/gear.ts`)
There are twenty items, four per slot. Each raises one flag equal to its id. `params` holds the numbers the flag's consumer reads (`GEAR[id].params`). `requires` lists skills the item needs to do anything; `orGear` lists worn pieces that stand in for those skills (gear that makes the state the item uses); `touches` lists skills it works with (the casket names the ones you own in gold). `cost`, where there is one, is the casket's "You give up" line: a real price that a promise test holds, shown under the gain on the card, in the codex, the HUD and the practice yard.

| Flag | Slot | Name | What it does | Params | Read by |
|---|---|---|---|---|---|
| `long-spade` | weapon | The Long Spade | Gravedigger's Arc reaches twice as far. Cost: it swings 35% slower. | `reach` 2 (multiplier on the swing's reach), `cooldown` 1.35 (multiplier on the Arc's cooldown only) | `rules/skills/gravediggers-arc` |
| `nailers-hammer` | weapon | Nailer's Hammer | Coffin Nails fly in one tight line instead of a fan, and every nail passes through everything in its way. | `spacing` 0.35 (metres between nails along the line; extra nails from Spare Nails join the line) | `rules/skills/coffin-nails` |
| `veiled-helm` | helm | Veiled Helm | You see elites three seconds before they rise, and the first hit from each one misses. | `warn` 3 (seconds of warning: emit `elite-rise` that much earlier with the elite still in its `rising` phase, so fx and HUD can show where it will stand) | director (elite spawn), hero (damage from elites) |
| `epitaph-mask` | helm | Epitaph Mask | Last Words names an elite first whenever one is near, and every Named enemy drops three extra shards. | `range` 20 (metres an elite is looked for), `shards` 3 (extra shards when a Named enemy dies) | `rules/skills/last-words`, kill/shard drop |
| `mourning-plate` | armor | Mourning Plate | 30% more life. Taking a hit lights a Vigil Candle at your feet, at most once a second. | `every` 1 (seconds between candles). Life is `mods.maxLife` 1.3. The candle uses your Vigil Candles' rank and Oath, or rank 1 if you don't own them, and carries Candlelight. | hero (on hurt), `rules/skills/vigil-candles` |
| `grave-shroud` | armor | Grave Shroud | When your life falls below 30%, you sink into the earth for two seconds where nothing can touch you, and leave a fresh grave. Once every 40 seconds. | `below` 0.3 (life fraction), `duration` 2 (seconds untouchable; you can still move), `every` 40 (seconds between uses) | hero (on hurt), graves |
| `pallbearers-tread` | boots | Pallbearer's Tread | Nothing can push you. Cost: you move 12% slower. | none (`mods.moveSpeed` 0.88). Immune to every knockback on the hero. Nothing in the night pins the hero, so the card no longer promises it. | hero (knockback and roots from brutes, the Grave Knight and the Bell-Eater) |
| `restless-boots` | boots | Restless Boots | Skills come round 15% faster while you move. Cost: skills come round 25% slower while you stand still. | `moving` 0.85, `still` 1.25 (cooldown multipliers, applied on top of `Modifiers.cooldown` while `hero.moving` is true or false) | skill cooldown tick |
| `bell-ringers-rope` | relic | Bell-Ringer's Rope | Passing Bell tolls a second time, a moment after the first. | `delay` 0.8 (seconds). Funeral March: every slam's toll rings twice. | `rules/skills/passing-bell`, Funeral March |
| `rosary-of-teeth` | relic | Rosary of Teeth | Every chain that fires heals you 2 life, up to 20 a second. | `heal` 2 (life per `chain` event), `perSecond` 10 (chain heals a second; a bucket that refills at that rate). `touches` the six skills that set the states chains cash in | chain events → hero |
| `sextons-flail` | weapon | Sexton's Flail | Hearse Wheel pins what it rolls over on the way out, and breaks them on the way back. | `pin` 2.5 (seconds the way out pins for; the pinned are not knocked back, and the way home hits them three times as hard and fires "Nailed and broken") | `rules/skills/wheel` |
| `headsmans-axe` | weapon | Headsman's Axe | Any blow that leaves a Pinned enemy under a third of its life kills it. Elites are spared. Cost: your skills come round 10% slower. | `under` 0.34 (life fraction), `mods.cooldown` 1.1 | `World.hit` |
| `deathwatch-helm` | helm | Deathwatch Helm | Whatever hurts you is Named until it dies. The Named take more damage from everything. Cost: the Named hit you a quarter harder. | `harder` 1.25 (multiplier on a blow from a Named enemy). A blow that misses (Veiled Helm, Warding Nail, Grave Shroud) names nothing. | `World.hurt` |
| `crown-of-tapers` | helm | Crown of Tapers | While you stand in candlelight, your skills come round 25% faster. | `lit` 0.75 (cooldown multiplier while `heroLit`, on top of `Modifiers.cooldown`) | `World.tick` |
| `coffin-lid-plate` | armor | Coffin-Lid Plate | No single blow can take more than 10 of your life. Cost: you have 15% less life. | `most` 10 (life, after Guard), `mods.maxLife` 0.85 | `World.hurt` |
| `tallow-mail` | armor | Tallow Mail | The dead standing in candlelight hurt you half as much. Cost: the dead out of the light hurt you a quarter more. | `share` 0.5 (multiplier on a blow from an enemy that carries Candlelight), `dark` 1.25 (on a blow from any other enemy) | `World.hurt` |
| `lamplighters-boots` | boots | Lamplighter's Boots | Every ten metres you walk leaves a lit candle behind you. Cost: shards must come 40% nearer before you gather them. | `metres` 10, `mods.pickupRadius` 0.6. The candle uses your Vigil Candles' rank, or rank 1; it is counted apart from the ones the skill sets. | `rules/build/gear-effects` |
| `sextons-boots` | boots | Sexton's Boots | Step on a fresh grave and everything within 3 metres of it is Pinned for 2 seconds. | `within` 3 (metres), `hold` 2 (seconds). Once per grave; the grave stays for other skills. | `rules/build/gear-effects` |
| `warding-nail` | relic | Warding Nail | The first enemy to strike you is Pinned for 3.5 seconds and its blow misses. Ready again after 8 seconds. | `seconds` 3.5 (the most any pin holds, `PIN.most`), `ready` 8 | `World.hurt` |
| `sextons-ledger` | relic | Sexton's Ledger | Where a Named enemy dies it leaves a fresh grave and a lit candle. Cost: the Named drop no shard of their own. | none (Epitaph Mask's three extra still drop) | `World.kill`, `rules/build/gear-effects` |

### Reliquary (`rollReliquary`)
- It returns two different items you do not wear.
- **Usable first:** an item you cannot use (`gearUsable`: its `requires` and `orGear` are both unmet) appears only if fewer than two usable items are left.
- **Never two dead picks:** while any unworn item works with a skill you own (`gearMatches`), the first of the two is one of those. The second is drawn from everything usable.
- **Weights:** 1 base, × 3 if its slot is empty (`RELIC_WEIGHT.emptySlot`), × 2 if it touches a skill you own, and × 0.25 for the second item if it shares the first item's slot.
- `applyGear(build, id)` wears the item and replaces whatever was in that slot. Unknown ids are ignored.
- **Salvage** is automatic: the piece a new one replaces pays a reroll (`applyGear`). There is no way to take nothing.

## Rites (`content/rites.ts`)
`dealRites(rng)` returns all three in a stable order at dusk. Mourning is always one of the three at dusk (`DUSK_RITE`); the other two are dealt from the rest. `applyRite(build, id)` takes one, and each rite can be taken only once.

| Flag | Name | Rule | Numbers | Read by |
|---|---|---|---|---|
| `rite:salt` | Rite of Salt | Ground effects are twice as large and last half as long. | `groundRadius` × 2, `groundDuration` × 0.5, folded into `Modifiers`; `crowd` 1.25 (the director raises that many times the dead, so the wider ground does not empty the screen in the lulls) | every ground effect (through `Modifiers`), director |
| `rite:open-gate` | Rite of the Open Gate | Twice the dead, twice the shards. | `spawn` 2 (multiplier on the director's spawn budget), `shards` 2 (multiplier on each shard's XP) | director, shard drop |
| `rite:mourning` | Rite of Mourning | Every elite you kill makes you permanently stronger tonight. | `damagePerElite` 0.1 (every skill +10% damage per elite killed, additive: 3 elites = × 1.3), `lifePerElite` 0.1 (max life +10% per elite, additive, and heal the gain) | elite kill → run state |
| `rite:quiet-hour` | Rite of the Quiet Hour | Skills come round much faster, but shards fade if you leave them. | `cooldown` × 0.7 (folded into `Modifiers`), `fadeAfter` 8 (seconds a shard lies before it fades) | every skill cooldown (through `Modifiers`), shard step |
| `rite:bound-dead` | Rite of the Bound Dead | The marked dead break easily. The unmarked are harder to kill. | `marked` 1.3 (damage × on the Pinned, Named or in candlelight), `unmarked` 0.85 (damage × on every other enemy) | `world.hit` |

Three of the five are dealt at dusk. After the first Grave Knight falls (no earlier than 7:00, and at 8:00 at the latest) a **midnight rite** is dealt: three of the four not taken. The second rite stacks with the first for the rest of the night (`content/rites.ts` `MIDNIGHT_RITE`).

## Union: Funeral March
- `availableUnion(build)` returns `'funeral-march'` when Passing Bell and Pallbearers are both rank 6, and you don't already have it. Otherwise it returns `null`. rules-core puts it on the next reliquary (`Pending.reliquary.union`).
- `applyUnion(build, 'funeral-march')`: Funeral March takes the slot of whichever part came first, at rank 6 with `oath: null`, and keeps the larger endless count. The other slot is freed. Both Oaths are lost, and the offer says so (`unionText`). The vow, if owned, stays last.
- Neither part is ever dealt again once the union is made.
- Behaviour (rules-core): the coffin carries the bell, and every slam tolls. It uses Candlelight, Pinned and Named (see the `useText` table above).

## Vow: Ossuary Choir
- `vowReady(build)` is true once **two Bone skills are at rank 6**: Pallbearers, Grasping Plot, Murder of Ravens or Funeral March (`VOW_BONE_SKILLS`).
- Once earned, `skill:ossuary-choir` is in every hand until you take it or banish it. It needs no free skill slot: it goes in its own vow slot beside the six (see "Slots"). Its kicker reads "Vow earned · Takes no skill slot".
- The vow can be banished like any new skill. That is the way out for a player who does not want it in every hand.
- After Funeral March replaces Passing Bell, the Choir no longer repeats the bell: Funeral March is a Bone skill.
- rules-core emits the `vow` event when it is taken. Recording it in a codex is a later lane's job.

## Decided by the PM
- Endless ranks are per skill (`endless:<skill>`).
- Only new skills and new keepsakes can be banished.
- The vow has its own slot and is in every hand once earned.
- Funeral March takes the earlier slot at rank 6 with no Oath; the card says both Oaths are given up.
- Whetstone also boosts `mark` (Last Words), at a lower rate.
- Tallow also lengthens the Arc's fresh graves (`also: ['gravediggers-arc']`), and its first line names graves.
- The Rite of Salt reaches the sim once, through `Modifiers`. Fresh graves are ground too, so they are twice as wide under Salt.
- A reroll that cannot change the hand spends nothing (`canReroll`; the run puts it on `RunHud.canReroll`).
- After the union the Choir no longer repeats the bell, and the union card says so when you own the Choir.
- The run calls `rerollCards`, `banishCard`, `applyGear` and `applyRite`; it keeps no copies of its own. `BuildState.skills` is commented as "six slots plus the vow, always last".

## Open points for the PM
1. **Two Oath ideas touch other systems.** Potter's Field makes graves without the Arc, and Grave Shroud is gear that leaves a fresh grave. Both use the Fresh graves state from a non-Iron source, and both are live in the sim.
2. **Unkindness needs a Named enemy,** so it does nothing new without Last Words. The card could be held back until Last Words is owned, or the flock could pick the strongest enemy when nobody is Named.
3. **Pallbearer's Tread** no longer says "or pin": nothing in the night pins the hero. The pitch still has the old line.

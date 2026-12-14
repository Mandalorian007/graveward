# Build design (rules-build lane)

This document covers the build half of a night: cards, ranks, Oaths, keepsakes, gear, rites, the union and the vow. Code lives in `games/graveward/rules/build/` (C13) and `games/graveward/content/` (C16 plus `keepsakes.ts`, `gear.ts`, `rites.ts`, `cards.ts`). Copy and numbers live in one place, `content/`, and the rules read them from there. If this document and the code disagree, the code wins; please report the mismatch.

To print a seeded night of deals, run `pnpm exec tsx games/graveward/rules/build/deal-print.ts <seed> <levels>`.

## Level-up cards

### Card ids (C5)

| Kind | Id | Meaning |
|---|---|---|
| `skill` | `skill:<skill>` | A new skill at rank 1. Also used for the vow (`skill:ossuary-choir`). |
| `rank` | `rank:<skill>:<n>` | Rank `n` (2 to 5) for a skill you own. |
| `oath` | `oath:<skill>:oath` or `oath:<skill>:awakened` | Rank 6. Sets `OwnedSkill.oath`. |
| `keepsake` | `keep:<keepsake>` | A new keepsake at rank 1. |
| `keepsake-rank` | `keep-rank:<keepsake>:<n>` | Rank `n` (2 or 3) for a keepsake you carry. |
| `endless` | `endless:<skill>` | One endless rank for that skill (`OwnedSkill.endless += 1`). |

`endless:<skill>` names a skill where the C5 comment says `endless:<stat>`. `BuildState` has no field for build-wide stats, so an endless rank is a per-skill damage rank. See "Mismatches".

### How a hand of three is dealt (`fillHand`)
1. **The vow comes first.** Once Ossuary Choir is earned and a slot is free, it is in every hand until you take it or banish it.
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
4. **Anything still missing is an endless rank.** Skills at their top rank come first; any owned skill is used only as a last resort.

Both Oath cards can sit in the same hand. They are the choice between the Oath and the Awakened Oath, and taking one closes the other.

**Slots:** six skills and four keepsakes. With six skills no new-skill card is dealt. With four keepsakes no new-keepsake card is dealt.

**Top rank:** 6 for a skill with an Oath. 5 for Ossuary Choir, which has no Oath. Funeral March arrives at 6. Past the top rank, only endless ranks are dealt.

### `chainsWith` (the gold line)
- **Skill, rank and Oath cards:** owned skills (not the card's own) where one leaves a state the other uses (`chainLinks` in `content/skills.ts`, read from the pitch table), plus the Choir link: the Choir chains with every owned Candle skill, and the reverse.
- **Keepsake cards:** owned skills with a trait the keepsake lifts, plus owned skills whose Awakened Oath it would unlock (the skill has no Oath yet).
- **Endless cards:** always empty.

### Rerolls, banishes, salvage
- You start each night with **2 rerolls and 1 banish** (`START_REROLLS`, `START_BANISHES`).
- `rerollCards(build, hand, level, rng)` spends a reroll and deals a fresh hand that avoids the old one where it can (× 0.2). It returns `null` when none are left.
- **Only new things can be banished** (`canBanish(card)`: kind `skill`, the vow included, or `keepsake`). Ranks, Oaths and endless ranks of what you own are simply left unpicked, so a banish can never lock up your own build. The UI should grey out the banish on other cards.
- `banishCard(build, hand, cardId, level, rng)` spends the banish. It adds the card's family (`skill:<id>` or `keep:<id>`) to `build.banished`. That skill or keepsake never comes back tonight. The banished card is replaced and the other two stay. It returns `null`, and spends nothing, when no banish is left, the card is not in the hand, or the card cannot be banished.
- `salvageReliquary(build)` takes neither item from a reliquary and refunds one reroll. There is no cap.

## Skills: ranks and Oaths

Ranks 2 to 5 alternate between hitting harder and changing shape. Rank 6 is an Oath. The copy in `content/skills.ts` is the spec: rules-core implements exactly what each line says. "40% more damage" multiplies the skill's base damage. The rank 2 and rank 4 multipliers stack (1.4 × 1.4 = 1.96).

| Skill | 2 | 3 | 4 | 5 | Oath |
|---|---|---|---|---|---|
| Gravedigger's Arc (pitch) | 40% more damage | Sweeps a full half-circle | 40% more damage, graves last longer | A second swing behind you | **Sexton:** fresh graves pull nearby dead toward them. Awakened (Whetstone): **Six Feet Under**, the swing opens a trench that swallows weakened enemies. |
| Coffin Nails | 40% more damage | Five nails in the fan instead of three | 40% more damage, and pins hold a second longer | Nails pass through the first enemy and pin the one behind it too | **Nailed Shut:** a pinned enemy that dies bursts into three nails that pin its neighbours. |
| Hearse Wheel | 40% more damage | A second wheel, rolling the other way | 40% more damage, and the wheel rolls half again as far | Wheels are half again as big | **Last Ride:** on the way back, the wheel leaps from pinned enemy to pinned enemy, up to six times. |
| Vigil Candles (pitch) | Candles burn longer | 50% more scorch damage | Two candles at a time | A wider pool of light | **Wake:** standing in candlelight heals you. Awakened (Tallow): **Thousand Lights**, flame arcs between candles, building walls of fire. |
| Passing Bell | 40% more damage | The toll spreads half again as far | 40% more damage, and the toll stuns the dead for half a second | The toll throws the dead back three paces | **Death Knell:** any enemy under 15% life when the toll reaches it dies outright. |
| Last Words | The carving cuts 50% deeper | Two enemies are Named at once | The Named take 50% more damage from everything, up from 25% | When the Named dies, the name passes to the strongest enemy near it | **Here Lies:** when the Named dies it bursts, dealing a quarter of its life to everything near it. |
| Pallbearers (pitch) | The coffin slams more often | 50% more slam damage | A second coffin | A wider slam | **Honor Guard:** the bearers block enemies and their shots. Awakened (Black Ribbon): **Procession**, the coffins march through the horde to the nearest elite. |
| Grasping Plot | 40% more damage | Two plots open at a time | 40% more damage, and plots stay open two seconds longer | Plots are half again as wide | **Potter's Field:** anything that dies on a plot leaves a fresh grave. |
| Murder of Ravens | 40% more damage | Two more ravens join the flock | 40% more damage, and dives on the Pinned hit three times as hard, up from twice | Each dive tears on into a second enemy close by | **Unkindness:** the flock leaves you and circles the Named, diving it without pause until it dies. |
| Ossuary Choir (vow) | Echoes land at 75% of the strength, up from 50% | A third chorister | Echoes land at full strength | A fourth chorister | None (top rank 5) |

### Base behaviour the copy assumes (rules-core owns the base numbers)
- **Last Words:** the Named take **25% more damage from everything** at ranks 1 to 3. Rank 4 makes it 50%.
- **Murder of Ravens:** a dive on a Pinned enemy hits **twice as hard** at ranks 1 to 3. Rank 4 makes it three times.
- **Ossuary Choir:** **two choristers** stand behind you. Each repeats your Candle skill casts a beat later at **50% strength**.
- "Near it", "close by" and "a beat later" are rules-core's to size. Suggested: 8 m for Last Words rank 5, 3 m for Ravens rank 5, 4 m for Here Lies, 1 s for the Choir.
- "Three paces" for the Bell's rank 5 is a 3 m knockback.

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
| Murder of Ravens | Named | The ravens dive the Named first. |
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
`computeModifiers(build)` returns a new block. `computeModifiersInto(build, out)` fills a block you own, reuses its `flags` array, and does not allocate. Call it when the build changes.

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
There are ten items, two per slot. Each raises one flag equal to its id. `params` holds the numbers the flag's consumer reads (`GEAR[id].params`). `requires` lists skills the item needs to do anything; `touches` lists skills it works with.

| Flag | Slot | Name | What it does | Params | Read by |
|---|---|---|---|---|---|
| `long-spade` | weapon | The Long Spade | Gravedigger's Arc reaches twice as far and swings 35% slower. | `reach` 2 (multiplier on the swing's reach), `cooldown` 1.35 (multiplier on the Arc's cooldown only) | `rules/skills/gravediggers-arc` |
| `nailers-hammer` | weapon | Nailer's Hammer | Coffin Nails fly in one tight line instead of a fan, and every nail passes through everything in its way. | `spacing` 0.35 (metres between nails along the line; extra nails from Spare Nails join the line) | `rules/skills/coffin-nails` |
| `veiled-helm` | helm | Veiled Helm | You see elites three seconds before they rise, and the first hit from each one misses. | `warn` 3 (seconds of warning: emit `elite-rise` that much earlier with the elite still in its `rising` phase, so fx and HUD can show where it will stand) | director (elite spawn), hero (damage from elites) |
| `epitaph-mask` | helm | Epitaph Mask | Last Words names an elite first whenever one is near, and every Named enemy drops three extra shards. | `range` 20 (metres an elite is looked for), `shards` 3 (extra shards when a Named enemy dies) | `rules/skills/last-words`, kill/shard drop |
| `mourning-plate` | armor | Mourning Plate | 30% more life. Taking a hit lights a Vigil Candle at your feet, at most once every two seconds. | `every` 2 (seconds between candles). Life is `mods.maxLife` 1.3. The candle uses your Vigil Candles' rank and Oath, or rank 1 if you don't own them, and carries Candlelight. | hero (on hurt), `rules/skills/vigil-candles` |
| `grave-shroud` | armor | Grave Shroud | When your life falls below 30%, you sink into the earth for two seconds where nothing can touch you, and leave a fresh grave. Once a minute. | `below` 0.3 (life fraction), `duration` 2 (seconds untouchable; you can still move), `every` 60 (seconds between uses) | hero (on hurt), graves |
| `pallbearers-tread` | boots | Pallbearer's Tread | You move 12% slower, but nothing can push or pin you. | none (`mods.moveSpeed` 0.88). Immune to every knockback, pull and root on the hero. | hero (knockback and roots from brutes, the Grave Knight and the Bell-Eater) |
| `restless-boots` | boots | Restless Boots | Skills come round 20% faster while you move and 25% slower while you stand still. | `moving` 0.8, `still` 1.25 (cooldown multipliers, applied on top of `Modifiers.cooldown` while `hero.moving` is true or false) | skill cooldown tick |
| `bell-ringers-rope` | relic | Bell-Ringer's Rope | Passing Bell tolls a second time, a moment after the first. | `delay` 0.8 (seconds). Funeral March: every slam's toll rings twice. | `rules/skills/passing-bell`, Funeral March |
| `rosary-of-teeth` | relic | Rosary of Teeth | Every chain that fires heals you 1 life, up to 5 a second. | `heal` 1 (life per `chain` event), `perSecond` 5 (cap) | chain events → hero |

### Reliquary (`rollReliquary`)
- It returns two different items you do not wear.
- **Usable first:** an item whose `requires` you don't meet appears only if fewer than two usable items are left.
- **Weights:** 1 base, × 3 if its slot is empty (`RELIC_WEIGHT.emptySlot`), × 2 if it touches a skill you own, and × 0.25 for the second item if it shares the first item's slot.
- `applyGear(build, id)` wears the item and replaces whatever was in that slot. Unknown ids are ignored.
- **Salvage** refunds a reroll (`salvageReliquary`).

## Rites (`content/rites.ts`)
`dealRites(rng)` returns all three in a stable order at dusk. `applyRite(build, id)` takes one, and each rite can be taken only once.

| Flag | Name | Rule | Numbers | Read by |
|---|---|---|---|---|
| `rite:salt` | Rite of Salt | Ground effects are twice as large and last half as long. | `groundRadius` × 2, `groundDuration` × 0.5, folded into `Modifiers` | every ground effect (through `Modifiers`) |
| `rite:open-gate` | Rite of the Open Gate | Twice the dead, twice the shards. | `spawn` 2 (multiplier on the director's spawn budget), `shards` 2 (multiplier on each shard's XP) | director, shard drop |
| `rite:mourning` | Rite of Mourning | Every elite you kill makes you permanently stronger tonight. | `damagePerElite` 0.1 (every skill +10% damage per elite killed, additive: 3 elites = × 1.3), `lifePerElite` 0.1 (max life +10% per elite, additive, and heal the gain) | elite kill → run state |

## Union: Funeral March
- `availableUnion(build)` returns `'funeral-march'` when Passing Bell and Pallbearers are both rank 6, and you don't already have it. Otherwise it returns `null`. rules-core puts it on the next reliquary (`Pending.reliquary.union`).
- `applyUnion(build, 'funeral-march')`: Funeral March takes the slot of whichever part came first, at rank 6 with `oath: null`, and keeps the larger endless count. The other slot is freed. Both Oaths are lost.
- Neither part is ever dealt again once the union is made.
- Behaviour (rules-core): the coffin carries the bell, and every slam tolls. It uses Candlelight, Pinned and Named (see the `useText` table above).

## Vow: Ossuary Choir
- `vowReady(build)` is true once **two Bone skills are at rank 6**: Pallbearers, Grasping Plot, Murder of Ravens or Funeral March (`VOW_BONE_SKILLS`).
- Once earned, `skill:ossuary-choir` is in every hand while a skill slot is free, until you take it or banish it. Its kicker reads "Vow · Earned tonight".
- rules-core emits the `vow` event when it is taken. Recording it in a codex is a later lane's job.

## Mismatches for the PM
1. **`.gitignore` hides `rules/build/`.** The root `.gitignore` line `build/` matches `games/graveward/rules/build/`, so the M0 C13 stub was never committed. As a result, `main` doesn't typecheck (`rules/run.ts` imports `./build`), Biome skips the folder (`vcs.useIgnoreFile`), and `check-boundaries.mjs` skips it too (`SKIP_DIRS` has `build`). I committed my files with `git add -f`. Fix: change `.gitignore` to `/build/`, and in `check-boundaries.mjs` skip `build` only at the repo root.
2. **Endless card ids.** C5 says `endless:<stat>`, but `BuildState` has nowhere to store build-wide stats. I used `endless:<skill>` (kind `endless`, `skill` set), which increments `OwnedSkill.endless`, the field the contract already has. Proposed: update the C5 comment.
3. **Reroll, banish and salvage are not in C13.** I added `rerollCards`, `banishCard` and `salvageReliquary` beside the contract functions, so the counters and the banish list stay in one lane. rules-core's `choose` should call them. A banish replaces only the banished card; the other two stay.
4. **The vow and full slots.** With six skills there is no room for Ossuary Choir, and two Bone skills at rank 6 usually means six slots are full. Funeral March frees one slot. Otherwise the Choir only shows up if you reach the vow before filling your slots. Options: (a) leave it as is; (b) let the vow card replace your lowest-rank skill; (c) give the vow a seventh slot. I recommend (b) for a later round.
5. **Union loses both Oaths.** Funeral March is a new skill at rank 6 with no Oath. That reads cleanly, but Honor Guard and Procession end when you merge. Merging is the player's choice (the reliquary offers it next to the gear), so I think this is fine.
6. **Whetstone and "blades".** The pitch says blades and swings. The only blade-like skill in scope that isn't a swing is Last Words (carving), so Whetstone lifts `mark` too, at a lower rate.
7. **Two new Oath ideas touch other systems.** Potter's Field makes graves without the Arc, and Grave Shroud is gear that leaves a fresh grave. Both use the Fresh graves state from a non-Iron source. The pitch table lists only what each skill leaves, not gear or Oaths, so I believe this is within the rules. Flag it if not.

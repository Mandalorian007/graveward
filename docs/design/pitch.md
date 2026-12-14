# Graveward: look and systems pitch (canonical)

This is a transcription of the pitch artifact (https://claude.ai/artifact/HQ7ki2dTqsFX2bm9mzv6FL). The artifact itself is copied verbatim to `docs/design/pitch-demo.html`. Open it in a browser to see the look reference, a three.js scene that plays itself.

Under D-001 this document is canonical. If a later doc disagrees with it, this document wins, unless an entry in `docs/DECISIONS.md` says otherwise.

---

## The look (the reference scene)

> Visual direction reference. The scene sets mood, lighting and theme. It is not final UX or final art.

- **Setting:** a moonlit graveyard in fog, lit by braziers. A crypt, dead trees, an iron fence, headstones.
- **Hero:** an armoured warden with a glowing sword.
- **Enemies:** instanced skeletons and wraiths, with a Grave Knight elite that has a name plate.
- **Effects:** bloom and a colour grade.
- **HUD:**
  - Health orb on the left and faith orb on the right.
  - XP bar with the level ("LEVEL 7").
  - Skill slots.
  - Dawn clock at the top ("DAWN IN 06:30").
  - Kill count ("RISEN SLAIN").
  - Damage numbers, a "LEVEL UP" banner and a Pause button.
  - It plays itself until you "Take control".

---

## Systems pitch, second pass: how a night builds a character

Graveward keeps the structure that makes Survivor's Bane and Vampire Survivors work, and fills it with skills of its own. Every skill is a tool of the graveyard: spade, nails, candles, bell, coffin, ravens. All names and numbers are proposals.

### The structure we are borrowing

**From Survivor's Bane:**
- Start with one skill and no gear.
- Six skill slots, with offers from any class.
- Skills cast themselves; you only move.
- The top rank changes what a skill does.
- Elites drop gear that reshapes the build.
- Hidden skills are earned during a run.
- Exit points let you push your luck.

**From Vampire Survivors:**
- Passive items are picked alongside weapons.
- A weapon plus the right passive evolves.
- Two maxed weapons can merge into one.
- Run-wide rule cards bend everything.
- Elite chests are the big reward moment.
- Once everything is maxed, small upgrades continue without end.

**What neither does well, and Graveward should:** close-range builds that are worth playing, skills that react to each other on screen, and a way to practise a build.

### What you configure in a night

| Layer | What it is |
|---|---|
| **Skills** | Six slots. Each has six ranks. |
| **Keepsakes** | Four passive slots. Three ranks each. |
| **Oaths** | The rank 6 ending you pick for a skill. |
| **Gear** | Five slots, dropped by elites. |
| **Rites** | Two rule cards that bend the whole night. |
| **Chains and unions** | What your skills do to each other. |

### Level-up cards

Soul shards fill the bar. Each level pauses the fight and deals three cards. A ten-minute night gives about 24 levels. That is not enough to max everything, so every night is a different half-finished masterpiece.

- A card is a **new skill**, a **rank** for a skill you own, or a **keepsake**.
- At least one card always advances something you already have.
- Skills come from all three schools whatever your class. Your class sets the starting skill and one passive.
- You get two rerolls and one banish per night. Salvaging a gear drop refunds a reroll.

### Three schools, twelve skills

**Iron (the Warden)**
- **Gravedigger's Arc:** a wide spade swing. Everything it kills is buried, leaving a fresh grave.
- **Coffin Nails:** a fan of long nails that pin the dead where they stand.
- **Fence Line:** iron pickets erupt from the ground in a row, impaling enemies and blocking a lane.
- **Hearse Wheel:** a burning wheel rolls out through the horde and comes back.

**Candle (the Lamplighter)**
- **Vigil Candles:** you leave lit candles behind you. Their light scorches the dead.
- **Passing Bell:** a toll that spreads outward and sets things off.
- **Censer:** a swinging thurible circles you, trailing smoke that weakens what it touches.
- **Last Words:** carves an epitaph on the strongest enemy nearby. That enemy is Named until it dies.

**Bone (the Ossuarist)**
- **Pallbearers:** four spirits carry a coffin around you and bring it down hard.
- **Murder of Ravens:** ravens circle overhead, then dive.
- **Grasping Plot:** hands break out of a patch of ground and hold whatever walks over it.
- **Restless Hound:** a bone hound that drags an enemy to you and fetches shards.

### Ranks, then an Oath

Ranks 2 to 5 alternate between hitting harder and changing shape, so every pick shows on screen. Rank 6 is an Oath that changes what the skill does. Every skill has one Oath that is always offered. It also has a stronger **Awakened Oath** that only appears if you carry the matching keepsake.

**Gravedigger's Arc**

| Rank | Effect |
|---|---|
| 2 | 40% more damage |
| 3 | Sweeps a full half-circle |
| 4 | 40% more damage, and graves last longer |
| 5 | A second swing behind you |
| Oath | **Sexton.** Fresh graves pull nearby dead toward them. |
| Awakened Oath (needs Whetstone) | **Six Feet Under.** The swing opens a trench that swallows weakened enemies. |

**Vigil Candles**

| Rank | Effect |
|---|---|
| 2 | Candles burn longer |
| 3 | 50% more scorch damage |
| 4 | Two candles at a time |
| 5 | A wider pool of light |
| Oath | **Wake.** Standing in candlelight heals you. |
| Awakened Oath (needs Tallow) | **Thousand Lights.** Flame arcs between candles, building walls of fire. |

**Pallbearers**

| Rank | Effect |
|---|---|
| 2 | The coffin slams more often |
| 3 | 50% more slam damage |
| 4 | A second coffin |
| 5 | A wider slam |
| Oath | **Honor Guard.** The bearers block enemies and their shots. |
| Awakened Oath (needs Black Ribbon) | **Procession.** The coffins march through the horde to the nearest elite. |

### Keepsakes

Small things carried from the living. Each one lifts every skill with a matching trait, and each is the key to some skill's Awakened Oath. Four slots, three ranks.

| Keepsake | Effect |
|---|---|
| Whetstone | Blades and swings hit harder. |
| Spare Nails | One more projectile on everything thrown. |
| Tallow | Anything left on the ground lasts longer. |
| Black Ribbon | One more spirit or beast per summon. |
| Hourglass | Every skill comes round faster. |
| Ferryman's Coin | Shards fly to you from farther away. |

### Gear

Gear has five slots: weapon, helm, armor, boots and relic. The first elite falls at 2:30, and another arrives about every 90 seconds. Each leaves a **reliquary**: choose one of two items, or salvage both for a reroll. Gear is where the rule-breaking effects live.

| Slot | Item | Effect |
|---|---|---|
| Weapon | The Long Spade | Gravedigger's Arc reaches twice as far and swings slower. |
| Helm | Veiled Helm | You see elites before they rise, and the first hit from each one misses. |
| Armor | Mourning Plate | More life. Taking a hit lights a Vigil Candle at your feet. |
| Boots | Pallbearer's Tread | Slower, but nothing can push or pin you. |
| Relic | Bell-Ringer's Rope | Passing Bell tolls a second time. |

### Rites: two cards that bend the night

You choose one Rite at dusk and a second at midnight, after the mini-boss. A Rite changes a rule for the rest of the run, so the same six skills play differently under a different Rite.

| Rite | Rule |
|---|---|
| Rite of Salt | Ground effects are twice as large and last half as long. |
| Rite of the Open Gate | Twice the dead, twice the shards. |
| Rite of Mourning | Every elite you kill makes you permanently stronger tonight. |
| Rite of the Quiet Hour | Skills come round much faster, but shards fade if you leave them. |

### Chains

Chains are the part neither reference game has. One skill leaves a state on the dead or on the ground, and another cashes it in, so two skills together do something neither does alone.

| State | Meaning |
|---|---|
| **Fresh graves** | Left by the spade. Bone skills rise from them. |
| **Pinned** | Nails and hands hold the dead still for heavy hits. |
| **Candlelight** | Ground that strengthens what happens inside it. |
| **Named** | One marked target that other skills hunt. |

**Four rules that keep chains readable**
1. There are four states, no more. Each has one colour and one mark on the ground or over an enemy, and nothing else uses that colour.
2. Every skill card says what it leaves and what it uses. You never need a wiki.
3. Level-up cards call out a match. If a card chains with something you own, that line is lit in gold on the card.
4. The first time a chain fires, the game names it in one line on screen, then stays quiet.

### Unions

Take two particular skills to rank 6, and the next reliquary can merge them into one stronger skill. That frees a slot for something new late in the night.

| Union | Made from | Effect |
|---|---|---|
| **Funeral March** | Passing Bell + Pallbearers | The coffin carries the bell. Every slam tolls. |
| Iron Maiden | Coffin Nails + Fence Line | Pickets close around every pinned enemy. |
| Carrion Verdict | Last Words + Murder of Ravens | The whole flock falls on the Named, then names the next. |

### Vows: skills you earn mid-night

Some skills stay out of the pool until you meet a condition during the run. The first time you trigger one it goes into your codex, so next time you can aim for it.

| Vow | Condition | Effect |
|---|---|---|
| **Ossuary Choir** | Take two Bone skills to rank 6. | Skeletal choristers who repeat your Candle skills. |
| Unmarked Grave | Seal three open graves in one night. | A pit opens under the thickest part of the horde. |
| Deathwatch | Spend a full minute inside candlelight. | A swarm of beetles that ticks louder as an elite weakens. |

### Three builds this makes possible

- **The Procession:** Pallbearers, Passing Bell, Vigil Candles, Black Ribbon. Lay a path of candles and let the coffins walk it. Ends in Funeral March.
- **Nailed Down:** Coffin Nails, Fence Line, Hearse Wheel, Spare Nails. Pin the horde in a lane, then send the wheel through it.
- **Gravedigger:** Gravedigger's Arc, Grasping Plot, Restless Hound, Whetstone. The melee build. Every kill is a grave, and every grave fights for you.

### The yard gives you reasons to move

- **Fonts** restore life. They are far apart, so retreating has a cost.
- **Pyre shrines** give a short beam that melts elites.
- **Storm shrines** arc lightning to everything near you for a few seconds.
- **Open graves** keep spawning the dead until you stand on them to seal them.

### Dawn, then push your luck

The **Bell-Eater** arrives at 10:00. Beat it and the night is won. Then you choose: leave with your rewards, or stay. Exits come again at 15, 20 and 25 minutes, and the dead get stronger each time. Once everything is maxed, level-ups keep giving small endless ranks, so a long night never runs out of cards.

### What the references leave weak

- **Melee pays.** Iron skills grant **Guard**: you take less damage for each enemy close to you.
- **A practice yard.** Pick any skills, keepsakes and gear and test them, with no rewards.
- **A daily night.** One seed for everyone, with a board for your server.

---

## First build: locked scope

> You asked me to decide. This is the smallest build that lets you feel all the layers working together in one ten-minute night.

| Skill | Leaves | Uses |
|---|---|---|
| Gravedigger's Arc | Fresh graves | |
| Coffin Nails | Pinned | |
| Hearse Wheel | | Pinned |
| Vigil Candles | Candlelight | Fresh graves |
| Passing Bell | | Candlelight, Named |
| Last Words | Named | |
| Pallbearers | | Candlelight, Pinned |
| Grasping Plot | Pinned | Fresh graves |
| Murder of Ravens | | Named, Pinned |

- **Class:** the Warden, starting with one random Iron skill.
- **Skills:** the nine above, six ranks each, one Oath each. Three also get an Awakened Oath: Gravedigger's Arc, Vigil Candles and Pallbearers.
- **Keepsakes:** Whetstone, Spare Nails, Tallow, Black Ribbon.
- **Gear:** five slots, ten items, two per slot.
- **Rites:** three, with one pick at dusk.
- **One union and one vow:** Funeral March and Ossuary Choir.
- **The dead:** shamblers, wraiths, brutes, the Grave Knight elite, and the Bell-Eater at dawn.
- **Held for later:** Fence Line, Censer, Restless Hound, the other two classes, the midnight Rite, Endless, and the daily night.

## What to watch for when you play (playtest questions)

1. Can you tell which state is which at a glance, in the middle of a horde?
2. Do you notice a chain firing without being told?
3. Does a level-up ever feel like there was no good card?
4. Does the melee build survive to dawn?
5. Do five gear slots feel like choices, or like filling boxes?

## Sources (from the artifact)

- Blizzard: Splintered Souls update notes (the original Survivor's Bane rules).
- Blizzard: Cull the Unworthy in Survivor's Bane (exits, rewards and skill changes).
- Blizzard: Galvanize Your Resolve with Iron Gambit (Endless buffs and variants).
- M. Baker: Best Survivor's Bane skills (a community guide).
- Of Zen and Computing: Survivor's Bane guide (a community guide).
- The Vampire Survivors points come from general knowledge of the game; they were not looked up for the page.

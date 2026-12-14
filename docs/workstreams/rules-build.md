# rules-build (wave 1) · Branch: ws/rules-build

**Owns:**
- `games/graveward/rules/build/**`
- `games/graveward/content/**`
- `docs/design/build-design.md`

**Contracts:** you own C13 (`rules/build/index.ts`; keep every signature; you may add exports) and C16 (`content/skills.ts`; keep the existing fields; you may add). You fill `BuildState` and `Modifiers` (C2) and produce `Card` (C5).

**Goal:** the build half of the game. Every level-up should feel like a real decision, every card should explain itself in one glance, and the gold chain line should make a player say "oh, that goes with my candles". Read `pitch.md` "Level-up cards", "Ranks, then an Oath", "Keepsakes", "Gear", "Rites", "Chains", "Unions", "Vows" and "First build: locked scope".

## Items
1. **Card dealing** (`dealCards`):
   - Three cards: new skill, rank, Oath (at rank 6, choosing Oath or Awakened; Awakened only if you carry the keepsake), keepsake, keepsake rank.
   - At least one advances something you own.
   - Six skill slots and four keepsake slots respected; banished ids never come back.
   - Weighting favours chain matches a little.
   - `chainsWith`: owned skills whose leaves/uses meet this card's (from `SKILLS`).
   - Reroll and banish counts (2 / 1); salvage refunds a reroll.
   - When everything is maxed, deal `endless` cards (small stat ranks), even though Endless the mode is held.
2. **Ranks and Oaths copy:**
   - Rank 2–5 lines for the six skills the pitch leaves blank (alternate harder / changes shape, each visible on screen).
   - An Oath for every skill. Awakened Oaths stay on Arc, Candles and Pallbearers only.
   - Write them in the pitch's voice. The rules-core lane implements the behaviour from your copy, so make every line concrete ("A second wheel, rolling the other way"), never vague.
3. **Keepsakes** (Whetstone, Spare Nails, Tallow, Black Ribbon), three ranks each. Their effects go into `computeModifiers` by trait.
4. **Gear:**
   - Ten items, two per slot: the pitch's five plus five more in the same spirit, each one rule-breaking or build-shaping, never a plain stat stick.
   - Effects are numbers in `Modifiers` plus named `flags`.
   - Document every flag (id, meaning, which skill reads it) in `build-design.md`; rules-core implements the consumers.
   - `rollReliquary` gives two items you can use (prefer empty slots and items that touch your skills).
5. **Rites:** Salt, Open Gate and Mourning as flags plus modifiers; `dealRites` offers all three at dusk.
6. **Union and vow:**
   - `availableUnion`: Funeral March when Passing Bell and Pallbearers are both at rank 6. `applyUnion` merges them into one slot and frees the other.
   - Ossuary Choir unlocks (dealt as a card) once two Bone skills reach rank 6.
7. **Content:**
   - Every id has a name and copy.
   - Card copy helpers for the hud lane: `cardText(card, build): { title, kicker, body, leaves: StateId[], uses: StateId[], chainLine: string | null }`, exported from `content/cards.ts`.
   - Gear, keepsake and rite copy as well.
8. **Tests:**
   - Exhaustive deal-rule tests (property-style over seeds).
   - Modifiers per keepsake rank.
   - Gear flags present in the docs.
   - Content validation: unique ids, every card has copy, leaves/uses equal the pitch table.
9. **`docs/design/build-design.md`:** every number and flag, and a final "Mismatches for the PM".

## Done when
- `pnpm check` and `pnpm build` pass.
- A seeded deal printout over 24 levels reads like interesting choices; paste one into your log.

## Log

### 2026-12-14 · wave 1 · rules-build

**What landed**
- `games/graveward/content/skills.ts` (C16): rank 2–5 copy and an Oath for every skill, Ossuary Choir ranks, and a `useText` line for each state each skill uses (the gold chain line and the chain spec for rules-core). Also `maxRank`, `chainLinks`, `chains` and `SPECIAL_SKILLS`. Leaves/uses are unchanged (the pitch table).
- `content/keepsakes.ts`, `content/gear.ts` (10 items, flags + params), `content/rites.ts` (Salt, Open Gate, Mourning), `content/cards.ts` (`cardText`, `skillChainLine`, `keepsakeChainLine`, `stateList`, `ENDLESS_DAMAGE_PER_RANK`).
- `rules/build/` (C13): `index.ts` (`createBuild` + re-exports), `deal.ts` (cards, reroll, banish, `applyCard`), `modifiers.ts`, `reliquary.ts` (gear, union, vow, rites), `deal-print.ts` (a seeded printout).
- Tests: `rules/build/build.test.ts` (property-style over 300 seeded 40-level nights with random rerolls, banishes, reliquaries and the union; determinism; chain bias; Oath, Awakened and endless; the vow; modifiers per keepsake rank; gear; the flags-documented check) and `content/content.test.ts` (ids, the pitch table, copy for every possible card, no vague rank lines).
- `docs/design/build-design.md`: every number and flag, and "Mismatches for the PM".

**How to see it:** `pnpm exec tsx games/graveward/rules/build/deal-print.ts <seed> 24`. In the game, cards show once rules-core deals them and hud renders `cardText`.

**Contracts exposed** (all C13 signatures unchanged)
- `createBuild(classId, rng): BuildState`, `dealCards(build, level, rng): Card[]`, `applyCard(build, card): void`, `computeModifiers(build): Modifiers`, `rollReliquary(build, rng): GearId[]`, `applyGear(build, gearId): void`, `availableUnion(build): SkillId | null`, `applyUnion(build, union): void`, `dealRites(rng): RiteId[]`.
- Added:
  - `rerollCards(build, hand, level, rng): Card[] | null`;
  - `banishCard(build, hand, cardId, level, rng): Card[] | null`;
  - `canBanish(card): boolean`;
  - `salvageReliquary(build): void`;
  - `applyRite(build, rite): void`;
  - `vowReady(build): boolean`;
  - `computeModifiersInto(build, out): Modifiers` (allocation-free);
  - `emptyModifiers()`, `endlessMultiplier(owned): number`, `hasFlag(mods, flag)`;
  - `advances`, `cardFamily`, `fillHand`, `candidates`, `skillChainsWith`, `keepsakeChainsWith`;
  - constants `WEIGHT`, `RELIC_WEIGHT`, `SKILL_SLOTS`, `HAND_SIZE`, `START_REROLLS`, `START_BANISHES`, `VOW_BONE_SKILLS`, `BASE_PICKUP_RADIUS`, `IRON_STARTERS`.
- `cardText(card: Card, build: BuildState): { title: string; kicker: string; body: string; leaves: StateId[]; uses: StateId[]; chainLine: string | null }` from `content/cards.ts`.
- Gear flags (`Modifiers.flags`): `long-spade`, `nailers-hammer`, `veiled-helm`, `epitaph-mask`, `mourning-plate`, `grave-shroud`, `pallbearers-tread`, `restless-boots`, `bell-ringers-rope`, `rosary-of-teeth`. Rite flags: `rite:salt`, `rite:open-gate`, `rite:mourning`. Numbers are in `GEAR[id].params` and `RITES[id].params`; meanings are in build-design.md.

**Verified vs assumed**
- Verified by tests:
  - every deal rule over 300 seeds;
  - determinism;
  - chain cards drawn about 1.5× as often;
  - Oaths gate on rank 5, and Awakened Oaths on the keepsake;
  - endless ranks once everything is maxed;
  - banish never returns a family;
  - the union merge and the vow unlock;
  - modifier numbers;
  - every flag and param is in the doc.
- Assumed:
  - the base numbers the rank copy is relative to (Last Words 25%, Ravens ×2 on the Pinned, Choir 2 choristers at 50%); listed in build-design.md for rules-core;
  - that a reliquary arrives about every 3–4 levels (the printout uses levels 7, 10, 13…).

**Proposed decisions**
1. Endless card ids are `endless:<skill>`, one per skill at +10% damage, not `endless:<stat>`.
2. Only new skills and keepsakes can be banished (`canBanish`).
3. The earned vow is in every hand while a slot is free.
4. Funeral March takes the earlier slot at rank 6 with no Oath.
5. Whetstone also lifts `mark` (Last Words carves).

**Open issues**
- The vow rarely fits once six slots are full. See Mismatch 4 in build-design.md.
- `rules/run.ts` (M0 stub) calls `computeModifiers` every step, which allocates. rules-core should cache with `computeModifiersInto` when the build changes.

**Requests**
1. **PM, `.gitignore`:** `build/` matches `games/graveward/rules/build/`, so the M0 C13 stub never reached `main`, and `main` does not typecheck (`rules/run.ts` imports `./build`). Please change the line to `/build/`. My branch force-adds the folder.
2. **PM/shell, `scripts/check-boundaries.mjs`:** `SKIP_DIRS` has `build`, so the boundary check never scans `rules/build/`. Biome also skips it through `vcs.useIgnoreFile`. Both clear up with the `.gitignore` fix plus skipping `build` only at the root. I checked by hand that `rules/build/` imports only `content/`, `../rng` and `../types`.
3. **PM, `rules/types.ts`:** the C5 `Card.id` comment should say `endless:<skill>`.
4. **rules-core:**
   - call `rerollCards`, `banishCard`, `salvageReliquary` and `applyRite` from `choose`;
   - read `useText` and rank copy as the spec;
   - read `endlessMultiplier(owned)` for skill damage.
5. **hud:**
   - render `cardText`;
   - grey out banish where `canBanish(card)` is false;
   - get gear and rite copy from `GEAR[id].name/text` and `RITES[id].name/rule/detail`;
   - get slot names from `SLOT_NAME`.

**Sample deal (seed 1, 24 levels; `>` is the stand-in picker's choice, `[gold]` is the chain line)**
```
Seed 1. Start: Coffin Nails. Rite: Rite of Salt.
L2:
    Rank 2 | Coffin Nails: 40% more damage
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.
  > New skill · Bone | Pallbearers: Four spirits carry a coffin around you and bring it down hard.  [gold] With your Coffin Nails: The coffin crushes the Pinned for three times the damage.
L3:
    New skill · Bone | Grasping Plot: Hands break out of a patch of ground and hold whatever walks over it.  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] With your Coffin Nails: The ravens hit the Pinned twice as hard.
  > Rank 2 | Coffin Nails: 40% more damage  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
L4:
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.
    New skill · Iron | Hearse Wheel: A burning wheel rolls out through the horde and comes back.  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
  > Rank 2 | Pallbearers: The coffin slams more often  [gold] With your Coffin Nails: The coffin crushes the Pinned for three times the damage.
L5:
  > Rank 3 | Pallbearers: 50% more slam damage  [gold] With your Coffin Nails: The coffin crushes the Pinned for three times the damage.
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.
    New skill · Candle | Vigil Candles: You leave lit candles behind you. Their light scorches the dead.  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
L6:
    New skill · Candle | Last Words: Carves an epitaph on the strongest enemy nearby. It is Named until it dies.
  > Rank 4 | Pallbearers: A second coffin  [gold] With your Coffin Nails: The coffin crushes the Pinned for three times the damage.
    New skill · Candle | Vigil Candles: You leave lit candles behind you. Their light scorches the dead.  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
L7:
  > Rank 3 | Coffin Nails: Five nails in the fan instead of three  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.
    New skill · Candle | Last Words: Carves an epitaph on the strongest enemy nearby. It is Named until it dies.
  Reliquary: Rosary of Teeth / Nailer's Hammer -> Rosary of Teeth
L8:
    New skill · Iron | Hearse Wheel: A burning wheel rolls out through the horde and comes back.  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
  > Rank 5 | Pallbearers: A wider slam  [gold] With your Coffin Nails: The coffin crushes the Pinned for three times the damage.
    Rank 4 | Coffin Nails: 40% more damage, and pins hold a second longer  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
L9:
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.
  > Rank 4 | Coffin Nails: 40% more damage, and pins hold a second longer  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
L10:
    New keepsake | Whetstone: Swings deal 25% more damage. Carvings deal 15% more.
    New skill · Bone | Grasping Plot: Hands break out of a patch of ground and hold whatever walks over it.  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
  > Rank 5 | Coffin Nails: Nails pass through the first enemy and pin the one behind it too  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
  Reliquary: Veiled Helm / Mourning Plate -> Veiled Helm
L11:
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] With your Coffin Nails: The ravens hit the Pinned twice as hard.
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.
  > Oath · Pallbearers | Honor Guard: The bearers block enemies and their shots.  [gold] With your Coffin Nails: The coffin crushes the Pinned for three times the damage.
L12:
    New skill · Iron | Hearse Wheel: A burning wheel rolls out through the horde and comes back.  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
    New skill · Bone | Grasping Plot: Hands break out of a patch of ground and hold whatever walks over it.  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
  > Oath · Coffin Nails | Nailed Shut: A pinned enemy that dies bursts into three nails that pin its neighbours.  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
L13:
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.
  > New skill · Candle | Vigil Candles: You leave lit candles behind you. Their light scorches the dead.  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
    Endless rank 1 | Pallbearers: 10% more damage.
  Reliquary: Pallbearer's Tread / Nailer's Hammer -> Pallbearer's Tread
L14:
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] With your Coffin Nails: The ravens hit the Pinned twice as hard.
    New keepsake | Tallow: Anything left on the ground lasts 25% longer.  [gold] Lifts your Vigil Candles. Unlocks Thousand Lights for your Vigil Candles.
  > Rank 2 | Vigil Candles: Candles burn longer  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
L15:
    New skill · Bone | Grasping Plot: Hands break out of a patch of ground and hold whatever walks over it.  [gold] With your Pallbearers: The coffin crushes the Pinned for three times the damage.
    New keepsake | Black Ribbon: One more spirit or beast per summon.  [gold] Lifts your Pallbearers.
  > Rank 3 | Vigil Candles: 50% more scorch damage  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
L16:
    New skill · Iron | Hearse Wheel: A burning wheel rolls out through the horde and comes back.  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
    New skill · Candle | Last Words: Carves an epitaph on the strongest enemy nearby. It is Named until it dies.
  > Rank 4 | Vigil Candles: Two candles at a time  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
  Reliquary: Grave Shroud / Nailer's Hammer -> Grave Shroud
L17:
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.  [gold] With your Vigil Candles: A candle lights itself on every fresh grave you pass.
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.  [gold] With your Vigil Candles: The toll makes candlelight flare, scorching everything in it.
  > Rank 5 | Vigil Candles: A wider pool of light  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
L18:
    New skill · Candle | Last Words: Carves an epitaph on the strongest enemy nearby. It is Named until it dies.
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] With your Coffin Nails: The ravens hit the Pinned twice as hard.
  > Oath · Vigil Candles | Wake: Standing in candlelight heals you.  [gold] With your Pallbearers: The coffin slams twice as hard in candlelight.
L19:
  > New skill · Iron | Hearse Wheel: A burning wheel rolls out through the horde and comes back.  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
    New keepsake | Black Ribbon: One more spirit or beast per summon.  [gold] Lifts your Pallbearers.
    Endless rank 1 | Pallbearers: 10% more damage.
  Reliquary: Restless Boots / Nailer's Hammer -> Restless Boots
L20:
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] With your Coffin Nails: The ravens hit the Pinned twice as hard.
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.  [gold] With your Vigil Candles: The toll makes candlelight flare, scorching everything in it.
  > Rank 2 | Hearse Wheel: 40% more damage  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
L21:
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.  [gold] With your Vigil Candles: A candle lights itself on every fresh grave you pass.
    New keepsake | Whetstone: Swings deal 25% more damage. Carvings deal 15% more.
  > Rank 3 | Hearse Wheel: A second wheel, rolling the other way  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
L22:
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] With your Coffin Nails: The ravens hit the Pinned twice as hard.
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.  [gold] With your Vigil Candles: A candle lights itself on every fresh grave you pass.
  > Rank 4 | Hearse Wheel: 40% more damage, and the wheel rolls half again as far  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
  Reliquary: Mourning Plate / Nailer's Hammer -> Mourning Plate
L23:
  > New skill · Bone | Grasping Plot: Hands break out of a patch of ground and hold whatever walks over it.  [gold] Works with your Pallbearers and Hearse Wheel.
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.  [gold] With your Vigil Candles: The toll makes candlelight flare, scorching everything in it.
    Rank 5 | Hearse Wheel: Wheels are half again as big  [gold] With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin.
L24:
    New skill · Candle | Passing Bell: A toll that spreads outward and sets things off.  [gold] With your Vigil Candles: The toll makes candlelight flare, scorching everything in it.
    New skill · Iron | Gravedigger's Arc: A wide spade swing. Everything it kills is buried, leaving a fresh grave.  [gold] Works with your Vigil Candles and Grasping Plot.
  > Rank 2 | Grasping Plot: 40% more damage  [gold] Works with your Pallbearers and Hearse Wheel.
L25:
    New skill · Bone | Murder of Ravens: Ravens circle overhead, then dive.  [gold] Works with your Coffin Nails and Grasping Plot.
  > Rank 5 | Hearse Wheel: Wheels are half again as big  [gold] Works with your Coffin Nails and Grasping Plot.
    New skill · Candle | Last Words: Carves an epitaph on the strongest enemy nearby. It is Named until it dies.
End: Coffin Nails 6 (oath), Pallbearers 6 (oath), Vigil Candles 6 (oath), Hearse Wheel 5, Grasping Plot 2. Keepsakes: . Gear: rosary-of-teeth, veiled-helm, restless-boots, mourning-plate.
```

### 2026-12-14 · Review pass · rules-build

A second pair of eyes on the lane: correctness, copy read as a first-time player, and the PM's decisions.

**PM decisions put in**
- **The vow has its own slot.** Ossuary Choir no longer needs a free skill slot. Once earned it is the first card of every hand (rerolls too) until taken or banished. It is stored as the last entry of `build.skills`, so `build.skills.length` can be 7. New exports: `skillSlotsUsed(build)` (the six), `vowSkill(build)`, `VOW_SKILL`. No contract type changed.
- **Union copy.** New `unionText(union, build)` in `content/cards.ts` for the reliquary offer. It says the union replaces both parts, frees a slot and gives up both Oaths, by name.
- Endless per skill, banish only new things, and Whetstone boosting `mark` were already so; the design doc now lists them as decided.

**Bugs fixed (each has a test in `rules/build/build.test.ts`)**
- The vow needed a free slot, so most builds never saw it. Tests: "the vow needs no free slot…", "the vow does not use a slot…", "the vow is earned and taken on some random nights…".
- `applyCard` trusted the card. It now refuses an Awakened Oath without its keepsake or on a skill without one, a second Oath, the union's skill by card, the vow before it is earned, Passing Bell or Pallbearers after the merge, a seventh slotted skill and unknown ids. Tests: "applyCard refuses illegal cards".
- `computeModifiersInto` allocated (`for…in`, `for…of`, clearing and refilling `flags`), and flag order followed the order gear was picked up. Now indexed loops, flags written in place, fixed order. Test: "computeModifiersInto raises flags in slot order and leaves an unchanged list alone".
- A reroll in endless could hand back the same endless cards. Test: "a reroll in endless avoids the hand it threw away".
- A banish moved the two kept cards to the front of the hand. The new card now takes the banished card's place. Checked in the random-night property test, which also rerolls straight after a banish.
- Short hands: "deals fewer than three only when fewer legal cards exist, and never a duplicate".

**Copy**
- Numbers instead of "half again", "steps" instead of "paces", "the choir repeats" instead of "echoes", "Boosts" instead of "Lifts".
- Last Words and Ossuary Choir now state their base effect (25% more damage; two choristers at half strength) so their later ranks make sense.
- Kickers say what the card needs: "Oath · Vigil Candles rank 6", "Awakened Oath · Vigil Candles rank 6 · needs Tallow", "Vow earned · Takes no skill slot".
- Card bodies all end with a full stop. The gold line keeps its full sentence when every match does the same thing.
- A test pins the pitch's rank and Oath lines for the Arc, Candles and Pallbearers word for word, and another bans the retired words.

**Dev tool**
- `deal-print.ts`: the stand-in picker now takes a keepsake fairly often, and the End line prints keepsake and gear names. `pnpm exec tsx games/graveward/rules/build/deal-print.ts <seed> <levels>`.

**Requests**
- **PM:** the comment on `BuildState.skills` in `rules/types.ts` could say "six slots plus the vow, always last" (or give the vow its own field). The C5 comment still says `endless:<stat>`. Decide whether Tallow should lengthen fresh graves (the Arc has no `ground` trait today) and whether Death Knell spares the Caretaker.
- **rules-core:** count slots with `skillSlotsUsed`, not `build.skills.length`. Call `rerollCards`, `banishCard`, `salvageReliquary` and `applyRite` from `choose`. Call `computeModifiersInto` when the build changes, not per frame. A hand may hold one or two cards in rare builds. After the union the Choir stops repeating the bell (Funeral March is Bone). New numbers in copy: "50% farther/bigger/wider" is × 1.5; the Bell's rank 5 is a 3 m knockback.
- **hud:** draw the vow in its own slot beside the six (`vowSkill`). Use `unionText` for the reliquary's union offer. Lay out hands of one or two cards. Grey out the banish with `canBanish`. A reroll with three or fewer legal cards returns the same hand and still costs a reroll; the button could be disabled when the pool is that small (not exposed yet; ask if wanted).

**Checks**
- `NODE_ENV=development pnpm check` and `pnpm build` pass. Because this branch's `.gitignore` still hides `rules/build/` from Biome and the boundary script, I also ran Biome on that folder with the ignore file off, and main's `check-boundaries.mjs` against this tree; both pass.
- Not run: `pnpm test:e2e` (nothing in this lane is on screen yet).

### 2026-12-14 · Join pass

The build system and the sim now run as one. Details of the sim side are in the rules-core log; this entry lists what changed in this lane's files.

**Copy changed so the card and the sim agree**
- Pallbearer's Tread: "…but nothing can push or pin you." → "…but nothing can push you." (nothing in the night pins the hero).
- Ossuary Choir, first line: "…stand behind you and repeat your Candle skills…" → "…stand behind you. Each repeats your Candle skills a beat later, at half strength." (each chorister repeats).
- Death Knell and Here Lies say that elites and the Bell-Eater take a heavy blow instead.
- Tallow's first line names fresh graves, and Tallow lists the Arc under `also`.
- The union card adds a line when you own the Choir: after the union it no longer repeats the bell.
- The nine chains live in `content/skills.ts` (`CHAINS`, `chainFor`); the rules and the cards read the same table.

**C13**
- `run.ts` calls `rerollCards`, `banishCard`, `canBanish`, `salvageReliquary`, `applyRite`, `vowReady`, `skillSlotsUsed` and `endlessMultiplier`. `canReroll` is on the HUD model so the button can be greyed; a reroll that cannot change the hand spends nothing.
- `computeModifiersInto` is called when the build changes, not per step.

**Tests**
- `rules/promise.test.ts` walks every card in `content/` and measures the sim. A new card without a check there fails the suite, so add the check with the card.

**Still open**
- Unkindness does nothing new without a Named enemy.
- The union and the vow are rare in bot nights (0 and 5 of 40).

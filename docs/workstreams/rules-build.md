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

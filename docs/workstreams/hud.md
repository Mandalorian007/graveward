# hud (wave 1) · Branch: ws/hud

**Owns:**
- `games/graveward/ui/**`
- `games/graveward/scenes/dev/hud.ts`

**Contracts:** you own C11 (`createHud`, `openChoice` in `ui/index.ts`; keep the signatures). You read C5 (`RunHud`, `Card`, `Pending`, `Choice`, `RunResult`), C4 (events for damage numbers, the chain line, level-ups and the elite plate), C7 (`STATE_COLOR`, `UI_GOLD`) and C16 (`content/skills.ts`).

rules-build is adding `content/cards.ts` with `cardText(card, build)` in parallel. Until it lands, build your own small adapter from `SKILLS` inside `ui/` and note the swap as a Request.

**Goal:** the HUD and every choice panel, at the polish of a shipped ARPG, in the pitch's look: health and faith orbs, XP bar, skill slots, dawn clock, kill count, damage numbers, LEVEL UP. A new player must understand a level-up card in one glance: what the card is, what it **leaves**, what it **uses**, and, lit in gold, what it chains with that you already own. Two playtest questions are yours: "Does a level-up ever feel like there was no good card?" and "Do five gear slots feel like choices?"

## Items
1. **HUD** (engine `ui`: `ui.meter({shape:'orb'})`, `ui.slots`, `ui.ring`, `ui.floats`, `ui.anchors`, `ui.layout`; see arpg `hud.ts` and the engine `docs/guide/ui-and-hud.md`):
   - Life orb (blood red) and Guard/faith orb.
   - XP bar (gold) with the level.
   - Dawn clock ("Dawn in 06:30") at the top.
   - Kill count.
   - Six skill slots with rank pips and cooldown rings, each with a small glyph per skill (procedural: CSS/SVG drawn in code, no image files).
   - Four keepsake chips and the five gear slots (compact).
   - The elite or boss name plate with an HP bar.
   - Damage numbers via `ui.floats` (crits bigger, the hero's hurt in a different style).
   - The **first-chain line**: the first time each chain fires, one line names it ("Nailed and broken") near the top, then the HUD stays quiet (pitch rule 4).

   Cache every DOM write. No layout thrash per frame.
2. **Level-up panel** (`openChoice` for `level-up`):
   - Three cards, each showing: kind (new skill / rank N / Oath / keepsake), name, one-line effect, and **Leaves** / **Uses** lines with the state chips (colour + mark).
   - A **gold chain line** when `chainsWith` is non-empty ("Chains with your Coffin Nails").
   - Reroll (count) and Banish (count).
   - Keys 1/2/3, pointer, pad, and touch with 44 px targets.
   - A "LEVEL UP" banner.
3. **The other panels:**
   - Reliquary: two gear items with a slot comparison, salvage (+1 reroll), and the union offer when present.
   - Rite pick at dusk: three rites.
   - Dawn: leave or stay, with the next exit time.
   - End: won or fell, time, level, kills, the final build, the chains you discovered.
   - Pause panel content (resume, settings, give up) and the title menu content. The shell lane owns the scenes; you own the panel DOM. Export `titlePanel(...)`, `pausePanel(...)` and `settingsPanel(...)` builders and note their signatures in your log.
4. **Style:**
   - Dark fantasy: iron, bone and parchment, restrained.
   - Fonts via CSS vars `--gw-font-display` and `--gw-font-body` (shell bundles Cinzel and Alegreya Sans; fall back to serif/sans).
   - State colours only for states; `UI_GOLD` for "yours / matches".
   - Readable at 667×375 (phone landscape) and 1920×1080.
5. **Dev scene** `scenes/dev/hud.ts`: a fake `RunHud` animating, with keys to open each panel with realistic fake data (cards that chain and cards that don't).
6. **Tests:** happy-dom tests for every panel: cards render leaves/uses and the chain line, keyboard picks call `choose` with the right `Choice`, and reroll/banish counts.

## Done when
- `pnpm check` and `pnpm build` pass.
- Screenshots of the HUD and each panel at 1280×720 and 667×375, read cold: could a first-time player pick a card knowing why?

## Log

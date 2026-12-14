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

### Wave 1 (ws/hud)

**What landed** (all under `games/graveward/ui/`, plus `scenes/dev/hud.ts`):
- `hud.ts`: own DOM HUD. Top left: keepsakes (4 chips, rank pips), gear (5 slot chips), rites. Top centre: "Dawn in mm:ss" (then "Past dawn +mm:ss") and the elite/boss plate (name + blood bar with a trail). Top right: slain count, optional 44 px pause button. Bottom: Life orb, Level N + six skill slots (glyph, rank pips, Oath mark, conic cooldown) + gold XP bar, Guard orb. Damage numbers through the engine `floats` (crits in `UI_GOLD`, bigger; at most 14 normal numbers a frame), hurt numbers + edge vignette, one centred line for "New chain / <name>" (first time only), "An elite rises", boss rise/fall, union, vow. Every write is cached (quantized fraction tables, a number-string cache); no per-frame allocation. The HUD dims while a modal panel is open.
- `panels.ts`: level-up (cards say Leaves / Uses with state chips, gold "Chains with your X" line; Reroll R / Banish B with counts, banish mode = B then a number, Esc cancels), reliquary (gear with "Replaces your X" / "Fills your empty slot", union card, Salvage S), rite pick, dawn (Leave L/1, Stay S/2 only when another exit exists), end panel (stats, build, chains found, "Another night" / "Title").
- `menus.ts`: title, pause (give up asks twice), settings (volume, music, sounds, shake, damage numbers, fewer flashes).
- `glyphs.ts`: procedural SVG glyphs for every skill, keepsake, gear slot, rite and the four state marks (the only file that uses `STATE_COLOR`).
- `copy.ts`: card copy adapter (see Requests), `clock()`, names.
- `index.ts`: C11 `createHud` / `openChoice` with unchanged signatures, plus `showPanel` and re-exports.
- Tests (happy-dom, per-file `// @vitest-environment happy-dom`): `copy.test.ts`, `panels.test.ts`, `menus.test.ts`, `hud.test.ts`, `index.test.ts` (real engine `PanelStack`). 35 tests.

**Route:** `/?scene=hud` (dev only, through `main.ts`'s `import.meta.glob`). Keys when no panel is open: 1 level-up (new skills, chain line), 2 level-up (rank / Oath / keepsake), 3 reliquary + union, 4 rite, 5 dawn, 6 won, 7 fell, 8 title, 9 pause, 0 settings, C chain line, E elite plate, K boss, H hurt, N toggle damage numbers. Query: `&panel=<levelup|levelup2|reliquary|rite|dawn|won|fell|title|pause|settings>`, `&t=<seconds>`, `&low=1`, `&chain=1`, `&elite=1`.

**Contracts (exact):**
- C11 unchanged: `createHud(ctx: GwCtx): Hud`, `openChoice(ctx: GwCtx, pending: Pending, choose: (choice: Choice) => void): () => void`. `Hud` gained an optional `configure?(config: UiConfig): void`.
- `configureUi(ctx: object, config: UiConfig): void` (patches). `UiConfig { sound?: (kind: UiSound) => void; onPause?: () => void; damageNumbers?: boolean; reducedFlashes?: boolean; onEnd?: (action: 'again' | 'title') => void; armMs?: number }`, `UiSound = 'hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close'`.
- `resetUiNight(ctx: object): void` (`createHud` calls it).
- `showPanel(ctx: PanelCtx, view: PanelView, opts: { label: string; armMs?: number; sound?: boolean }): () => void` (modal, `chrome: 'none'`, keys forwarded only while it is `stack.top`, taps and keys ignored for `armMs`, default 350; sets `data-gw-modal` on `<html>`).
- `PanelView { readonly element: HTMLElement; key(code: string): boolean; readonly focus: HTMLElement | null }`.
- `titlePanel(o: { onBegin; onSettings; version?: string; best?: { time; level; won } | null; doc? }): PanelView`
- `pausePanel(o: { onResume; onSettings; onGiveUp; hud?: RunHud | null; doc? }): PanelView` (Esc / P resume)
- `settingsPanel(o: { values: SettingsValues; persistent: boolean; onChange(patch: Partial<SettingsValues>); onBack; doc? }): PanelView`, `SettingsValues { master; music; sfx; shake (all 0..1); damageNumbers; reducedFlashes }` (Esc goes back)
- `endPanel(doc: Document, o: { result: RunResult; chainNames?: ReadonlyMap<string, string>; onAgain?; onTitle? }): PanelView` (`openChoice` builds it for `ended` from `UiConfig.onEnd` and the chain names seen this night).

**Verified:** all panels and the HUD at 1280×720 and 667×375 in headless Chromium (WebGPU), read cold. Keyboard picks, banish mode, counts after a same-tick reroll, arm delay, top-of-stack key routing (tests). `pnpm check` and `pnpm build` green.
**Assumed:** gear ids (`long-spade`, `veiled-helm`, `mourning-plate`, `pallbearers-tread`, `bell-ringers-rope`), keepsake and rite names/text, union copy, rank fallback copy ("Hits harder.") where `content/skills.ts` has no rank text; elite name comes from `RunHud.boss` only.

**Proposed decisions:**
- Number keys pick cards everywhere; R / B / S / L are letters for reroll, banish, salvage and leave. Esc never picks.
- Panels ignore input for 350 ms (900 ms on the end panel) so a held key can't choose blind.
- The HUD dims to 28% (10% on short screens) under modal panels.

**Open issues:**
- Hurt numbers and the elite plate are screen-anchored: no hero / elite world position in `RunHud`.
- Pad X / Y for reroll / banish are blocked by `main.ts` while a modal is open; pads still work by focus + A.
- Vite's watcher ignores `**/.claude/**`, so a dev server started inside a worktree serves stale modules after edits; restart it.

**Requests:**
- rules-build: `content/cards.ts cardText` plus gear, keepsake and rite content; then swap `copy.ts` tables for it (one file).
- shell: call `configureUi(ctx, { sound: Sound.ui, onPause, damageNumbers, reducedFlashes, onEnd })`; open title / pause / settings with `showPanel(ctx, titlePanel({...}), { label: 'Title' })`; set `--gw-font-display` / `--gw-font-body` on the root if it bundles fonts.
- PM: `.gitignore`'s `build/` also hides `games/graveward/rules/build/`, which `rules/run.ts` imports, so a clean checkout fails typecheck. Use `/build/` and commit that folder. (I copied it locally, uncommitted.)
- fx: keep the world state marks the same shapes as `glyphs.ts stateMark`.

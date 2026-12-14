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

### 2026-12-14 Review pass

Read every HUD state and panel cold at 1280×720 and 667×375 (headless Chromium, WebGPU), fixed what fell short, and shaped the copy for the rules-build swap.

**Player-facing**
- Level-up card: each state chip that connects to something you own is ringed gold and says which skill is on the other end: "Uses [Pinned] from your Coffin Nails", "Leaves [Candlelight] for your Passing Bell". The gold chain line now carries the real effect ("With your Coffin Nails: The wheel hits the Pinned three times as hard and breaks the pin."). The lede adds "Gold marks what works with your skills." when any card chains. Rank pips sit under the title; the kicker names the school.
- Banish: rank and Oath cards cannot be banished (`canBanish`). In banish mode they dim and read "Cannot be banished"; the Banish button is disabled when nothing on offer can go. The hint says what Reroll and Banish do, and stays visible on short screens while banishing. Counts read "2 left".
- Reliquary: the union card uses the same face as a level-up card (what it replaces, Leaves / Uses, chain line). Lede and button reworded ("Salvage: +1 reroll").
- Rites: one bold rule line, then exactly what changes.
- Pause: lists your build by name and explains the four marks, chains and Guard in one place. Fits 667×375.
- Colour audit: focus and hover rings are bone, not gold. Crit numbers are white and larger, not gold. Reroll / Banish counts are parchment. Life, the hurt vignette and the elite bar moved to an orange-leaning blood red (hue about 5), away from Named. Gold is left for level / XP, owned ranks, the chain line, lit chips, "fills your empty slot" and the chains-found list.
- The centre line ("New chain", "An elite rises") has a soft dark backing so it reads over a bright scene. Panel sheets lost the clipped-shadow halo. Settings checkboxes are drawn to match.

**Bugs fixed (test names)**
- `showPanel` left the HUD dimmed and its key listeners live when the stack was cleared underneath it: "undims the HUD and stops listening when the stack is cleared under it".
- Ctrl/Cmd/Alt + R, B or a digit was taken as a pick and the browser shortcut swallowed: "leaves browser shortcuts alone".
- An Enter or Space held from before a panel armed could click the focused card on release: "swallows an Enter held from before the panel armed".
- The end panel could answer twice on a double tap: "answers the end panel once".
- R and B at zero fell through to the page: "disables reroll and banish at zero".
- The HUD rebuilt the rites row every frame when the model handed over a new array with the same ids: "rewrites the rites only when the ids change, not the array".
- Each damage number allocated an options object: "spawns damage numbers, crits bigger, and names a first chain once" now asserts shared options and that no float uses a state hue or gold.
- Banish gating: "will not banish a rank or an Oath, and says so", "disables Banish when no card on offer can be banished".

**Copy adapter**
- `ui/copy.ts` is a thin adapter. `cardCopy(card, build)` returns exactly `cardText`'s shape (`title, kicker, body, leaves, uses, chainLine`); `unionCopy`, `gearCopy`, `riteCopy` (`name, rule, detail`), `keepsakeText`, `canBanish` pass through. `buildOf(hud)` turns `RunHud` into the `BuildState` that `cardText` reads.
- `ui/copy-stopgap.ts` stands in for the rules-build modules with the same names, signatures and words. Only `copy.ts` imports it.
- **Integration (one edit):** replace the import block at the top of `ui/copy.ts` with the block in its header comment (`content/cards`, `content/gear`, `content/keepsakes`, `content/rites`, `content/skills`, `rules/build`) and delete `copy-stopgap.ts`.

**Judged already good:** HUD layout and hierarchy, the no-write cache, the arm delay, top-of-stack key routing, same-tick reroll counts, the dawn and end panels, the title.

**Not verified:** a real gamepad and a real touch screen (keyboard and pointer paths are tested; pads work by focus + A through the engine stack). Frame cost on an integrated GPU with a live horde (the dev scene has no enemies). The stopgap copy matches `ws/rules-build` as read on this date; it was not merged here.

**Requests**
- rules-build / PM: at integration, make the one-edit swap above. `RunHud` carries no endless ranks and no banished list, so `buildOf` reads both as none; endless card bodies would need them.
- rules-build: gear `requires` / `touches` could light a gold "works with your X" line on reliquary gear the same way; the UI has the hook (`stateLinks`) but gear copy does not expose it yet.
- shell: pad X / Y for reroll / banish are still blocked by `main.ts` while a modal is open.
- PM (repeat): `.gitignore`'s `build/` hides `games/graveward/rules/build/`.

## Wave 2 (2026-12-14)

**What changed for the player**
- Cards print the real copy. `ui/copy.ts` reads `content/cards`, `content/gear`, `content/keepsakes`, `content/rites`, `content/skills` and `rules/build`; `ui/copy-stopgap.ts` is gone. Every card the dealer makes has a face: new skill, rank, Oath, Awakened Oath (with the keepsake it needs), keepsake, keepsake rank, endless rank (no pips), the vow card ("Vow earned · Takes no skill slot", its glyph in the round double frame its slot has), the union offer with its notes, gear and rites.
- A hand of one or two cards is centred, a little wider, and the line above says so ("One card is left to take." / "Two cards are left. Choose one.").
- Reroll is grey when the hand cannot change, and says why on the button: "No other cards to deal" (`RunHud.canReroll`), or "0 left".
- Life is a figure on the orb: "86 of 120", rounded up so it never reads 0 while you stand.
- The vow has a slot of its own: round, double-framed, past a rule to the right of the six, labelled "Vow". Hidden until earned. It never takes one of the six, wherever it sits in `slots`. The pause and end build lists mark it "· vow", a union "· union", and show endless ranks.
- The plate tells an elite from the Bell-Eater by `boss.boss`: a small plate with "Elite" above the name, or a wide heavy-framed one with "Boss", notched at half life where it enrages. After the rage event the kicker reads "Enraged" and the bar pulses.
- Rage is announced once: "The Bell-Eater is enraged / It strikes faster and slams three times".
- Chain moment: the first time a chain fires, "New chain" and its name stand for 4.5 s with the mark of the state it passes through. After that the name shows as a small pill with the state mark for 1.3 s, at most one every 2.5 s, the same chain at most once every 12 s, and never over the big line. Names and states come from `CHAINS`.
- A hurt from a drawn attack is named under its number ("-23 Cleave").
- End screen: "A Grave Knight's cleave killed you. Dawn was 02:49 away.", with one line on how to avoid a drawn attack. Past dawn: "You held on 00:52 past dawn." A win: "The Bell-Eater is dead. You walked out. You stayed 01:23 past dawn." No killer and not won reads "You left the yard / You gave up the night." The sheet is three columns wide, never taller than the screen, and its buttons stay in reach. Chains found carry their state mark.
- The centre line moves down when a plate is up, so the two never overlap (they did at 667×375).

**Exports for the shell** (`games/graveward/ui`)
- Unchanged: `createHud(ctx): Hud`, `openChoice(ctx, pending, choose): () => void`, `showPanel`, `pausePanel`, `titlePanel`, `settingsPanel`, `configureUi`, `resetUiNight`.
- New: `endCopy(result: RunResult, gaveUp?: boolean): { banner; cause; when; tip }`, `chainCopy(chainId: string): { index; name; state } | null`, `EndPanelOptions.gaveUp?: boolean`, `LevelUpOptions.canReroll?: boolean`.

**Dev scene** (`?scene=hud`): keys V vow card, L late hand, O one card, T two cards, U gear only, G gave up, X fell to a touch past dawn, C chain (first, then repeat), S chain storm, E elite, K boss rises, R rage, D boss dies, H / J hurt by touch / cleave, W vow slot. Queries `&panel=`, `&vow=1`, `&chain=1|2`, `&boss=1|2`, `&hurt=<attack>`.

**Requests**
- shell: `scenes/end.ts` writes its own end words ("The dead overran you"). `endCopy(info.result, info.gaveUp)` gives the cause and the dawn line; please use it (or `endPanel`).
- shell: `night.ts` re-opens the choice in the same tick as `run.choose`, before `run.hud()` is read again, so `canReroll` in the HUD model can be one reroll stale. Calling `hud.update(run.hud(), camera)` (or just `run.hud()`) before `openChoice` in `showPending` closes it. Today the worst case is a live Reroll button whose press is refused by the rules; the panel re-opens unchanged.
- rules / PM: `RunHud` still carries no endless ranks, so an endless card always reads "Endless rank 1" in the panel (`buildOf` sets `endless: 0`). A per-slot `endless` on `RunHud.slots` would fix it.
- rules / PM: the vow card is `kind: 'skill'`, so `canBanish` allows banishing it. If that is not meant, it is a rules change; the panel follows `canBanish`.
- fx: the HUD owns chain names now; fx should draw only the arc.

**Not verified**
- The real night with sibling lanes merged (this branch does not typecheck outside `ui/` until they land); only `?scene=hud` was looked at.
- A first chain that arrives while a boss line is up is not named big; it shows small on later fires.
- Gamepad, touch, and frame cost with a live horde, as before.

Screens: `docs/design/screens/local/w2-ui/` (git-ignored), every panel and HUD state at 1280×720 and 667×375.

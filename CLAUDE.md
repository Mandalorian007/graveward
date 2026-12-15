# Graveward

A dark-fantasy, survivors-style action RPG. You get one night in a graveyard. Your skills cast themselves and you only move, and the skills chain into each other on screen. It runs in the browser on WebGPU, built on the ThunderClap engine (`@thunderclap-engine/engine` from npm), and ships on GitHub Pages.

**Read first:** `docs/README.md` (hub), then `docs/design/pitch.md` (canonical), then `docs/architecture.md` (contracts), then `docs/engineering.md`, then your brief in `docs/workstreams/`. Engine notes: `docs/research/engine-cliff-notes.md`.

## Non-negotiables
1. **The four states are the language of the game.** Fresh graves, Pinned, Candlelight and Named each own one colour and one mark (`STATE_COLOR` in `rules/types.ts`). Nothing else in the world or the UI uses those hues. Pale gold (`UI_GOLD`) means "yours / this matches" and appears in the UI only.
2. **Readable without a manual.** A new player must always know what is happening to them, what each thing on screen is, and why something died. Every visual tells the truth about the rules. Look at your work as a first-time player: take screenshots (to `docs/design/screens/local/`, which is git-ignored) and read them cold.
3. **`pnpm check` and `pnpm build` pass** before you report done. No skipped or flaky tests; fix the cause.
4. **All art and audio are procedural** (code). No image, model or audio files. The look reference is the pitch scene, `docs/design/pitch-demo.html`.
5. **Layering:**
   - `games/graveward/rules/` is pure TypeScript: no DOM, GPU or engine imports; it runs in Node; it is deterministic with `rules/rng.ts`.
   - `content/` is data.
   - Scenes, art, fx, UI and audio may import rules and content, never the reverse.
   - The engine is imported only through its public entry points (`pnpm check:boundaries`).
   - Never edit `node_modules` or the engine repo.
6. **Public repo.** No secrets, tokens, personal names, emails or home paths. No runtime network calls (fonts included), except to the Stormwatch hub named in `stormwatch/config.ts` (D-012, D-013, `docs/stormwatch.md`). Storage goes through the engine save store only.
7. **Performance:** 60 fps on an integrated GPU with hundreds of the dead on screen. No per-frame allocations in `update`/`render` hot paths. Crowds draw through `InstanceList`, never one `frame.mesh` per enemy.
8. **Stay in your lane.** Edit only the files your brief owns. If you need a change elsewhere, note it in your workstream log under "Requests" and work around it. Contracts (`rules/types.ts`, `docs/architecture.md`) and `docs/DECISIONS.md` are PM-only: propose changes, do not make them. Worktree agents commit to their own branch and never merge, rebase onto, push or force-push `main`; the PM merges.
9. Dev-only routes (`?scene=`, `?seed=`, `?bot=1`, `window.__gw`) must be inert in production builds (`import.meta.env.DEV`).
10. **This machine exports `NODE_ENV=production`.** Start dev servers and e2e with `NODE_ENV=development`, or `import.meta.env.DEV` is silently false.

## Commands
- `pnpm dev` (Vite)
- `pnpm check` (typecheck + lint + boundaries + public + unit tests)
- `pnpm build`
- `pnpm test:e2e` (Playwright, headless WebGPU)
- `pnpm fix` (Biome autofix)

Use pnpm only, with Node ≥ 22. Start your own dev server on a non-default port (`NODE_ENV=development pnpm exec vite --port <5400-5999> --strictPort`), and stop it by its PID when you are done.

## Conventions
- TypeScript strict. Biome: 2-space indent, single quotes, line width 100.
- Tests are colocated `*.test.ts` files (Vitest).
- `@game/*` maps to `games/graveward/*`.
- Player-facing copy is plain words, sentence case and short.
- Decisions that change the design or a contract go in `docs/DECISIONS.md` (the PM writes them).

## Engine
The engine's docs ship in the package (`node_modules/@thunderclap-engine/engine/README.md`). The local clone at `~/repos/thunderclap-engine` has `docs/guide/*.md` and `src/*/README.md`. **`demos/arpg/` is the closest reference**: isometric 3D, instanced enemies, orbs, damage numbers, particles, bloom and touch. `~/repos/hearth-wild` and `~/repos/last-rune` are finished games on the same engine, useful for structure, flow, save, panels and e2e. All three are read-only. Engine bugs go back upstream as an "upstream ask" in your log, with a workaround that uses only the public API.

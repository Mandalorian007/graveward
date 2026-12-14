# Testing

| Layer | Where | Proves | Who runs it |
|---|---|---|---|
| Rules unit | `games/graveward/rules/**/*.test.ts` | each skill, state, chain, card rule, modifier; determinism per seed | every lane (`pnpm check`) |
| Sim | `rules/sim.test.ts` (rules-core) | the bot plays whole seeded nights: no NaN, no stuck pending, pacing (≈24 levels by 10:00), elites on schedule, the Bell-Eater rises, rules step cost | every lane (`pnpm check`) |
| Content | `content/*.test.ts` (rules-build) | ids unique and referenced, every card has copy, leaves/uses match the pitch table | every lane |
| Render (fake GPU) | `art/**/*.test.ts`, `fx/**/*.test.ts` | builds without validation errors on `@engine/testing`'s fake device; draw-call budgets | every lane |
| UI (happy-dom) | `ui/**/*.test.ts` | panels render cards with leaves/uses and the gold chain line; keyboard picks | every lane |
| e2e | `tests/e2e/*.spec.ts` (shell, later tester) | boot with no console errors; each dev scene opens; a seeded bot night reaches dawn; choices by keyboard and pointer; no layout overflow | lane: own specs only; full suite: PM/tester on `main` |

## e2e rules (from Hearthwild's lessons)
- Headless Chromium with `--enable-unsafe-webgpu` (and `--use-angle=metal` on macOS).
- Ports are hashed per worktree (`tests/e2e/ports.ts`, 5300–5399) with `--strictPort`. Never reuse another worktree's server.
- Start servers with `NODE_ENV=development` for dev-route specs.
- Wait on state (`expect.poll` on `window.__gw` or `data-*` attributes), never on sleeps or frame counts. Hold keys across two frames.
- A fixture fails any test on a console error or a layout overflow.
- **One browser run at a time on this machine:** specs take the e2e lock (shell lane builds it). If the lock is held, wait; never kill another lane's browser.
- Browser e2e is local-only. CI runs `check` and `build` (software WebGPU on CI runners timed out for both sibling games).

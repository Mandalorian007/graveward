# Engineering

## Tooling
- pnpm 10 (`packageManager` pinned), Node ≥ 22, TypeScript 7 strict.
- Vite 8 (`base: './'`).
- Vitest 5: colocated `*.test.ts`, Node environment by default. Put `// @vitest-environment happy-dom` at the top of a test that needs the DOM.
- Playwright: e2e on headless WebGPU.
- Biome for lint and format. A `.claude/settings.json` hook formats each file as agents edit it.

`pnpm check` = typecheck + lint + boundary check + public-hygiene check + unit tests. `pnpm build` = typecheck + production build to `dist/` (the shell lane adds `check:dist`).

## Branches and worktrees
- `main` is always green and always deployable. Only the PM merges to it (D-003).
- Each workstream agent works in its own git worktree on its own branch (`ws/<lane>`, or `ws/<lane>-rN` in a round), commits there in small descriptive commits, and reports. It never merges, rebases onto or pushes `main`, never force-pushes, and never touches another worktree.
- Run `pnpm install` first in a fresh worktree.
- Kill only the processes you started, by PID. Dev servers use a port of your own (`--port <5400-5999> --strictPort`) so parallel agents never collide. The e2e servers use the per-worktree hashed ports (5300–5399).
- **Machine contention:** a lane runs `pnpm check`, one `pnpm build`, and only its own e2e specs. Never the full e2e suite: the PM or the tester lane runs that on merged `main`.
- **Commit early and often.** If you run out of budget mid-task, committed work survives and uncommitted work is lost.

## Definition of done (every workstream)
1. The brief's deliverables exist and work in the running game, not just in tests.
2. `pnpm check` and `pnpm build` pass in your worktree. New logic has unit tests; rules have thorough tests.
3. No per-frame allocations in hot paths, and no console errors or warnings in a run.
4. You looked at it: screenshots of your work, read cold as a first-time player (`docs/design/screens/local/<lane>/`), with the problems you saw fixed.
5. Your workstream file has a **Log** entry covering:
   - what landed (files);
   - how to see it (dev route);
   - the contracts you expose;
   - what is verified and what is assumed;
   - decisions you propose;
   - open issues and requests.
6. Everything is committed on your branch.

## Performance budget
- 60 fps on an integrated GPU at 1080p with 300+ of the dead alive.
- Crowds: one `InstanceList` per enemy mesh (LOD optional). Never one `frame.mesh` per enemy.
- At most ~40 draw calls a frame. At most 16 point and 8 spot lights (an engine limit). One shadowed sun (the moon).
- Particles: one or two systems, capacity ≤ 8192.
- The rules step must cost ≤ 2 ms at 400 enemies: use a spatial hash, not O(n²) checks.

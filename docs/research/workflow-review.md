# How Hearthwild organized its multi-agent work (research, 2026-12-14)

_A read-only review of ~/repos/hearth-wild, written to shape Graveward's working structure._


I only read files and ran read-only git commands. Nothing was modified.

### 1. Working structure
- **Roles** (`docs/README.md`): "the **user** sets direction and playtests. The **PM** (the coordinating Claude session) owns the plan, contracts, briefs, merges to `main`, and the quality bar. **Workstream agents** build one brief each on their own branch."
- **Worktrees and branches.** Agents run in Claude-managed worktrees under `.claude/worktrees/agent-<id>/`. Each works on its own `ws/<lane>` branch. Feedback rounds add a suffix: `ws/road-r6`, `ws/craft-r7`. A rerun of a lane gets a letter: `ws/hearth-r5b`, `ws/road-r8a/b/c`. Twenty-one worktrees are still live, and two are locked.
- **Where merges happen.** The PM merges with `--no-ff` commits titled `Merge ws/<lane>: <what changed in player terms>`, all authored by the owner's handle. That is 56 merges out of 199 commits on `main`. From round 6 on, the PM stopped merging straight into main. It used an integration branch, `pm/merge-hearth`, in its own worktree `.claude/worktrees/pm-merge`. That branch is 183 commits (51 merges) ahead of local `main`. Lanes merge `pm/merge-hearth` into their own branch to pick up the latest work, for example "Merge pm/merge-hearth into ws/craft-r7".
- **Briefs** live in `docs/workstreams/`:
  - `_common.md` is the standing brief for every lane.
  - `_wave2.md`, `_round5.md` … `_round8.md` each hold one round. Every round brief opens with the player's feedback quoted verbatim, then "What the PM takes from it", then the lanes.
  - Each lane has its own `<lane>.md`. For waves this file holds the brief and the lane appends a `## Log`. For rounds the brief sits inside the `_roundN.md` file and the lane writes its log at `<lane>.md`.
- **Who maintains the docs:**
  - `PLAN.md` (milestones M0–M5, a waves table, a rounds table and a verbatim feedback backlog with owner and state) is kept by the PM.
  - `STATUS.md` ("_Updated by the PM_") is a live board. It has "Now", "What is checked, and how" (each claim with its evidence), "What nobody has tried", and a workstream table.
  - Docs-only lanes (`docs-sync`, `docs-r6`, `join-r7`) were sometimes sent to bring STATUS and the other docs back in line with the code.
  - `DECISIONS.md` is written by the PM only (D-001 to D-067). Each entry has Date, Status, Decision, Why and Source, and entries are never edited afterwards; a later entry supersedes an earlier one. Lanes put "Proposed decisions" in their logs.

### 2. CLAUDE.md rules that matter (`CLAUDE.md`)
- "**Read first:** `docs/README.md` (hub) → `docs/design/pitch.md` (canonical) → `docs/design/game-design.md` → `docs/architecture.md` → your brief in `docs/workstreams/`."
- "`pnpm check` and `pnpm build` pass before you report done. No skipped or flaky tests; fix the cause."
- "**Layering:** `rules/` is pure TypeScript (no DOM, GPU, engine…; deterministic with a seeded RNG)… The engine is imported only through its public entry points (`pnpm check:boundaries`). Do not edit `node_modules` or the engine repo."
- "**Stay in your lane.** Edit only the files your brief owns. Need a change elsewhere? Note it in your workstream log under 'Requests' and work around it. Worktree agents commit to their own branch and never merge, rebase onto, or push `main`; the PM merges."
- "Look at your work as a first-time player: take screenshots (to `docs/design/screens/local/`, git-ignored) and read them cold."
- Other rules cover public-repo hygiene, procedural assets only, no per-frame allocations, and dev routes kept out of production builds.
- `~/repos/last-rune` and the engine clone are named as read-only references.
- `last-rune/CLAUDE.md` is almost the same and adds one useful line: "propose cross-cutting decisions to the PM rather than editing `docs/DECISIONS.md` or … `rules/types.ts` yourself."

### 3. Verification loop
- **Formatting on edit.** `.claude/settings.json` has a PostToolUse hook that runs `pnpm exec biome check --write` on every file an agent edits or writes.
- **`pnpm check`** runs typecheck (`tsc --noEmit` on both tsconfigs), `biome check .`, `check:boundaries`, `check:public` and `vitest run`. The two check scripts are:
  - `scripts/check-boundaries.mjs`: import layering, no `Math.random` or clock in `rules/`, no direct `localStorage`.
  - `scripts/check-public.mjs`: no emails, `/Users/<name>` paths or tokens.
- **`pnpm build`** runs typecheck, `vite build`, then `scripts/check-dist.mjs` (no dev handles or routes in `dist/`, version stamp present).
- **Playwright** (`playwright.config.ts`): headless Chromium with `--enable-unsafe-webgpu --use-angle=metal`. It has two projects, `chromium-webgpu` (the quick suite) and `full-run` (a whole-story bot run of 12–30 minutes). Lane command: `E2E_SKIP_BUILD=1 pnpm exec playwright test <spec> --repeat-each=2`.
- **Ports.** `tests/e2e/ports.ts` hashes the worktree path to a port pair in 5300–5399, so parallel worktrees never test each other's server.
- **Later additions on `pm/merge-hearth`:**
  - `pnpm gate` (`scripts/gate.ts`) runs build, check, the suite and the walker. It refuses to start when the machine is busy and re-checks failed tests alone.
  - A machine-wide lock queues browser runs.
- **Tests that check the visible game:** tests wait on `data-*` attributes the scenes publish, never on sleeps. A `window.__hw` dev hook drives the game. The "cold review" lanes (`cold-keys*.md`, `cold-touch*.md`) are agents playing headless as first-time players and writing findings only.
- **Machine gotcha:** `NODE_ENV=production` is exported on this machine, so dev servers must be started with `NODE_ENV=development`.

### 4. Pitch and the design flow
- The user's concept artifact is stored verbatim as `docs/design/pitch-demo.html`, 688 lines of HTML with Canvas2D painters. It doubles as the art reference: "Port the pitch artifact's drawing code faithfully."
- It is transcribed chapter by chapter into `docs/design/pitch.md`, which says: "Any deviation needs an entry in DECISIONS.md". D-001 makes the pitch canonical.
- Both arrived in the first commit, `db3d42a` "M0: scaffold, pitch record, design, architecture, contracts and wave-1 briefs". That one commit also had `game-design.md`, `art-direction.md`, `architecture.md` with contracts C1–C9, `rules/types.ts` and five wave-1 briefs.
- **How design turns into work:**
  - `game-design.md` derives the actual game from the pitch and ends with "§10 Mismatches for the PM", a numbered list of places where doc and code disagree.
  - Later playtest feedback goes into `PLAN.md`'s backlog verbatim and then into a `_roundN.md`.
  - For big changes, docs-only design lanes (`design-r7`, `design-r8a/b/c`) write `docs/design/*.md` first: `wardens.md`, `gear-and-craft.md`, `hearth-space.md`, `no-carry.md`, `traversal.md`, `menus.md`. Build lanes start only after those are written.
- `docs/research/` exists but is empty. last-rune has its own `docs/research/`.

### 5. What gave leverage, and what caused friction
**Leverage:**
- **Lanes that own disjoint files.** Every brief starts with "Owns `scenes/expedition/**`, `rules/combat/**`…". When two lanes need the same files they are ordered ("These lanes start once `ws/hearth-r6` and `ws/road-r6` are merged").
- **Numbered contracts** C1–C9 in `architecture.md`, with a shared types file written at M0.
- **The layering check as a script**, so a wrong import fails the build instead of relying on review.
- **Requests sections in lane logs** instead of edits across lanes.
- **A fixed hand-back format:** branch, hash, test counts, "verified versus assumed", proposed decisions, requests.
- **Per-worktree e2e ports.**
- **Verbatim user quotes** in PLAN and the round briefs.
- **An honest STATUS** with a "What nobody has tried" section.

**Friction (visible in history):**
- **Usage-limit casualties.** Commits `808cda4`, `0011280`, `cace3d9` and `f2e5972` are "WIP ws/*-r5: partial work saved when the agent hit a usage limit (unchecked)". The whole round was rerun as `-r5b`.
- **Machine contention.** Ten lanes each ran the full suite and the 30-minute walker on one machine (load average 13). Tests failed from the load itself, and the owner wrote: "The testing has been consistently failing and not clean" and "I see so many things waiting on shells". The fix was the round-8 "Operating rules" in `_round8.md`: lanes run `pnpm check` plus one spec; a dedicated tester lane (`ws/tests-r8`) batches the whole suite on the merged branch and fixes small failures itself.
- **Shipping held too long.** The owner had to ask for combat at the hearth four times ("this is my 4th ask"). The PM admits it was built in round 6 but never shipped while the PM waited for a clean suite: "versions ship as soon as they are better than what is live."
- **Seams between lanes.** Four failures on the merged base needed a dedicated `join-r7` lane, and the history also shows fix lanes `kit-fix-r7` and `strike-fix-r8`.
- **Drift.** The integration branch drifted from `main`: local `main` is 183 commits behind `pm/merge-hearth`.
- **Repeated rounds on the same areas.** Hearth and road each had r5, r6 and r8 rounds, and the cold reviews kept finding truth and clarity bugs.
- **Docs falling behind the code** needed separate docs lanes.

### 6. Recommended skeleton for Graveward
- `CLAUDE.md`: pitch line, read-first order, non-negotiables (gate, layering, stay in your lane, no merging main, screenshots, public hygiene, perf), commands, engine references.
- `docs/README.md`: doc hub table, the roles, and the state in one line.
- `docs/design/pitch.html`: the user's concept artifact, verbatim.
- `docs/design/pitch.md`: chapter-by-chapter transcription, declared canonical.
- `docs/design/game-design.md`: the game derived from the pitch, ending with "Mismatches for the PM".
- `docs/design/art-direction.md`: palette, light and colour meaning, UI style.
- `docs/PLAN.md`: goal, mode, milestones, the waves and rounds table, verbatim feedback backlog.
- `docs/STATUS.md`: Now / Checked-and-evidence / Nobody-has-tried / workstream table.
- `docs/DECISIONS.md`: D-NNN entries (Date, Status, Decision, Why, Source), PM-only, append-only.
- `docs/architecture.md`: folders, layering rules, numbered contracts, input, dev routes.
- `docs/engineering.md`: tooling, worktree and branch rules, definition of done.
- `docs/testing.md`: the gates, what each spec covers, timing traps, the one-browser-run-at-a-time rule.
- `docs/workstreams/_common.md` and `_roundN.md`, plus one `<lane>.md` each holding brief and log.
- `.claude/settings.json`: the Biome format-on-edit hook.
- `scripts/check-boundaries.mjs`, `check-public.mjs` and `check-dist.mjs`, with tests; `scripts/gate.ts` and the e2e lock from day one.
- `tests/e2e/ports.ts`, `helpers.ts` (`tap` held across frames), and a `window.__gw` dev hook guarded by `import.meta.env.DEV`.
- `.github/workflows/ci.yml` and `pages.yml`. Keep browser e2e local, because software WebGPU on CI timed out.
- `games/graveward/rules/types.ts` and `rng.ts`: the shared vocabulary, written at M0.

**Worker brief template:**
```
# <lane> (round N)  ·  Branch: ws/<lane>-rN  ·  Base: pm/merge (confirm `git log -1`)
Owns: <globs>. Everything else: Requests in your log.
Contract(s): C#. Decisions: D-###. Starts after: <lanes>.
Why: <player quote verbatim>
Goal: <one paragraph, player-facing outcome>
Items: 1..n (each testable; "measure before changing numbers; never lower a test floor")
Done when: pnpm check; pnpm build once; ONLY <spec files> once (no full suite, no walker);
  screenshots read cold at 1280x720 + 667x375 in docs/design/screens/local/<lane>/;
  servers stopped by pid; small commits, nothing uncommitted.
Hand back (docs/workstreams/<lane>.md ## Log + reply): branch, hash, per-item result,
  exact counts, verified vs assumed, not done and why, proposed decisions, requests.
```

The most portable lessons for Graveward: build the tester lane, the e2e lock, `pnpm gate` and the integration branch at M0 rather than after round 7, and ship to live whenever the build is better than what is already there.
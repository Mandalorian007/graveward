# Common brief (every workstream)

You are one engineer on *Graveward*. The PM coordinates; you own one workstream.

1. **Read, in order:**
   1. `CLAUDE.md`
   2. `docs/design/pitch.md` (canonical; open `docs/design/pitch-demo.html` in a browser for the look)
   3. `docs/architecture.md` (the contracts you build to)
   4. `docs/engineering.md`
   5. `docs/research/engine-cliff-notes.md` (how to use the engine)
   6. `docs/DECISIONS.md`
   7. your brief

2. **Setup:** you are in your own git worktree. If you are not already on a branch of your own, run `git checkout -b ws/<lane>`. Then run `pnpm install`.

3. **Own only your files** (listed in your brief). For anything else, write a Request in your log and work around it.
   - The contract stubs in your files have their final signatures: replace the bodies, keep the signatures.
   - If a signature truly must change, propose the exact diff under Requests. Meanwhile, add new optional things beside it rather than changing it.

4. **See your work in the real game.** `NODE_ENV=development pnpm exec vite --port <your port 5400-5999> --strictPort`, then:
   - `/?seed=1` is the night;
   - `/?scene=<name>` opens your own gallery at `games/graveward/scenes/dev/<name>.ts` (C15).

   Take screenshots with Playwright (headless Chromium with `--enable-unsafe-webgpu --use-angle=metal`) into `docs/design/screens/local/<lane>/`, and read them cold. Stop your server by its PID.

5. **Engine:** `@thunderclap-engine/engine` (npm 2.2.1). Learn it from the local clone, which is read-only:
   - `~/repos/thunderclap-engine/docs/guide/*.md` and `src/<module>/README.md`;
   - **`demos/arpg/`**, the closest thing to this game.

   `~/repos/hearth-wild` and `~/repos/last-rune` are finished games on the same engine. Never edit any of them. If you hit an engine bug, write it up as an "upstream ask" in your log and work around it with the public API.

6. **Gate:** `pnpm check` and `pnpm build` must pass. Run only your own e2e specs, if you have any, never the full suite.

7. **Commit early and often** (small commits on your branch). Uncommitted work is lost if you run out of budget.

8. **Finish:** append a `## Log` entry to your brief file:
   - what landed (files);
   - how to see it (route);
   - the contracts you expose, with exact signatures;
   - verified vs assumed;
   - proposed decisions;
   - open issues;
   - requests.

   Commit everything on your branch. Then reply with a short report: branch, commit hash, gate results (test counts), what to look at, and known gaps. Report honestly: a gap named is better than a gap hidden.

**Quality bar:** the user expects a game that feels nearly finished and polished. Build the real thing, not a sketch. Fewer things done properly beat many half-done.

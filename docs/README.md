# Graveward docs hub

**Roles:**
- The **user** sets direction and playtests.
- The **PM** (the coordinating Claude session) owns the plan, contracts, briefs, merges to `main`, and the quality bar.
- **Workstream agents** each build one brief on their own branch in their own worktree.

| Doc | What it is | Who writes it |
|---|---|---|
| `design/pitch.md` | The concept, transcribed from the user's artifact. **Canonical** (D-001). | PM, append-only |
| `design/pitch-demo.html` | The artifact, verbatim. Open it to see the look reference. | nobody |
| `design/game-design.md` | The combat sim's numbers: clock, director, enemies, skills, states, chains. Ends with "Mismatches for the PM". | rules-core lane |
| `design/build-design.md` | Cards, ranks, oaths, keepsakes, gear, rites, union, vow, with numbers. | rules-build lane |
| `design/art-direction.md` | Palette, light, the state colours in the world, silhouettes, camera. | art lane |
| `architecture.md` | Folders, layering, the numbered contracts C1–C14, the scene flow. | PM |
| `engineering.md` | Tooling, branches and worktrees, the definition of done, the gate. | PM |
| `testing.md` | What each test layer proves, the e2e rules, the lock. | PM (shell lane adds detail) |
| `PLAN.md` | Goal, milestones, waves, the feedback backlog (verbatim). | PM |
| `STATUS.md` | Now, what is checked and how, what nobody has tried, the lanes. | PM |
| `DECISIONS.md` | D-NNN entries. Append-only; a later entry supersedes an earlier one. | PM |
| `workstreams/` | `_common.md` (the standing brief), `_waveN.md`, one `<lane>.md` per lane (brief + Log). | PM writes briefs, lanes write logs |
| `research/` | Engine cliff notes and the review of how Hearthwild's team worked. | — |

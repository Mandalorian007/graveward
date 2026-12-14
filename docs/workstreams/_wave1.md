# Wave 1

Every lane runs in parallel. The contracts already exist as stubs (D-006), and `scenes/night.ts` already wires them. As each lane merges, its part of the night lights up.

| Lane | Branch | Owns | Delivers |
|---|---|---|---|
| shell | ws/shell | `index.html`, `main.ts`, `game/**`, `scenes/*.ts` (not `scenes/dev/` files others add), `tests/e2e/**`, `playwright.config.ts`, `scripts/check-dist.mjs`, `scripts/gate*`, `scripts/e2e-lock*`, `.github/**`, `package.json` scripts | boot, flow, title/pause/end, camera, input, touch, save, dev hook, e2e + gate + lock, CI + Pages workflow |
| rules-core | ws/rules-core | `rules/**` except `rules/build/**`, `types.ts`, `rng.ts`; `docs/design/game-design.md` | the night sim: dead, director, elites, boss, hero, Guard, nine skills + oaths, states, chains, shards/levels, shrines, union and vow behaviour, the bot, sim tests |
| rules-build | ws/rules-build | `rules/build/**`, `content/**`; `docs/design/build-design.md` | cards, ranks, oaths, keepsakes, gear (10), rites (3), union, vow unlock, modifiers, all card copy |
| art | ws/art | `art/**`, `scenes/dev/art.ts`; `docs/design/art-direction.md` | the yard, the hero, the dead (instanced), the Grave Knight, the Bell-Eater, light, fog, post look |
| fx | ws/fx | `fx/**`, `scenes/dev/fx.ts` | every skill's visuals, ground effects, the four state marks, shards, hits, deaths, chain flashes |
| hud | ws/hud | `ui/**`, `scenes/dev/hud.ts` | HUD (orbs, XP, clock, kills, slots, keepsakes, boss plate, damage numbers, chain line), all choice panels, title, pause and end panels |
| audio | ws/audio | `audio/**`, `scenes/dev/audio.ts` | procedural sound for every event, UI sounds, night music with tension |

**Merge order:** the PM merges as lanes finish, each after a green gate on the merged result.

**Shared files:**
- `package.json` dependencies: only shell edits them. Other lanes request a dependency, and none should be needed.
- `rules/types.ts`: PM only.

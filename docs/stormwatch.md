# Stormwatch

Stormwatch is the makers' Discord hub: it takes game events and turns them into titles, XP and
cosmetics in Discord. Graveward has the client for it, and it is **switched on**: production
builds report nights to `https://opulent-cat-636.convex.site` (the hub's Convex `.site` host,
game id `graveward`). This page says what the client does, what a hub operator must do, how it was
switched on, how to check it as a player, and how to switch it off again.

> **A hub deploy touches live data.** Everything under "What the hub needs" is work in the
> Stormwatch repo and a deploy to its live deployment. That is the user's to do or to approve,
> never an agent's on its own. Nothing in this repo talks to a real hub, in any test.

The one hub address in this repo is the switch below. Elsewhere this page says `<hub url>`.

## The switch

`games/graveward/stormwatch/config.ts`:

```ts
export const STORMWATCH_HUB_URL: string | null = 'https://opulent-cat-636.convex.site';
export const STORMWATCH_GAME_ID = 'graveward';
```

As committed it is on. In a production build each real night is told to that hub (below); the
practice yard is not. A dev server (`pnpm dev`, the e2e dev server) never reports to it: only to a
fake hub on this machine when given `?sw_hub=` (below).

Proved by `games/graveward/stormwatch/stormwatch.test.ts` (unit, including a tripwire that pins
the committed value to exactly that URL, so any change to it fails a test),
`tests/e2e/stormwatch.spec.ts` (a whole night on the production build sends exactly one
`night_begun` and one `night_ended` with the contract's fields to that origin and nothing else
leaves the game's origin; the practice yard sends nothing), and `pnpm build`'s `check-dist`, which
prints `Stormwatch is ON: the build reports to https://opulent-cat-636.convex.site` and fails on
any other absolute address in the bundle.

**No e2e test speaks to the live hub.** `tests/e2e/fixtures.ts` routes every request to the
committed hub's origin, from every page of every spec, to a stand-in that answers as the hub does
and records what it got (the `liveHub` fixture). Nothing reaches the network.

While the constant is `null` (the kill switch):

- `installStormwatch` returns `null` without reading the host, so no night is reported and the
  hooks in the shell are skipped (`report?.…`);
- the engine's Stormwatch client and outbox are never created, so no request is made;
- nothing is stored beyond the game's own save and settings (no player id, no outbox);
- there is no Stormwatch word or control anywhere in the game;
- the dev override below does nothing in a production build.

Proved by the unit tests (`installStormwatch(host, null)` reads nothing and builds nothing) and,
once the URL is null, by `tests/e2e/stormwatch.spec.ts`, which then runs its switched-off night
instead (zero requests off the game's origin, no Stormwatch text, no keys); `check-dist` then
prints `Stormwatch is off` and allows no address off the origin at all.

The engine's Stormwatch code is still in the bundle while off (it is imported, not run). That is
expected: code shipped, never called.

Guards: `pnpm check:boundaries` allows the engine's network entries (`/stormwatch`, `/events`,
`/net`, `/analytics`) only inside `games/graveward/stormwatch/`, and forbids `fetch`,
`XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon` and `RTCPeerConnection` in every game
file. `rules/` may not import `stormwatch/`.

## What is sent when it is on

Every player gets a random player id and a secret key, made by the engine on first run and kept in
`localStorage` (`thunderclap:player`). Events go to `<hub url>/v1/events` under that id. No name, no
email, nothing the player typed, no device details. Practice-yard nights send nothing.

| Event type | When | Payload |
| --- | --- | --- |
| `graveward.night_begun` | a real night's first step, after the Rite is sworn | `class` (`warden`, `lamplighter`), `rite` (`salt`, `open-gate`, `mourning`; left out if none), `daily` (`true` on the daily night only; left out otherwise) |
| `graveward.night_ended` | the night ends: by death, by leaving at dawn or an exit, past the last exit, or given up | see below |

`night_ended`, every field built by `nightEndedPayload` in `stormwatch/payload.ts` (pure, unit
tested) from the night's `RunResult`:

| Field | Meaning | From |
| --- | --- | --- |
| `won` | the night was survived | `result.won` |
| `duration_ms` | the larger of wall clock and play time, at most 7 days | the scene's wall clock from the first step; `result.time` × 1000 |
| `play_seconds` | night-clock seconds played, at most `duration_ms / 1000` | `result.time` |
| `class`, `rite` | who walked, which Rite (left out if none) | the run options; `result.build.rites[0]` |
| `daily` | `true` on the daily night only | the night's mode |
| `level` | the hero's level at the end, at most 999 | `result.level` |
| `slain` | the dead killed ("risen slain"), at most 1,000,000 | `result.kills` |
| `elites` | elites killed, the Bell-Eater counted | `result.elitesSlain` + 1 if `bossSlain` |
| `boss_felled` | the Bell-Eater died this night | `result.bossSlain` |
| `tier` | times the player chose to stay after dawn | the `stay` marks in `result.stats.marks` |
| `death_by` | the plain cause, at most 64 characters, only when lost to a killer | `result.death.text` |

Every number is whole and non-negative. Optional keys are left out, never sent as `undefined`: the
hub rejects any undeclared key. A night given up is sent as `won: false` with no `death_by`. A
night given up before its first step (still at the Rite choice) is not sent at all.

How they are raised: the shell asks `stormwatch.night({ classId, mode })` for a report when it
opens a night (`null` while off, and for the practice yard). The night scene calls `onBegun` once,
on its first step after the dusk choices; the shell calls `report.ended(result)` on the night's end
and on give-up. `stormwatch/night.ts` tells each night at most once each way, under a night id made
when it begins. Events wait in the engine's outbox (`thunderclap:events:*`), which survives reloads
and retries with backoff when the hub is down or busy; the engine gives each event its own id once,
and keeps it through retries, so the hub dedupes a resend. No scene and no rule knows the hub exists.

## Link Discord

Built to match The Last Rune (`games/graveward/stormwatch/ui.ts`, through the engine client's
sign-in, `me()` and `unlink()`). Optional, never automatic, never a gate:

- **Title menu**, last entry. Signed out: "Link Discord", with one line on what it gives. Linked:
  "Linked as <name>", which opens Settings.
- **Settings**, a Discord heading and one row under Sound (so the panel is no taller, even on a
  phone held sideways). Signed out: what it gives, and "Link Discord". Linked: "Linked as
  <name>" and "Unlink" (whose tooltip says what you have stays).
- "Link Discord" always asks first (a short panel: you sign in with Discord and come straight
  back; your save stays here), then keeps the save and leaves for the hub's Discord sign-in
  (`POST <hub url>/v1/link/discord/start`). The hub sends the player back with `#sw_session`,
  which the client takes out of the address bar at boot, refusing one made for another device.
  The name comes from `GET /v1/me` and is kept as `thunderclap:graveward:sw-name`.
- The name is pale gold (it is yours); nothing uses a state colour. The buttons are ordinary menu
  buttons, so keys, a pad and touch reach them like the rest.
- Switched off (`STORMWATCH_HUB_URL` null): `createDiscordUi` returns null, and neither the title
  nor Settings has the entry. Proved by `stormwatch/ui.test.ts` and, with the URL null, the
  switched-off e2e.

Events are counted for the device's player id whether or not it is linked; linking ties that id
to the Discord account on the hub.

## What the hub needs (operator checklist)

All of this is in the Stormwatch repo; follow that repo's own onboarding guide where it differs,
it is the authority. Do not run or deploy any of it without the user's say-so.

1. **Game manifest** (`graveward`):
   - `game_id: 'graveward'` (must equal `STORMWATCH_GAME_ID`), a display name, `visibility`,
     `stage: 'staging'` to begin with, `trust: 'client'`, `platforms` with the web;
   - `url`: the Pages address, `https://mandalorian007.github.io/graveward/`;
   - `origins`: `['https://mandalorian007.github.io']` (scheme and host only, no path). Add a
     loopback origin only if you play-test a local build against staging;
   - `events`: a schema for each of the two types above, with exactly those payload fields.
     Suggested kinds: `night_begun` → `run_start`; `night_ended` → `run_end`;
   - `limits` and `plausible` bounds a real night fits: a night runs ten minutes to dawn, then
     more with each stay. Flags worth raising: a won night under 9 minutes of play;
     `boss_felled` without `won`; `elites` under 1 with `boss_felled`.
2. **Rules: what each event grants** (Stormwatch decides; the payload is enough for these):
   - first dawn: the Gravewarden's Shroud, for a won night with `boss_felled` and
     `play_seconds` ≥ 540;
   - night XP: 10 XP per night of 60 s or more of play, at most 20 a day;
   - achievements: dawn as each class; "Last Bell" (`tier` ≥ 3); 10,000 slain in one night.
   Every grant should be once-only per player and key, so a replayed event grants nothing twice.
3. **Registry, look, tests and checks** in the hub repo, as its onboarding guide says.
4. **Deploy to staging** (needs the user's OK, touches live data), then the hub's smoke test
   against `--game graveward`.

## Turning it on, in order

Steps 2 and 3 are done on this branch (`STORMWATCH_HUB_URL` is
`https://opulent-cat-636.convex.site`); the `CLAUDE.md` and `docs/DECISIONS.md` parts of step 2
are the PM's.

1. Hub side first: the checklist above, with the game at `stage: 'staging'`.
2. In this repo, on a branch: set `STORMWATCH_HUB_URL = '<hub url>'` (one `https` string literal;
   `check-dist` refuses anything else). Update the tripwire in `stormwatch.test.ts` ("is committed
   switched off") and the "switched off" e2e, which both exist to make this step deliberate.
   Amend non-negotiable 6 in `CLAUDE.md` and add a decision to `docs/DECISIONS.md`. Decide whether
   Link Discord comes first (above; it is now built).
3. `pnpm check`, `pnpm build`. `check-dist` must say `Stormwatch is ON: the build reports to
   <origin>` and name the right origin.
4. Play-test that build against the hub (below). Only then set the manifest to `stage: 'live'`,
   deploy the hub again, and merge and publish the game.

## Checking it as a player

1. Open the game and begin a night as the Warden. Swear a Rite. On the hub, a
   `graveward.night_begun` arrives for a new player id, with `class` and `rite`.
2. Die. A `graveward.night_ended` arrives with `won: false` and the cause as the end screen words
   it.
3. Play the daily night: both events carry `daily: true`.
4. Play the practice yard to its end: nothing arrives.
5. Survive to dawn and stay twice, then leave: `tier: 2`, `boss_felled` as it happened.
6. With the network off, end a night, then turn it back on and reload: the event arrives late, once.

## The kill switch

Set `STORMWATCH_HUB_URL` back to `null`, update the tripwire in `stormwatch.test.ts` (the only
test that fails), run `pnpm check` and `pnpm build`, publish. From the next
load no player's game makes a request. Keys already written by a switched-on build
(`thunderclap:player`, the outbox) are left alone and unread; switching on again picks them up. For
trouble on the hub side only, the hub can also set the game back to `staging` or drop its origin,
and the game keeps its events in the outbox.

## Trying it without a hub (developers)

A dev server (never a production build) takes `?sw_hub=http://127.0.0.1:<port>`: loopback
addresses only. Without it a dev server reports nowhere, even with the hub switched on, so local
play never reaches the live hub. `tests/e2e/stormwatch.spec.ts` starts a small fake hub that way and checks a night
told once each way with the right fields. The unit tests cover the outbox through an outage and a
reload.

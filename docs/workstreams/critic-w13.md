# Critic pass w13

Independent critic pass on build `180b961` (after the w12 fixes). Headed Chrome with WebGPU
(Metal), dev server, `?scene=night`. Nights were driven by a hand-like keyboard and touch driver:
8-way WASD (or the touch stick on phone), changes heading every 1.2 to 2.2 s, turns away when life
drops fast, takes the gold card when there is one and otherwise a random card. Every direction was
used (180 to 1,000 presses each). No `?bot=1` for the played nights. Screenshots are in
`docs/design/screens/local/w13-critic/` (git-ignored) and were read cold.

## Nights

| Class | Screen | Rite | Ended | Level | Slain | Cause, as the game states it | Fair and visible? |
|---|---|---|---|---|---|---|---|
| Warden | 1366x768 | Mourning | Fell 6:01 | 16 | 3,933 | A Wraith's lunge. Beside a monument, 22 dead. Life 55 to 0 in 1.6 s (headstone 42, 3 Wraith touches 19, 2 Shamblers 12). | Partly. The violet lunge lane was drawn, but the "Crushed in place" chain banner sat on top of the hero and the lane tip. |
| Ossuarist | 1366x768 | Mourning | Fell 6:08 | 16 | 3,730 | A Brute's thrown headstone. At the water, 7 dead in reach. Life 53 to 0 in 9 s (7 Shambler touches 43, headstone 34, Brute touch 12). | Partly. Ten Brutes pinned the hero against water. No headstone circle in the death frame. The "Font 24 m" pointer label sat on the hero. |
| Lamplighter | 1366x768 | Open Gate, then Mourning at midnight | Fell 9:45, 15 s before dawn | 29 | 17,804 | A Brute's touch. Beside a tower, 69 dead. Life 43 to 0 in 4 s (4 Wraith touches 68, 2 Brute touches 42, Shambler 16). | No. In the last frames the hero is a ring inside a solid wall of 300+ bodies, with a pointer label on top. There was nothing to read and nowhere to go. |
| Lamplighter | 390x844 | Mourning | Fell 5:44 | 16 | 4,034 | A Brute's thrown headstone. Open yard, 24 dead. Life 56 to 0 in 10 s (2 headstones 63, 7 Shamblers 40, 2 Wraiths 10). | Yes, mostly. The violet ring was visible under the hero, but the touch stick overlay covers the lower third and Brutes come from there. |

No hand-played night reached dawn (w11: one did, Warden 10:35). The bot Warden in the fps run
reached the Bell-Eater at full life on Rite of Salt, so a bot that kites well survives and a
person who wanders does not.

The end screen is excellent: a plain cause, the place, the crowd size, the life lost and its
rate, the last 10 s by source, a timeline, and damage share per skill. It is the best panel in
the game.

## Frame time (headed, 1366x768, one window, measured by `__gw.perf`)

| Moment | p50 ms | p95 ms | p99 ms | max ms | Hitches over 50 ms | Dead on screen (max) | GPU p95 ms | Draw calls | Instances |
|---|---|---|---|---|---|---|---|---|---|
| 0:30 (t 20 to 50) | 16.7 | 18.3 | 18.7 | 151 | 4 | 80 (99) | 3.7 | 21 | 248 |
| 5:00 (t 290 to 320) | 16.7 | 18.3 | 18.8 | 18.8 | 0 | 146 (175) | 4.1 | 25 | 461 |
| 8:38 (t 488 to 518) | 16.7 | 18.4 | 19.3 | 34.6 | 0 | 300 (369) | 7.3 | 28 | 1,224 |
| Boss (t 602 to 632) | 16.7 | 18.6 | 51.0 | 218.7 | 19 | 163 (170) | 5.3 | 28 | 867 |

The first three rows hold 60 fps (mean 16.7 to 17.0 ms). The boss fight does not: mean 18.2 ms
(55 fps), p99 51 ms and 19 hitches over 50 ms in 30 s, with fewer dead on screen than at 8:38.
GPU p95 stays at 5.3 ms, so the stalls are on the CPU or in pipeline creation for boss effects
(the Bell-Eater's ring and slam lane appear for the first time then). The 0:30 window has 4
hitches up to 151 ms, likely first-use shader compiles. A second Lamplighter run, with three
windows open, saw 16 hitches up to 237 ms at 5:00 with 351 dead, which points the same way.

## W11 checklist

| W11 problem | Status | Evidence |
|---|---|---|
| Hero lost in the crowd | Better, not fixed | Solid white hero ring and the crowd thins and dithers near the hero, so in a normal press the hero is easy to find. In a late night (300+ dead, 8:00+) the ring is the only thing left; the hero is a stipple blob and the ring gets covered by pointer labels and banners. |
| Brute difficulty cliff | Not fixed, moved earlier | All three Mourning nights died 5:44 to 6:08, at level 16, to Brutes and headstones (w11 deaths were 6:11 to 8:57). The burst cap holds on paper (55 of 120 in 1.6 s is under half) but 46% to zero in 1.6 s still reads as instant. |
| Warnings that look like decoration | Fixed | Violet filled lunge lanes and slam rings are the only filled violet shapes and read as danger at once. The hero's own rings are pale and dashed. |
| No elite or boss markers | Fixed, with a new problem | Top bar "Elite Grave Knight" with life, an "An elite rises" banner, pointers with distance, a name plate on phone. But the pointers orbit close to the hero and often sit on top of it (see new problem 3). At the boss, the "Bell-Eater" and "Grave Knight" plates overlap each other. |
| Damage numbers over the HUD | Fixed | No numbers over the orbs or skill bar in any frame. New: some numbers use Pinned blue and Candlelight orange (see new problem 7). |
| Level-up panel hiding a wind-up | Not seen to fail | No level-up opened during a wind-up in four nights. Not forced on purpose. |
| Bottom HUD hiding the area south of the hero | Fixed on desktop | The hero sits about 40% down the screen at 1366x768. On phone the touch stick overlay now covers the lower third instead. |
| Two cards looking selected | Fixed | Only one card is lit at a time in every captured panel. Mouse hover versus keyboard focus was not tested separately. |
| Gold on every card | Fixed | One gold "Best fit for your skills" card at most; others have a plain diamond rule. |
| Small items | Mostly fixed | Key badges gone on touch. Still open: the "+N life" mend tag beside the life orb shows almost all the time; the reliquary subtitle says "the old piece is salvaged for a reroll" even when the slot is empty. |

## New problems, ranked by hurt to a first-time player

1. **Death wall at 5:45 to 6:10 on the default rite.** Moment: minute 6 of every Mourning night,
   all three classes, level 16. Screen: hero ringed by 7 to 10 Brutes with Shamblers between them,
   headstones landing. Why: a first night ends at the same wall no matter the class or the build,
   and it comes earlier than in w11. The "harder" Open Gate night was easier (level 26 at 8:00,
   full life), so the rite text points players the wrong way.
2. **The late night has no space and no read.** Moment: 8:30 to 9:45 on Lamplighter, 300 to 380
   dead. Screen: `lamplighter-1366x768/046`. The whole screen is bodies and grave markers; the
   hero is a white ring. Death came 15 s before dawn from "a Brute's touch" with 69 dead around.
   Why: losing to something you cannot see breaks rule 2, and losing 15 s from dawn after 10
   minutes is the worst possible end of a first night.
3. **Pointer labels and chain banners sit on the hero.** Moment: any elite or font pointer, any
   chain name. Screens: `warden-1366x768/028` ("Crushed in place" across the lunge lane that
   killed the hero), `ossuarist-1366x768/025` and `lamplighter-1366x768/046` ("Font 23 m" on the
   hero). Why: the hero and the next wind-up are the two things that must never be covered.
4. **Boss fight drops below 60 fps.** 55 fps mean, 19 hitches over 50 ms in 30 s, up to 219 ms.
   A 200 ms freeze during a boss slam is a death the player did not cause.
5. **Brutes are a wall, not a threat.** Brutes now have strong silhouettes, but they arrive in
   packs of 7 to 10 by minute 6 and you cannot pass between them. The headstone throw then lands
   while you are boxed in. Why: the fair answer to "a Brute wind-up" is to step aside, and there is
   no aside.
6. **Gold "best fit" steers the build away from the class.** Warden started on Hearse Wheel and
   finished with it at 3% of damage; Pallbearers, Grasping Plot and Fence Line did 90%. Why: the
   class choice stops mattering by minute 3, and the gold mark is the only advice a new player
   follows.
7. **State hues leak into damage numbers.** Pinned blue numbers ("169", "74") on desktop and an
   orange "16" near the life orb on phone; an orange "1196" crit at 9:40. Why: rule 1 reserves
   these colours for the four states.
8. **Phone touch stick covers the south third.** On 390x844 the stick overlay sits where Brutes
   and headstone rings come from. The death frame shows the ring half under the stick.
9. **Huge dark scenery hides the ground.** A black bell or dome shape and the cut-away mausoleum
   in the lower left and top centre block a large patch; enemies walk out of it. Brazier light
   blows out a patch of the ground to white near the fonts.
10. **Steady noise in the HUD.** The "+N life" mend tag flashes almost all the time; a skill
    tooltip ("Fence Line") stays open mid-fight when the mouse rests on the skill bar; the
    reliquary line about salvage is wrong when the slot is empty; class card "Ossuarist: slow,
    life 105" gives numbers without a reference.

## What works

- End screen: cause, place, the last 10 s by source and the timeline answer "why did I die".
- Violet is now a clean single language for "this will hit you".
- Rite, class and level-up panels are clear; "Leaves / Uses" chips explain chains.
- One gold card; elite top bar and "An elite rises" banner.
- Steady 60 fps up to 8:38 with 300 to 370 dead and GPU p95 under 7.5 ms.
- Phone layout fits; touch steering works.

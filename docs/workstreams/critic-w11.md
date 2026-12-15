# Critic pass, wave 11

An independent first-time-player read of Graveward at `c61afd1`. Before playing I read only
`CLAUDE.md` and `docs/design/pitch.md`, so this view was not shaped by the workstream logs or the
decisions log.

Screenshots are under `docs/design/screens/local/w11-critic/`, which git ignores. Run a night
locally to see them again. Paths below are relative to that folder.

## Method

- I used headed Chromium through Playwright with WebGPU (Metal) on an Apple Silicon Mac. The
  dev server ran in development mode.
- **Desktop, 1366x768:** I played one full night as each class from the title screen, with no
  bot. Movement was held arrow and WASD keys in 1 to 2 second bursts across all 8 directions.
  Cards were picked by a fixed rule: the first gold card, otherwise a rank-up, otherwise the
  first card. I read every panel and checked a screenshot every 20 to 30 seconds. Honest
  limits: this is a random walker with a sensible card rule, not a skilled player kiting on
  purpose. It is close to how a confused first-time player moves.
- **Phone, 390x844 with touch:** one full Lamplighter night. Movement was a finger dragged
  through CDP touch events in 8 directions. Cards were tapped.
- **FPS:** rAF deltas over 30-second windows, together with `__gw.perf.report()` for the count
  of the dead and GPU time. To reach the boss for measurement I used `?bot=1&speed=16` and then
  dropped back to `speed(1)`. That was for measurement only.

## Nights played

| Class | Rite | Result | Notes |
|---|---|---|---|
| Warden | Open Gate, then Salt (my pick of Mourning did not register while the panel was arming) | **Dawn**, won at 10:35, level 30, 20,014 slain | Life never fell below about 42%. It sat at 70 to 99% for most of the night. The Bell-Eater died in about 35 s. |
| Lamplighter | Bound Dead | **Fell at 6:11**, to "A Brute's touch" | Life was 95 to 100% for five minutes. Then, at the fence surrounded by 15 dead, life went 57 to 0 in 9 s: 5 Brute touches for 67 and a thrown headstone for 21. |
| Ossuarist | Salt, then Mourning at 7:00 | **Fell at 8:57**, to "A Brute's thrown headstone", 1:03 before dawn | Life was 100% until about 6:00, then drained steadily. At the end, beside a mausoleum with 46 dead around, life went 45 to 0 in 7 s. |
| Lamplighter, phone | Salt | **Fell at 8:18**, to "Hands from the earth", 1:42 before dawn, level 24, 10,793 slain | The curve was gentler: life drifted from 93% to about 50% between 5:00 and 8:00. Then, in the open yard with 50 dead around, it went 42 to 0 in 6 s. Touch steering worked in every direction. |

## FPS

All windows are at 1366x768 on an Apple Silicon integrated GPU (Metal), headed.

| Window | Frame p50 | Frame p95 | Max | Dead on screen | GPU p95 | Notes |
|---|---|---|---|---|---|---|
| 0:22 to 0:54 (Lamplighter) | 16.7 ms (60 fps) | 18.1 ms (55 fps) | 18.7 ms | 68 (max 80) | 4.9 ms | 0 hitches |
| 4:50 to 5:20 (Ossuarist) | 16.7 ms (60) | 18.1 ms (55) | 18.4 ms | 160 (max 188) | 4.8 ms | 0 hitches, 616 instances, 28 draw calls |
| Bell-Eater, 30 s from the moment it rose (Warden, seed 4242) | 16.7 ms (60) | 18.0 ms (55.6) | 19.3 ms | 157 (max 173) | 5.6 ms | 0 hitches, 1,386 instances, 221k triangles, CPU work p95 2.2 ms |
| Whole Warden night | | 18.1 ms | 83.4 ms | max 457 | 6.4 ms | 4 hitches in 10.5 minutes, 26 draw calls, 1,085 instances |

The frame rate holds at the display rate the whole night. The p95 of 18 ms is vsync jitter, not
load: GPU time never passed 6.4 ms. No perf problem made the top ten.

## Top ten problems, worst first

### 1. In the late game the hero disappears into the crowd

- **Screens:** `09-warden-8m-hero-lost.png`, `11-boss-enraged-soup.png`,
  `20-ossuarist-8m-brutes.png`
- **What the player sees:** From about 7:00 on, the hero is under a carpet of bodies, candle
  flames, crosses and sparks. Only bits of the white ring show between the dead. In
  `20-ossuarist-8m-brutes.png`, the frame just before the Ossuarist died, I could not point to
  the hero without the end screen's "beside a mausoleum" to tell me where to look. The player
  dies without seeing why, which breaks the "always know what is happening to you" rule.
- **Fix:**
  - Draw the hero ring and a hero silhouette pass after the crowd, with depth test off or an
    outline, so the hero always reads through the dead.
  - Fade or thin the dead within about 1.5 m of the hero, for example with alpha or a smaller
    scale.
  - Make the ring thicker when the count of the dead near the hero is high.

### 2. Brutes kill in a few seconds with no warning that reads

- **Screens:** `16-lamplighter-near-death.png` (end screen), `19-ossuarist-fell.png`,
  `20-ossuarist-8m-brutes.png`
- **What the player sees:**
  - Two of three desktop nights were near full life for 5 to 6 minutes, then dead in 7 to 9 s,
    both times to Brutes. The phone night ended 42 to 0 in 6 s. The difficulty is a cliff, not a curve. The Warden at dawn was never in
    danger.
  - The end screen says "where a headstone will land is drawn on the ground first". In the
    frame before death, though, that circle is one more white ring among many white rings and
    trails (see #3).
  - Brutes are also not easy to pick out. In the late crowd they read as more brown bodies,
    under the same Candlelight flames as everything near them.
  - The red vignette that shows from about 60% life is the only warning, and it arrives too
    late to act on at Brute damage rates.
- **Fix:**
  - Give Brutes a silhouette and size that stand out, and a visible wind-up before each swing.
    If one exists, I could not see it in the crowd.
  - Draw thrown-headstone landing marks in a reserved warning colour, not hero white.
  - Smooth the curve:
    - Ramp Brute density earlier and more gently.
    - Or cap burst damage, for example no more than 35% of max life in any 3 s window
      outside the boss.
  - Add a low-life heartbeat or pulse on the life orb below 40%.

### 3. Deadly telegraphs look like harmless white decoration, in the same white as the hero ring

- **Screens:** `14-lamplighter-start-dashed-ring.png`, `27-mobile-7m36.png` (top centre),
  `26-mobile-fell.png`, `07-warden-elite-where.png`, `17-lamplighter-6m-white-rings.png`,
  `22-boss-bot-30s.png`, `M-t165.png` (white bar)
- **What the player sees:**
  - A dashed white circle with a soft beam and a sparkle shows from the first minute. It looks
    like a pickup or a place to stand.
  - Only the death screen of my phone night explained it: "Hands from the earth killed you.
    The ground shows a ring before it opens. Step off it before the hands come up." The
    mechanic is good, but its warning reads as an invitation.
  - Other white marks on the ground:
    - long glowing rectangles (Grave Knight lunge lanes, with a tiny "LUNGE" label)
    - solid rings around the dead
    - big sweeping arcs
    - dithered blobs
  - Headstone landing circles are white too. All of these use the same white as the hero's
    ring. In `22` there are four sets of concentric white rings on screen, and the hero's ring
    is one of them.
- **Fix:**
  - Reserve hero white for the hero alone.
  - Draw every enemy telegraph in one warning hue that is not a state colour. Make it solid,
    not dashed, with a fill that grows to the moment of impact, and drop the sparkle.
  - Draw player effects (arcs, wheel trails) in a warm, low-alpha tint.
  - The first time each telegraph appears, show a short banner, for example "Hands rise where
    the ground rings. Step off."

### 4. Elites and the boss cannot be found in the world

- **Screens:** `07-warden-elite-where.png`, `10-boss-wakes-where-is-it.png`,
  `11-boss-enraged-soup.png`, `21-boss-bot-start.png`
- **What the player sees:**
  - "A Grave Knight rose" and "The Bell-Eater wakes" show as banners, and the boss gets a top
    health bar.
  - In the world, though, the Bell-Eater is a tall pale figure that blends with the crowd. I
    could not find it in `10` without knowing to look for it. Grave Knights are the same.
  - Nothing points off-screen to them, although the Font, Storm shrine and Pyre all get edge
    waypoints with distances.
- **Fix:**
  - Give elites and the boss an edge-of-screen pointer like the waypoints, labelled with the
    elite's name.
  - In the world, give them a ground ring in a non-state colour and a name plate above their
    heads while they are within 20 m.

### 5. Damage numbers cover the HUD, and the large ones carry state colours

- **Screens:** `06-warden-5m-number-over-life.png`, `21-boss-bot-start.png`,
  `22-boss-bot-30s.png`, `M-t165.png`, `27-mobile-7m36.png` (pink "1229")
- **What the player sees:**
  - A "302" draws over the life orb and hides the life value.
  - Huge "1800" and "1410" numbers in orange, with green "174" and "131", cover the hero
    during the boss.
  - The grave-green and candle-orange numbers reuse two of the four state hues, against
    non-negotiable 1.
  - On the phone, a pink "333" is the largest thing on screen.
- **Fix:**
  - Clip damage numbers out of the HUD rects (the orbs and the skill bar).
  - Cap the font size, and offset numbers away from the hero.
  - Draw numbers in neutral white or ivory, and show crits by size and weight, not by a state
    colour.

### 6. A level-up panel can open over an elite or boss warning, so the warning is never read

- **Screen:** `08-levelup-hides-elite-warning.png`
- **What the player sees:** The "A Grave Knight rose" banner was under the level-up panel. When
  I closed the panel the banner had gone, so I never learned an elite was coming.
- **Fix:**
  - Queue level-up panels behind elite and boss banners by about 1.5 s.
  - Or show missed warnings again after the panel closes.
  - Or list them in the panel header, for example "While you chose: a Grave Knight rose".

### 7. The bottom HUD covers the play space south of the hero on desktop

- **Screens:** `O-t172.png` (an elite sat under the life orb), `06`, `20`
- **What the player sees:** At 1366x768 the orbs and skill bar take about 130 px, and the
  camera keeps the hero at centre. The dead coming from the south are hidden until close. One
  elite stood under the life orb for several seconds. The phone layout handles this better: the
  orbs sit in the corners and the view is tall.
- **Fix:**
  - Shift the camera target up by half the HUD height.
  - Or make the orb and skill-bar backplates translucent over the world, and draw a soft
    marker for any elite under the HUD.

### 8. Two cards look selected at once on desktop

- **Screens:** `03-warden-0s.png`, `05-levelup-first.png`, `18-ossuarist-rite.png`
- **What the player sees:** The mouse-hover state and the keyboard-focus state are the same
  bright border. With the mouse resting on card 3 and focus on card 1, two cards look chosen,
  and it is not clear what Enter or a click will take.
- **Fix:**
  - Give focus a distinct style, for example an inner gold glow plus the key badge filled in.
  - Make hover subtler.
  - Or move focus to the hovered card when the mouse moves.

### 9. Gold "works with your skills" loses its meaning when every card is gold

- **Screens:** `O-panel-level-up-161.png`, `05-levelup-first.png`
- **What the player sees:**
  - From mid-night on, all three level-up cards often carry the gold "With your X" or
    "Boosts your X" line, so gold no longer helps the choice.
  - Some lines are vague, such as "Carvings" on Whetstone.
- **Fix:**
  - Rank the gold: strongest match only, or a count such as "Works with 3 of your skills".
  - Keep the full gold frame for chain-completing picks, and give weaker matches a plain
    line.
  - Replace "Carvings" with the plain effect.

### 10. Smaller things a first-time player trips on

- **Chain banner over waypoint:** "A light for the dead" draws over the Font waypoint label
  (`06`).
- **"+1" by the life orb:** it is unexplained. "+5" is also seen in `20`. If it is the shard
  mend, a tooltip or a one-time banner should say so.
- **"Another night":** it repeats the last class without showing the class choice. It should
  open on the class panel, with the last class focused.
- **Ossuarist "hard to kill":** the class card says "Slow and hard to kill", but the Ossuarist
  has 105 life against the Warden's 100 and died first. Either the copy or the number is off.
- **Guard on the Lamplighter:** the Guard orb appears on the Lamplighter once she takes an
  Iron skill (`M-t28.png`). That is correct, but the banner "The dead close to you blunt
  each hit" shows without saying that it came from Hearse Wheel.
- **Key badges on touch:** on the phone, rite and level-up cards still show 1, 2 and 3 key
  badges and R and B on Reroll and Banish. The hint text correctly says "Tap a card".
- **Vigil Candles balance:** at rank 3, Vigil Candles did 56% of the Warden's damage, and
  Grasping Plot did 69% of the Ossuarist's. One skill carries each build.

## What is genuinely good

- **Death screen:** best in class. "A Brute's thrown headstone killed you. You were beside a
  mausoleum, surrounded by 46 dead. Life fell from 45 to 0 in 7 s." It adds "What hit you in
  the last 10 seconds" with bars, a one-line tip, the night graph of life against dead on
  screen with markers, a per-skill damage table and chains. It answers "why did I die" fully
  (`19-ossuarist-fell.png`, `13-warden-end.png`).
- **Title and class choice:** clear and handsome on both desktop and phone. Each class says in
  one line how it plays, what it starts with, and its rule: Guard, Lantern or Gravekeeper
  (`01`, `02`, `24-mobile-class.png`).
- **Rite cards:** a rule, a plain explanation, and a one-line hint for who should pick it
  ("A steady night. Good for your first.") (`25-mobile-rite.png`).
- **Level-up cards:** the Leaves and Uses chips in state colours teach the chain system on
  every pick. The Oath and Awakened unlock lines tell you what you are building towards.
- **Reliquary:** "You gain / You give up" with "Works with your Hearse Wheel" is very clear
  (`M-panel-reliquary-156.png`).
- **Tutorial banners:** "Your skills cast themselves", Guard and Lantern arrive at the right
  moment and are short.
- **Dawn panel:** Leave or Stay is understandable at a glance (`12-dawn-panel.png`).
- **Phone layout:** the orbs sit in the corners, the skill bar runs along the bottom, Pause is
  a real button, the panels reflow to one column, and the hint copy switches to "tap".
- **Waypoints:** the Font, Storm shrine and Pyre carry distances.
- **Hero silhouettes:** they read well in the first half of the night. The Warden is a red
  cape and banner, the Lamplighter a yellow hat and lantern.
- **Performance:** a locked 60 fps p50 with hundreds of the dead and the boss, about 26 draw
  calls, and GPU p95 under 6.5 ms.

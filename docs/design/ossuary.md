# The Ossuary: what carries between nights

Status: **proposal, built on `ws/w4-ossuary`. The PM ratifies.** The numbers live in `content/ossuary.ts`; the logic in `rules/ossuary.ts`.

## The idea

A night still lasts ten minutes and still ends at the Bell-Eater. What changes is that every night, lost or won, pays **remembrance**, and under the chapel there is a vault with nineteen niches to fill with it. A niche does not make the warden stronger so much as give you a say in the night: which skill you start with, one keepsake in the pocket, another reroll, another banish. A fully filled Ossuary wins no more often than an empty one (measured below). It gives you more nights you chose.

## Remembrance

Paid once, when the night ends. Practice nights pay nothing.

| For | Pays |
|---|---|
| Every 20 s survived | 1 |
| Each elite put down (the Bell-Eater aside) | 3 |
| The Bell-Eater | 25 |
| Seeing the dawn | 15 |
| Leaving by the gate after dawn | 20 |

Measured (rules bot and kiter, 12 seeds, no unlocks): a lost night pays 16 to 45, a won one 85 to 88, mean 59 to 62 (neither bot stays for the gate). The end screen says it in one line: "+31 remembrance. 31 to spend in the Ossuary."

## The vault

Four shelves. A shelf opens when you hold enough niches (0, 3, 7, 12), so the cheap choices come first and the last shelf is a long goal.

| Shelf | Niche | Cost | What it does |
|---|---|---|---|
| First | The Warden's hand | 20 | Choose which Iron skill you start with |
| First | A second look | 30 | +1 reroll each night |
| First | Long fingers | 30 | Shards come from 0.25 m further |
| First | Ember of the last night | 40 | After a lost night, the next starts at level 2 with a card owed at dusk |
| Second | A turned stone | 50 | +1 banish |
| Second | A thicker coat | 45 | +5 life |
| Second | A whetstone in the pocket | 70 | May start with the Whetstone (rank 1) |
| Second | A pouch of nails | 70 | May start with Spare Nails |
| Second | A stub of tallow | 70 | May start with Tallow |
| Second | A ribbon at the wrist | 70 | May start with the Black Ribbon |
| Second | A third look | 80 | +1 reroll (needs A second look) |
| Deep | The chandler's hand | 110 | May start with a Candle skill |
| Deep | The sexton's hand | 110 | May start with a Bone skill |
| Deep | A stitched lining | 90 | +5 life |
| Deep | A longer reach | 90 | +0.25 m reach |
| Deep | Another turned stone | 120 | +1 banish |
| Last | A last look | 160 | +1 reroll |
| Last | Old scars | 150 | +5 life |
| Last | A casket at the gate | 260 | A reliquary at dusk, every night |

Total 1,685. At about 59 a night that is roughly 29 nights; the first niche (20) is affordable after one night, or two after a very short one (the cheapest lost night measured paid 16).

**Choice, not power.** Twelve of nineteen niches add a choice or a tool for choosing (start skill, start keepsake, rerolls, banishes). The stat niches are capped small: +15 life on 100 and +0.5 m reach in all. Only one start skill and one start keepsake are carried at a time, chosen in the vault under "What you carry into the night".

**Take it all back** is free and always available: every niche is emptied and its price returned. It asks once.

**The Ember** is the one niche aimed at a lost night: it is lit only when the last night was lost, and the screen says whether it is lit or cold.

## The screen

Off the title ("The Ossuary", with the purse beside it; the door appears once a night has been played). A full-screen dark vault: arched niches on shelves, a closed shelf drawn dashed with "Opens when you hold 7 niches (4 more)". A niche shows its price, or "Yours" in pale gold. The side panel says what the niche does, what it changes in numbers ("Rerolls each night: 2 now, 3 with this."), and where it stands ("Costs 30 remembrance. You need 5 more."). Below it, "Next night:" says in one sentence what the next night starts with. No state colour is used anywhere on it.

Keys: arrows walk the wall, Enter buys, Esc leaves. Pad: the d-pad walks, A buys, Back is a button. Touch: the first tap reads a niche, the second buys it. On a narrow screen the words sit above the wall and the wall scrolls.

## Contract (proposed, additive)

- `RunOptions.unlocks?: RunUnlocks` with `startSkill`, `startKeepsake`, `rerolls`, `banishes`, `life`, `reach`, `headStart`, `casket`. `createRun` clamps every field to `UNLOCK_CAPS` and drops unknown ids, so a hand-edited save cannot buy more than the vault sells. Practice ignores unlocks.
- `RunResult.elitesSlain?` and `RunResult.bossSlain?`, so the pay can be worked out from the result alone.
- No unlocks is today's night exactly: the same seed gives the same trace with `undefined`, `{}`, zeroes and an empty Ossuary (unit test, and a fingerprint of seeds 1 to 4 taken before and after the edit).
- Save: `SaveData.ossuary` (`remembrance`, `earned`, `nights`, `owned`, `startSkill`, `startKeepsake`, `lastLost`). The save version stays 1; an old save without the field loads with an empty Ossuary and keeps its bests (`repairSave`, tested).

## Does it trivialise the night?

Full nights, 12 seeds, the bot leaving at dawn.

| | Kiter wins | Bot wins |
|---|---|---|
| No unlocks | 6 / 12 | 6 / 12 |
| Every unlock, Ember lit | 6 / 12 | 5 / 12 |
| Every unlock, Ember cold | 6 / 12 | 6 / 12 |

No measurable change in win rate. The bots do not use rerolls or banishes with intent and always carried Spare Nails, so this understates what a thinking player gets from the choice niches; it does show the stat niches and the head start do not carry a night on their own. Standing still with every unlock still dies before 7:00 (unit test).

## Left out, and why

- **New skills, keepsakes or gear as unlocks.** Those are closed unions owned by the build lane. The vault's shape (a `grant` union) takes them when they exist.
- **A third rite card.** All three rites are already dealt.
- **Classes, and starting gear by name.** The casket gives a reliquary choice instead.
- **Remembrance for chains or kinds found.** It would pay more to the nights that already went well; the codex is the better home for that.

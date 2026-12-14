# Status

_Updated by the PM._

## Now
Wave 1 is merged: rules (sim and cards, joined), shell, audio, HUD, fx and art are all on main. Wave 2 is running: four lanes fit the HUD, fx, art and shell to the joined rules' contracts and wire them into one playable night. A final integration pass follows, then tester and performance lanes.

The deployed build (GitHub Pages) is the frame plus HUD, fx and art over the stub night; the joined rules deploy with wave 2.

## What is checked, and how
- Rules: 348 unit tests on the join branch, including a 20-night bot sim and a test that holds every card to the sim.
- Each lane passed `pnpm check` and `pnpm build` before merge; e2e (13 specs, headless WebGPU) passed on main before the rules join.
- Main does not typecheck between the rules join and the wave-2 merges (HUD, fx and art fake views lag the new contracts). It is not pushed in that state.

## What nobody has tried
- A person playing a night. Every judgement so far is from screenshots and a bot.
- Listening to the audio.
- Frame rate in a real window, on an integrated GPU.
- Touch, gamepad, Safari.

## Workstreams
| Lane | Branch | State |
|---|---|---|
| ui | ws/w2-ui | wave 2 |
| fx | ws/w2-fx | wave 2 |
| art | ws/w2-art | wave 2 |
| shell | ws/w2-shell | wave 2 |

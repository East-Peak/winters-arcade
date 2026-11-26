# Golden races

A safety net for refactors that must not change how the game plays. Each fixture is a whole
race, recorded step by step; the test re-rides it and requires exact equality.

## The contract

- "Identical" means exact equality (every double, bit for bit) on **this machine's pinned Node
  and Vitest**, with fixed fixtures, config, RNG streams and seeds. It does not mean identical
  across engines. `manifest.json` records the Node, the Vitest and a fingerprint of `GAME`,
  `TUNING`, `AI` and `ROSTER`.
- The test checks the pins **before** it runs any race. A different Node or Vitest, or any
  changed or overridden number (the lab's `--set` included), is one clear failure, not 32 diffs.
- A golden must be ridden to the line. A projected finish or a recorder timeout fails the test
  unless the fixture declares it in `allows`, with a reason. No fixture does.

## What a golden holds

- **Checkpoints** every 60 steps (`CHECKPOINT_EVERY`): per rider `s d v legs matches
attackTimeLeft stack busts finishTime` and the control given that step (`steer action ease
push`). The AI's controls come from `aiControl`, as `advance` calls it. `intents` is an
  optional slot: it is recorded only when `GOLDEN_VERSION` is not `v1`, so v1 never holds intents and stays comparable with a game that has none.
- A **running digest over every step** (SHA-256 of the exact bits of all riders' state, all
  controls, the moto and the pick-ups). A one-step divergence anywhere changes the next
  checkpoint's digest; `finalDigest` covers the steps after the last checkpoint.
- The **ordered event list**, each with its step (1 is the first `stepRace` call).
- The **terminal snapshot** when `stepRace` stops, the **settled results** from `results()`, and
  `settledDigest` (a digest of the race after `settleRace`, so a change only the settling sees shows), and
  `projected`: ids of riders whose finish `settleRace` still could not ride out (a disqualified
  player is not a projection).

## Order rules

Any change to these is a behaviour change.

1. Riders are in roster order. Index 0 is the player, always.
2. Pick-ups are in the course's cup order (`pieces(course, 'cup')`).
3. Events in one step come in this order (read from `advance()` in `src/game/race.ts`):
   1. per rider, in roster order: `grab`, then `attack` or `windUp`, then `crash`;
   2. the player's, only while the ref is judging: `closeCall` or `bust`, `disqualified`,
      `released`, `lastKilometre`, `feedAhead`, `missedBottle`, `sittingIn`;
   3. `kom`;
   4. `finish`, in roster order;
   5. per pick-up, in pick-up order: `pickup`, then the taker's `windUp` if they wind up.

`golden.test.ts` pins these against every stored golden.

Ties (riders exactly level) are decided like this, and `src/game/ties.test.ts` pins each with a
constructed race:

- a tie for the KOM goes to the lower roster index;
- a tie for a pick-up goes to the lower roster index;
- two level riders in one another's way: the lower index is ridden through, the higher is held
  (it makes no ground that step and takes the other's speed);
- two level riders who steer into one another's gap: the higher index gives way;
- within one rider's step: `grab`, then `attack` or `windUp`, then `crash`.

The AI's lane layers (own lane, follow a wheel, bottle, cup, pass, each overriding the one
before) and its separate attack channel are pinned by `src/game/ai.test.ts`.

## Using it from another track

```ts
import { runFixture } from './run';
runFixture(fixture, {
  onStep: ({ step, before, controls, after }) => {
    /* before: the race this step started from; controls: every rider's control, roster order */
  },
});
```

Track 2 compares old and new AI controls this way, on every fixture in `FIXTURES`.

`fieldControls` in `src/game/race.ts` is the single place a step's controls come from: `advance` rides
on it and `runFixture` records from it. The recorder never recomputes a policy itself, so when the
rider brains move into the sim the net sees the controls the step really used.

If a refactor changes how `bottleTaken` or `komTaken` are stored, or adds fields to events or
riders, adapt `riderState`, `stepNumbers` and `eventRecord` in `record.ts` so they still
produce the same numbers: the goldens stay v1 until the one commit that changes behaviour.

## Regenerating, and re-pinning

Neither is automatic.

- **`npm run golden:repin`** is for a change to `GAME`, `TUNING`, `AI` or `ROSTER` that moves
  numbers without changing behaviour (track 1 moving landmarks, bales and pick-ups into course
  data, which is what track 1 did). It re-rides every fixture and compares it exactly with the stored golden, with only the
  config fingerprint check skipped (Node and Vitest stay pinned). If every fixture matches it
  rewrites the manifest's fingerprint and nothing else; if any diverges it changes nothing and
  fails, naming the first difference. Goldens are never re-recorded by it.
- **`npm run golden:update`** records every fixture afresh into `src/golden/<GOLDEN_VERSION>/`
  (it refuses a race that was not ridden). Use it only in the one commit that makes an allowed
  behaviour change: v1 is the game before the brake change, and v2 is recorded once, by that
  commit (bump `GOLDEN_VERSION` in `store.ts`, then run it). Re-recording from refactored code
  defeats the net.

## Fixtures

Every lab persona as the player, on a varied field and on the shipped roster; a third race for
the four human personas; and the dedicated `collision-chain`, `bale-crash-player`,
`bale-crash-ai`, `bust`, `disqualified` and `dropped-at-summit`. `golden.test.ts` asserts that
each dedicated fixture contains the event or state it is named for.

## For track 1

- The settle limit is 240 s on the slice, pinned by `src/game/settle.test.ts`. When it becomes
  course-scaled, that test is the check that the slice still gets exactly 240 s.
- Changing `src/lab/metrics.ts` or `analysis.ts` is allowed only with the balance metrics JSON
  unchanged against the saved baseline; see the note in `src/lab/frozen.test.ts`.
- `bottleTaken`, `komTaken` and event fields: see "Using it from another track" above. Track 1 did
  exactly that: a rider now holds `bottlesTaken` (occurrence ids) and the race `komsTaken`, and
  events carry an `occurrence`. `record.ts` projects them to the v1 flags (`length > 0`) and never
  copies the occurrence, so a one-lap race records the same numbers as before.
- The config fingerprint now covers the course (`SLICE_COURSE`) as well as GAME, TUNING, AI and ROSTER.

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
push cap`; `cap` is the speed ceiling an AI rider asked for, or null). The AI's controls come from
  `aiControl`, as `advance` calls it. Each checkpoint also names every rider's intent (`intents`,
  roster order). Events carry their `occurrence` (which showing of a set piece) when they have one.
  A rider's intent memory is not digested: no rule reads it.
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
   4. `primeAhead` (the bell: the leading rider is 300 m from a prime's line), per prime in course order;
   5. `prime` (first across the line), per prime in course order;
   6. `finish`, in roster order;
   7. per pick-up, in pick-up order: `pickup`, then the taker's `windUp` if they wind up.

`golden.test.ts` pins these against every stored golden.

Ties (riders exactly level) are decided like this, and `src/game/ties.test.ts` pins each with a
constructed race:

- a tie for the KOM goes to the lower roster index;
- a tie for a pick-up goes to the lower roster index;
- a tie for a prime goes to the lower roster index (a rider who has finished or been disqualified
  cannot win one, and the crossing is judged on positions after collisions);
- two level riders in one another's way: the lower index is ridden through, the higher is held
  (it makes no ground that step, and keeps the lesser of its speed and the wheel's, see
  "Contact and braking" below);
- two level riders who steer into one another's gap: the higher index gives way;
- within one rider's step: `grab`, then `attack` or `windUp`, then `crash`.

The AI's lane layers (own lane, follow a wheel, bottle, cup, pass, each overriding the one
before) and its separate attack channel are pinned by `src/game/ai.test.ts`.

## Contact and braking

Introduced with v2 (the one allowed behaviour change of the refactor). Pinned by
`src/game/braking.test.ts`, `src/game/brain/anticipate.test.ts` and the `collision-chain` golden.
The numbers are in the `AI` object, so the lab can vary them (`--set AI.brakeDecel=…`).

1. **Anticipation (AI riders only; a channel over every intent, applied in `think`).** A rider
   sitting on a wheel asks for a speed ceiling (the `cap` of its control) that brings it down to a
   slower wheel in its line by the bump length, braking at `AI.brakeDecel`, from as far as
   `AI.brakeRange`. A wheel it will have steered clear of by contact (a bottle, a cup, a pass) is not
   in its line. A rider who is coming through (attacking, not drafting, in its turn at the front)
   brakes for none, and nobody brakes for a wheel the ref holds or the player rides. The sim lets
   the speed come down to the ceiling at no more than `AI.brakeDecel`. The player's `cap` is ignored.
2. **The road (every rider, the player too).** The same ceiling at `AI.contactDecel` (collision
   smoothing, not braking physics). It applies only once a rider can no longer steer clear: while a
   full steer would still open the bump width before contact (to within one step), the rider is free.
   What that guarantees: no new contact, and the same numbers as before braking when the wheel holds its
   line. It assumes the wheel does not move sideways: a wheel drifting away can cost a clean pass up to
   about 1.5 m/s (68 of 2561 constructed passes). A rider's sideways speed is not in the race state, so
   the rule cannot see it (logged for Goal B). The cost: a player who rides straight at a wheel is
   smoothed over the last stretch, not from far back.
3. **Contact (the last resort).** A rider still within the bump length of a wheel in its line after
   moving is held at the bump length behind it and never moved backward. Its speed is then the
   ground it was left with: its speed times the share of its step it got to ride, and never below the
   lesser of its own speed and the wheel's. A rider that began the step already inside the bump length
   (a constructed race: a start, a placement) can make no ground until the wheel pulls away; it is not
   stopped dead, so for those steps its speed is more than the ground it covered. Otherwise, on a
   straight road, displacement equals speed times dt after resolution (tests hold it to 2 mm).

**The bound on one step.** Contact never takes more than `GAME.bump.maxLoss` (19 m/s) from a rider
in one step, measured from the speed it began the step with. It only bites behind a wheel that stops
dead: the hay bales set a rider's speed to `GAME.bales.speed` at once (as they did before braking),
and a follower on that wheel is held a bump length behind it while its speed comes down over the next
step or two (35 m/s to 16, then to the wheel's pace). No golden race reaches the bound. The bale stop
itself is not contact and is not bounded: a rider who hits the bales still loses whatever it was
carrying above `GAME.bales.speed`.

**Order of resolution.** Along the road: front to back by where riders ended the step, level riders in
roster order; each rider is held against every rider ahead of it as _that_ rider was left, so a
chain unwinds from its front. Across the road, as before: riders who were clear of each other cannot
merge; the rider further back gives way, or whoever is not the player.

**What is still instant.** A rider cannot ride through another, so a wheel that slows inside the
distance the road's limit needs (bales, a rider held by the ref) or a player who rides straight at a
wheel is met at speed, and the loss that cannot be spread is taken at the bump length: at most the
closing speed, usually over two steps (the collision-chain golden: about 6 then 6 m/s of 11, not 11
at once). Boxing in is untouched: the bump length, width and lateral rules, and the wake, are as
they were.

## Using it from another track

```ts
import { runFixture } from './run';
runFixture(fixture, {
  onStep: ({ step, before, controls, after }) => {
    /* before: the race this step started from; controls: every rider's control, roster order */
  },
});
```

Track 2 compared old and new AI steering this way, on every fixture in `FIXTURES`
(`brain.parity.test.ts`, against a frozen copy of the old `aiControl`).

`fieldControls` in `src/game/race.ts` is the single place a step's controls come from: `advance` rides
on it and `runFixture` records from it. The recorder never recomputes a policy itself, so when the
rider brains move into the sim the net sees the controls the step really used.

If a refactor changes how `bottlesTaken` or `komsTaken` are stored, or adds fields to events or
riders, adapt `riderState`, `stepNumbers` and `eventRecord` in `record.ts` so they still
produce the same numbers: the goldens stay as they are until a commit that changes behaviour.

## Regenerating, and re-pinning

Neither is automatic.

- **`npm run golden:repin`** is for a change to `GAME`, `TUNING`, `AI` or `ROSTER` that moves
  numbers without changing behaviour (track 1 moving landmarks, bales and pick-ups into course
  data, which is what track 1 did). It re-rides every fixture and compares it exactly with the stored golden, with only the
  config fingerprint check skipped (Node and Vitest stay pinned). If every fixture matches it
  rewrites the manifest's fingerprint and nothing else; if any diverges it changes nothing and
  fails, naming the first difference. Goldens are never re-recorded by it.
- **`npm run golden:update`** records every fixture afresh into `src/golden/<GOLDEN_VERSION>/`
  (it refuses a race that was not ridden, and refuses the `slice`, which is only compared or re-pinned by manifest). Use it only in the one commit that makes an allowed
  behaviour change: bump `GOLDEN_VERSION` in `store.ts`, run it, and remove the superseded
  directory (history keeps it). v1 was the game before the brake change; v2, recorded by the commit
  that made it, is the game with braking. Re-recording from refactored code defeats the net.

**The cup rule (owner's exception, 2026-12-05).** The cup rule (`GAME.pickups.leaderTakes` 7,
`leaderClear` 1, `respawn` 2) changes who gets a cup and when it is back, which is in every race.
All 36 slice traces (`v2`) and all 18 full-lap traces (`winters-v4`) were re-recorded in place by a
one-off that first compared every fixture exactly with the rule switched off (any rider takes a
cup, back in 4 s), so nothing else moved. It is the second exception to "the slice is never
re-recorded" (see `store.ts`) and covers nothing else.

**The release re-record (owner's exception, 2026-12-06).** Twelve riders by default, the finish at 5,540 m, the
ref's patrol and bust range (40 m), the cup rule `leaderTakes` 2 with `leaderClear` 0.3 s, and the catch-up help
from 0.45 s move every race, so all 36 slice traces (`v2`) and all 18 full-lap traces (`winters-v4`) were
recorded afresh, once, on the second Mac (Apple Silicon, the pinned Node and Vitest). The slice guard in
`golden/course.ts` was lifted for that one run only and is back in the tree. It is the third exception to "the
slice is never re-recorded" (see `store.ts`). The same recording absorbed what changed in its inputs, none of it a
change in how a race is ridden: the fixtures' premises (`kom-and-pickup` puts rider 1 2 m behind rider 2;
`bottle-or-cup` moves rider 6 out of the front row, later to the back of the grid so nobody starts inside a bump
box, which a test now holds for every fixture; the full lap's surprise places 5,200 and 5,340 became 3,850 and
3,890, the valley's stretch having closed when the line moved to 5,540) and the words of the full lap's laps card
("about 8" and "about 12 minutes"), which are part of the course fingerprint. It covers nothing else. (Afterwards, in review, three traces were re-recorded again: `bottle-or-cup`, whose rider 6
moved to the back of the grid, and the two `sly-line-crosser` ones, whose persona gained a margin from the ref;
the other 51 compared exactly.)

## Fixtures

Every lab persona as the player, on a varied field and on the shipped roster; a third race for
the four human personas; and the dedicated `collision-chain`, `bale-crash-player`,
`bale-crash-ai`, `bust`, `disqualified` and `dropped-at-summit`. `golden.test.ts` asserts that
each dedicated fixture contains the event or state it is named for; `collision-chain` is held to
the chain rule above (nobody inside the bump length in its line, nobody moved backward, speeds
that are the ground covered, and the loss spread over the chain instead of taken whole).

## For track 1

- The settle limit is 240 s on the slice, pinned by `src/game/settle.test.ts`. When it becomes
  course-scaled, that test is the check that the slice still gets exactly 240 s.
- Changing `src/lab/metrics.ts` or `analysis.ts` is allowed only with the balance metrics JSON
  unchanged against the saved baseline; see the note in `src/lab/frozen.test.ts`.
- `bottleTaken`, `komTaken` (v2 digests the occurrence lists `bottlesTaken` and `komsTaken`) and event fields: see "Using it from another track" above. Track 1 did
  exactly that: a rider now holds `bottlesTaken` (occurrence ids) and the race `komsTaken`, and
  events carry an `occurrence`. `record.ts` projects them to the v1 flags (`length > 0`) and never
  copies the occurrence, so a one-lap race records the same numbers as before.
- The config fingerprint covers the course (its id included) as well as GAME, TUNING, AI and ROSTER. Each course has its own golden folder and manifest; fixtures carry their course id. `v2/` is the slice.

## The full lap: `winters-v3`

The full lap has one folder, `winters-v3`: ten calm races and eight in the wind (each fixture
names its wind, covering the course's three: the prevailing southwesterly, the same strong, the
northerly). A wind is part of a fixture, never drawn. `GOLDEN_COURSE=winters npm run golden:update`
records it; `winters.test.ts` holds the game to it.

**Retired from the gate, kept on disk:** `winters-v1` (the calm set) and `winters-v2-wind`. Goal B3
cut the full lap's road cups from eighteen to six, which changes every full-lap trace, so neither
set can compare any more. They are not read by any test; the slice's `v2` was compared exactly
(36 of 36) before `winters-v3` was recorded, and it is never re-recorded. Each later B3 commit that
changes full-lap racing re-records `winters-v3` in the same commit, after the slice compares exactly.

**Launch pads (B3 step 2).** A recording of a course that has pads (the full lap) carries one more
checkpoint column, `onPad` (1 when the rider is on a pad, see `PAD_CHECKPOINT_FIELDS`), and digests
it every step; a slice recording has no such column and digests exactly what it always did.
`winters-v3` was re-recorded in the commit that made riders ignite on pads (boosts last
`GAME.pad.boostScale` times as long there; a computer rider's scripted attack in reach of a pad is
placed so its ignition lands on it), after all 36 slice traces compared exactly and the slice
manifest was re-pinned (the new `GAME.pad` number changed the fingerprint).

**Primes (B3 step 3).** A prime is a course piece, awarded per showing and carried in the race as
`primesWon` (showing and rider, in the order won). A recording grows one column per feature, each
switched on by the course having that piece (`featuresOf` in `record.ts`): `onPad` for pads, then
`primes` (how many each rider has won) for primes; a course with neither (the slice) records exactly
the columns it always did. The running digest takes, on a course with primes, the winners before the
riders. The event order above is pinned by `src/game/primes.test.ts` (a constructed loop with a KOM,
two bells and a prime on one line, then a prime on the finish) and the tie by `ties.test.ts`.
`winters-v3` was re-recorded in the commit that made primes pay, after all 36 slice traces compared
exactly and the slice manifest was re-pinned (`GAME.prime` and the `timid` flag changed the fingerprint).

**The taper (B3 step 4).** How much catch-up help a rider gets is a property of the course
(`CourseDefinition.taper`, read by `helpTaper` at the rider's own position, final lap only), so the
recorder needed nothing new: it is a pure function of course and position. `GAME.chase.taper` (1)
is the lab's switch (0 is full help all lap). `winters-v3` was re-recorded in the commit that made
the help fade, after all 36 slice traces compared exactly and the slice manifest was re-pinned
(the new `GAME.chase.taper` number changed the fingerprint).

**Wild cards (B3 step 7).** A course that lists wild data (the full lap) draws two cards at the title with the
wind: the surprise prime's place and what the feed bag holds (`Race.wild`, from `src/track/wild.ts`). A fixture names
its own (`Fixture.wild`, never drawn: the 18 full-lap fixtures take six combinations in turn, covering every bag and
all three stretches); a fixture that names none rides with none. The recorder, for such a course only
(`Features.wild`), digests the draw before the prime winners at every step and records `terminal.wild` (the place,
the bag, the surprise prime's winner); a `grab` event carries the `bag` the same way. A slice recording has none of
it. The race keeps one list of its primes (`racePrimes`: the course's set ones plus the drawn one, in road order);
the events `primeAhead` and `prime` read it, so the order above is unchanged and the surprise prime comes in its
place along the road. `winters-v3` was re-recorded in the commit that made the surprise prime pay, in the commit
that made the musette, and in the commit that taught the lab personas (the player of 3 of its fixtures) to sprint for
the surprise prime from its bell, each time after all 36 slice traces compared exactly (the slice manifest was not
re-pinned).

**The closed lap (laps).** The full lap became a circuit, in the picture only: its road is drawn bent, by the least
that does it, until the end of the lap meets its start, and lifted by one small slope to meet it in height
(`src/track/close.ts`). The curvature and the grade the simulation reads are still the road data's, sample for sample,
and past the line the road is still felt as it was at the line, so not one full-lap trace moved: all 18 `winters-v4`
races and all 36 slice races compare exactly, and only the winters manifest's fingerprint was re-pinned
(`GOLDEN_COURSE=winters npm run golden:repin`: the course definition gained `loop`). Two earlier tries on the branch
bent the felt road as well (1.1 % more grade on the flats, then only a turn of a 700 m radius): each moved the lab's
proofs, which is why what is felt was left alone. A race of two or three laps is not in the goldens:
`src/lab/wintersLaps.test.ts` rides them and pins what repeats each lap.

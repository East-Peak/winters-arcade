# B4 proofs (step 7)

Every number is for `winters`, calm and the three winds (four winds), 40 seeds a wind. The margins were
pinned on seeds 1 to 40 and validated on fresh seeds 41 to 80; the repo's gates (`src/lab/b4*.test.ts`) run the
**fresh** seeds against bounds set from the pinned ones, so the pinned numbers below are the record and
the fresh numbers are what the gates check. Re-run any of it with `npm run b4:measure` (`move`, `block`, `proof
--what chasecost|strategy|scan|finish`, each with `--from <first seed>`). The hesitation share is `GAME.hesitate.share`
= 1.05, as ruled.

Nothing in this step changed a rule, so `winters-v4` and the slice goldens are as they were.

## 1. A move can live and can die

The lab's lone move (the three-boost stack, put 6 m ahead of the leader) stays away to the line in this
share of races, hand-set tactics, pooled over the four winds (160 races a place):

| place        |  pinned 1 to 40 |  fresh 41 to 80 | gate          |
| ------------ | --------------: | --------------: | ------------- |
| flats        |   8 of 160 (5%) |  10 of 160 (6%) | reported only |
| taper        | 93 of 160 (58%) | 98 of 160 (61%) | 10% to 70%    |
| past the KOM | 51 of 160 (32%) | 67 of 160 (42%) | 10% to 70%    |

By wind (calm / prevailing / strong / northerly), races of 40 that stayed away:

| place        | pinned            | fresh             |
| ------------ | ----------------- | ----------------- |
| flats        | 2 / 0 / 0 / 6     | 0 / 2 / 1 / 7     |
| taper        | 25 / 19 / 23 / 26 | 27 / 20 / 22 / 29 |
| past the KOM | 4 / 18 / 13 / 16  | 13 / 16 / 19 / 19 |

**Control (nobody willing):** 100% at the taper on both sets (160 of 160), above the band, so the gate can
fail. Nobody willing: flats 68% / 72%, past the KOM 88% / 88%.

## 2. Blocking matters

Pairs from one state (docs/b4-block-worth.md): the move's gap 30 s on, the ally blocking less the ally
riding. At the taper and past the KOM together (313 pairs fresh):

| set                                  |             block | position without easing (control) | easing without position |
| ------------------------------------ | ----------------: | --------------------------------: | ----------------------: |
| pinned, taper + past KOM (312 pairs) | +0.79 s (se 0.10) |                           +0.05 s |                 +0.84 s |
| fresh, taper + past KOM (313 pairs)  | +0.87 s (se 0.10) |                           -0.03 s |                 +0.86 s |
| pinned, all three places (452 pairs) | +0.66 s (se 0.07) |                           +0.03 s |                 +0.76 s |
| fresh, all three places (455 pairs)  | +0.77 s (se 0.08) |                           -0.02 s |                 +0.83 s |

Gate: the block adds at least **0.5 s** (under the 0.66 s measured), and is more than three standard errors
from nothing; fresh clears it at 0.87 s. Control: position without easing adds under 0.25 s (it adds none).
By wind, taper + past KOM, block margin, pinned / fresh: calm +0.73 / +1.23, prevailing +1.00 / +0.84,
strong +0.98 / +0.74, northerly +0.43 / +0.70.

## 3. Chasing costs (ruling 8)

From one state at the step a rider is first sent to chase (the lone move at the taper), the rider who works
and the same rider sitting in ride on to the end of the working rider's pull.

|                                              | pinned (154 pairs) | fresh (157 pairs) |
| -------------------------------------------- | -----------------: | ----------------: |
| mean pull                                    |              7.8 s |             7.7 s |
| Legs lower working than sitting in           |         154 of 154 |        157 of 157 |
| mean Legs difference                         |               0.56 |              0.54 |
| fewer seconds of push left, working          |         154 of 154 |        157 of 157 |
| mean seconds of push left less               |              7.4 s |             7.3 s |
| whole-race place, working (reported only)    |               2.47 |              2.50 |
| whole-race place, sitting in (reported only) |               3.45 |              3.60 |

Gates: Legs lower in at least 95% of pairs and by at least 0.3 on average; push left fewer in at least 95% and by at
least 3 s; the pull seconds long, not thirty. Control: comparing the sitter with himself shows no cost.
Whole-race placing is reported, not gated: in these races the rider who sat in finishes worse, not better
(the chaser is mostly the strongest rider, the Diesel); I did not look into why further.

## 4. The bunch can hesitate

Among races in which the game's move formed (about 465 a set at the three places; the gate uses the taper and past the KOM):

| place        | pinned: no work for 5 s | pinned: work inside 15 s | fresh: no work for 5 s | fresh: work inside 15 s |
| ------------ | ----------------------: | -----------------------: | ---------------------: | ----------------------: |
| flats        |          13 of 154 (8%) |                145 (94%) |          5 of 152 (3%) |               149 (98%) |
| taper        |           4 of 160 (2%) |               160 (100%) |          6 of 160 (4%) |              160 (100%) |
| past the KOM |         26 of 153 (17%) |                149 (97%) |        24 of 158 (15%) |               151 (96%) |

Gates (from these numbers, with a margin): after the move forms, in at least **4%** of races nobody chases or
bridges for 5 s, and in at least **90%** the work starts inside 15 s. **Finding:** the field answers a lone
move quickly. The gate on the first five seconds is low because that is what is measured; the sitting up that holds a move
up the road happens between chases (section 1). Control: with nobody willing the
work never starts inside 15 s (0%).

## 5. No flicker, and allies do not chase allies

All eleven personas, four winds, five seeds each (220 races a set).

|                                                          | pinned 1 to 5 | fresh 41 to 45 |
| -------------------------------------------------------- | ------------: | -------------: |
| most entries into a job by one rider in a rolling minute |             6 |              6 |
| steps with an ally chasing or bridging for an ally       |             0 |              0 |

The gate is at most 6 and exactly 0. Controls (b4Proofs.test.ts): a rider who goes to work every nine
seconds is counted at seven in a minute and fails; a rider in a chase with an ally in the move is flagged.
The ally check reads the intent actually run each step against the move that step began with.

## 6. Finishable

Full lap times in seconds (min to max), ten seeds a cell, calm / prevailing / strong / northerly. Fresh seeds 41
to 50 are what the gate runs; pinned 1 to 10:

| persona                     | pinned                                | fresh                                 |
| --------------------------- | ------------------------------------- | ------------------------------------- |
| first-timer                 | 248-266 / 258-272 / 267-277 / 251-263 | 250-260 / 262-269 / 267-278 / 252-260 |
| casual                      | 244-255 / 253-264 / 264-283 / 244-253 | 245-249 / 256-262 / 265-272 / 249-263 |
| competent                   | 246-254 / 254-260 / 260-269 / 248-251 | 246-251 / 250-263 / 261-268 / 246-253 |
| expert                      | 240-253 / 253-257 / 261-270 / 245-250 | 244-253 / 253-259 / 262-268 / 244-251 |
| masher                      | 244-252 / 260-264 / 265-271 / 248-262 | 245-256 / 258-263 / 267-277 / 250-256 |
| cup-hunter                  | 249-253 / 259-261 / 266-268 / 251-254 | 249-257 / 259-264 / 265-269 / 251-255 |
| legal-rider                 | 247-256 / 261-266 / 268-273 / 251-258 | 244-256 / 262-265 / 269-273 / 253-260 |
| sly-line-crosser            | 246-255 / 261-265 / 268-272 / 252-256 | 246-257 / 262-265 / 269-273 / 254-260 |
| sit-in (own bound)          | 468-470 / 447-484 / 473-475 / 459-461 | 468-478 / 469-470 / 447-475 / 458-460 |
| shoulder-cutter (own bound) | 339-341 / 346-348 / 352-354 / 336-337 | 339-341 / 346-348 / 352-354 / 336-337 |

Gate: every legal persona inside 210 to 330 s. Sit-in and shoulder-cutter keep their own reported bounds:
sit-in under 500 s (it was held to 480 s on four seeds, and reaches 484 s over forty), shoulder-cutter under
360 s (336 to 354 s, marked and not tuned, as in B3). The control is the band itself failing the sit-in rider.

## 7. The player's ally (ruling 5)

The competent persona, a full lap, with the Metronome's block for the player on and off (when the Metronome
is sent to block for the player's move it rides instead), paired by seed, per wind (40 races a cell).
Win rate and mean place:

| wind       | pinned, competent on / off | fresh, competent on / off |
| ---------- | -------------------------- | ------------------------- |
| calm       | 38% 2.67 / 38% 2.75        | 10% 3.12 / 12% 3.08       |
| prevailing | 45% 2.52 / 48% 2.45        | 52% 2.12 / 50% 2.10       |
| strong     | 38% 2.48 / 38% 2.48        | 38% 2.52 / 35% 2.55       |
| northerly  | 8% 3.12 / 8% 3.12          | 20% 3.00 / 22% 2.95       |
| all four   | 32% 2.70 / 32% 2.70        | 30% 2.69 / 30% 2.67       |

The block is worth -0.6 points pinned and 0.0 fresh to the competent persona, and -0.6 / +3.1 points to the early attacker below. The gate is **no more than 10 points**,
pooled over the four winds (160 paired races); it holds on both sets, so the hold was not shortened. Per
wind the number moves with luck by up to 10 points on 40 races (the early attacker, fresh, calm: +12.5).

## 8. The dominant attack (ruling 24)

A lab persona that always lights three boosts and pushes at the taper, **from wherever it is** (the move a
player can make), against the competent persona as it rides; the same seeds and winds. Win rate and mean place:

| wind       | pinned: attacker | pinned: competent | fresh: attacker | fresh: competent |
| ---------- | ---------------- | ----------------- | --------------- | ---------------- |
| calm       | 32% 2.58         | 38% 2.67          | 30% 2.80        | 10% 3.12         |
| prevailing | 38% 2.23         | 45% 2.52          | 62% 1.75        | 52% 2.12         |
| strong     | 48% 2.10         | 38% 2.48          | 40% 2.35        | 38% 2.52         |
| northerly  | 18% 2.77         | 8% 3.12           | 22% 2.80        | 20% 3.00         |
| all four   | 34% 2.42         | 32% 2.70          | 39% 2.42        | 30% 2.69         |

The attacker wins **+1.9 points pinned and +8.8 points fresh** more often than the competent persona, pooled
(gate: no more than 15); it finishes about a quarter of a place better. Per wind the pinned numbers are
-7.5 to +10.0 and the fresh ones +2.5 to +20.0 (calm, 10% against 30%: 40 races a wind is noisy).

**Control, and a finding.** The same attack made after the lab puts the rider 6 m in front of the leader, which
no player can do (the move the survival studies use), wins **+54.4 points pinned and +58.1 fresh** more often:
dominant, and it fails the gate, so the gate can fail. That teleport is what made the first measurement
(attacker +54) look like a dominant strategy; from a player's own place the attack is not dominant. Raising
the share was therefore not needed and was not done; for the record, with the teleported attack the share
does not cure it either (pinned seeds, attacker minus competent: share 1.075 +54, 1.10 +51, 1.15 +47, 1.20 +36
points), and `GAME.hesitate.share` stays at 1.05. With a player's attack at 1.10 the margin is also +2.

## Screen look

On the built page (`?probe&attack=2300`, a check aid that makes the player's move at the taper: the rider is put
in front of the leader and lights its boosts): **CHASE ON · 1** (red) and **BLOCKING** (gold) and **BUNCH HESITATING**
were on the race panel in frozen frames, and **"METRONOME IS BLOCKING FOR YOU"** came up as a banner in live play
(seed 4). **MOVE HAS GONE** was not reachable: with six riders a move that holds three of them (the least that
can have a rider of each of the three pairs) already ends as the race, so the state cannot be shown. See the
commit message.

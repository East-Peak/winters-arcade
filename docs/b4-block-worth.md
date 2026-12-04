# B4: what the block is worth (ruling 20), recomputed after the review

Pairs from one state. For each seed, place and wind, the race is ridden with the lab's lone three-boost move
(as in `docs/b4-step0-measure.md`) until the game's move forms with the lab rider in it. That state is copied
into four arms, each ridden 30 s with the lab rider on the same simple controls (it holds its lane and pushes
while it can) and the move's gap to the field's bunch read at the end (0 if the move was caught or became the
race meanwhile):

- **ride**: the ally of the move (the Metronome, for the player's move) rides. **It now truly rides** (Astra
  review, finding 7): sent to block, it rides as it would with no job and hands itself back to riding in the same
  step, so its brain says `ride` and the lane-following, coming-through and braking helpers see a rider riding.
  Before, the baseline kept `brain.intent: 'block'`, which made it come through the field and brake differently
  from a rider riding: that flattered the block.
- **block**: the block as the game ships it.
- **position**: takes the front and the lane but never eases ("position without easing").
- **ease**: eases to the same floor wherever it is and never comes to the front ("easing without position").

Margin is the arm's mean gap less the ride arm's, over the pairs in which a move formed; "se" is the standard
error. Re-run with `npm run b4:measure -- block --wind <name> --from <first seed>`. Seeds 1 to 40 are the pinned
set, 41 to 80 the fresh one, four winds each.

| set and place                       | pairs | ride arm gap s | block margin s (se) | position margin |  ease margin | block better / worse |
| ----------------------------------- | ----: | -------------: | ------------------: | --------------: | -----------: | -------------------: |
| pinned flats                        |   140 |           1.44 |        +0.34 (0.10) |    -0.19 (0.09) | +1.17 (0.19) |              61 / 28 |
| pinned taper                        |   160 |           3.52 |        +0.19 (0.12) |    -0.51 (0.09) | +0.11 (0.11) |              76 / 73 |
| pinned pastKom                      |   150 |           2.23 |        +0.42 (0.14) |    -0.35 (0.11) | +0.62 (0.16) |              62 / 48 |
| pinned taper + past KOM             |   310 |           2.89 |        +0.31 (0.09) |    -0.43 (0.07) | +0.36 (0.10) |            138 / 121 |
| pinned all three                    |   450 |           2.44 |        +0.32 (0.07) |    -0.36 (0.06) | +0.61 (0.09) |            199 / 149 |
| pinned taper + past KOM, calm       |    75 |           2.64 |        +0.43 (0.16) |    -0.53 (0.13) | +0.35 (0.18) |              39 / 30 |
| pinned taper + past KOM, prevailing |    79 |           2.69 |        +0.40 (0.18) |    -0.51 (0.15) | +0.57 (0.19) |              40 / 32 |
| pinned taper + past KOM, strong     |    79 |           3.24 |        +0.35 (0.24) |    -0.29 (0.18) | +0.28 (0.22) |              31 / 33 |
| pinned taper + past KOM, northerly  |    77 |           3.00 |        +0.04 (0.14) |    -0.42 (0.09) | +0.24 (0.18) |              28 / 26 |
| fresh flats                         |   142 |           1.85 |        +0.25 (0.11) |    -0.35 (0.09) | +1.00 (0.19) |              64 / 38 |
| fresh taper                         |   160 |           3.65 |        +0.25 (0.11) |    -0.48 (0.09) | +0.21 (0.11) |              80 / 66 |
| fresh pastKom                       |   153 |           2.49 |        +0.21 (0.11) |    -0.62 (0.09) | +0.37 (0.16) |              65 / 48 |
| fresh taper + past KOM              |   313 |           3.08 |        +0.23 (0.08) |    -0.55 (0.06) | +0.29 (0.10) |            145 / 114 |
| fresh all three                     |   455 |           2.70 |        +0.24 (0.06) |    -0.49 (0.05) | +0.51 (0.09) |            209 / 152 |
| fresh taper + past KOM, calm        |    76 |           3.10 |        +0.32 (0.18) |    -0.72 (0.13) | +0.34 (0.23) |              40 / 30 |
| fresh taper + past KOM, prevailing  |    80 |           2.91 |        +0.35 (0.14) |    -0.46 (0.11) | +0.53 (0.16) |              40 / 25 |
| fresh taper + past KOM, strong      |    80 |           3.21 |        +0.07 (0.15) |    -0.61 (0.13) | +0.18 (0.18) |              35 / 29 |
| fresh taper + past KOM, northerly   |    77 |           3.12 |        +0.19 (0.15) |    -0.42 (0.12) | +0.10 (0.21) |              30 / 30 |

## Reading

- **With a baseline that truly rides, the block adds +0.31 s (se 0.09) on the pinned seeds and +0.23 s (se 0.08) on
  the fresh ones at the taper and past the KOM together** (all three places: +0.32 and +0.24 s). Before the fix it
  read +0.79 s and +0.87 s there (+0.66 s and +0.77 s over all three places). **That is under the half second
  ruling 20 sets, so by the ruling the block is not earning its place.** I did not tune it. The proof's bound was
  re-pinned to 0.15 s (under what is measured) so the gate does not claim the half second; it does not.
- The block still helps in more pairs than it hurts (pinned 199 / 149 over all three places, fresh 209 / 152), and
  the margin is more than two standard errors from nothing in both sets, but it is small: about 4 m over 30 s.
- Position without easing now **costs** the move about half a second (-0.43 s pinned, -0.55 s fresh at the two
  places): taking the front means pushing, and that spends the blocker's Legs for nothing the move can use.
  Easing without position adds +0.36 s and +0.29 s, as much as or more than the whole block.
- By wind the margin is +0.04 to +0.43 s (pinned) and +0.07 to +0.35 s (fresh): northerly pinned and strong fresh
  are close to nothing.

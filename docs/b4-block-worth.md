# B4: what the block is worth (ruling 20)

Pairs from one state. For each seed, place and wind, the race is ridden with the lab's lone
three-boost move (as in `docs/b4-step0-measure.md`) until the game's move forms with the lab rider in
it. That state is copied into four arms, each ridden 30 s with the lab rider on the same simple
controls (it holds its lane and pushes while it can) and the move's gap to the field's bunch read at
the end (0 if the move was caught or became the race meanwhile):

- **ride**: the ally of the move (the Metronome, for the player's move) simply rides. The baseline.
- **block**: the block as the game ships it.
- **position**: the control that takes the front and the lane but never eases ("position without easing").
- **ease**: the control that eases to the same floor wherever it is and never comes to the front
  ("easing without position").

Everything else is the same in all four arms (hesitation at 1.05, chase, bridge, allocation). Margin
is the arm's mean gap less the ride arm's, over the pairs in which a move formed; "se" is the
standard error of the block's margin; "better / worse" counts pairs. Re-run with
`npm run b4:measure -- block --wind <name>`.

| place   | wind       | formed of 40 | mean gap ride s | block margin s (se) | position margin | ease margin | block better / worse of pairs | mean block s |
| ------- | ---------- | -----------: | --------------: | ------------------: | --------------: | ----------: | ----------------------------: | -----------: |
| flats   | calm       |     31 of 40 |            0.93 |        +0.47 (0.22) |           -0.08 |       +0.74 |                        12 / 4 |         15.2 |
| flats   | prevailing |     31 of 40 |            0.91 |        +0.52 (0.25) |           +0.01 |       +0.72 |                        13 / 4 |         18.0 |
| flats   | strong     |     40 of 40 |            1.10 |        +0.21 (0.10) |           +0.01 |       +0.31 |                        17 / 5 |         21.5 |
| flats   | northerly  |     38 of 40 |            0.96 |        +0.30 (0.13) |           +0.01 |       +0.64 |                        11 / 5 |         19.8 |
| flats   | all        |   140 of 160 |            0.98 |        +0.36 (0.09) |           -0.01 |       +0.59 |                       53 / 18 |         18.9 |
| taper   | calm       |     40 of 40 |            2.37 |        +0.41 (0.23) |           -0.27 |       +0.44 |                       22 / 12 |         22.5 |
| taper   | prevailing |     40 of 40 |            2.45 |        +0.91 (0.28) |           +0.40 |       +1.07 |                       28 / 11 |         19.3 |
| taper   | strong     |     40 of 40 |            3.18 |        +0.66 (0.22) |           -0.00 |       +0.06 |                       23 / 15 |         25.5 |
| taper   | northerly  |     40 of 40 |            2.95 |        +0.37 (0.18) |           -0.01 |       +0.12 |                       21 / 11 |         25.4 |
| taper   | all        |   160 of 160 |            2.74 |        +0.59 (0.11) |           +0.03 |       +0.42 |                       94 / 49 |         23.2 |
| pastKom | calm       |     35 of 40 |            1.78 |        +1.11 (0.28) |           +0.07 |       +1.46 |                        23 / 6 |         22.0 |
| pastKom | prevailing |     39 of 40 |            1.51 |        +1.10 (0.33) |           +0.08 |       +1.18 |                        23 / 7 |         20.9 |
| pastKom | strong     |     39 of 40 |            2.14 |        +1.31 (0.40) |           +0.15 |       +1.41 |                        21 / 6 |         23.4 |
| pastKom | northerly  |     39 of 40 |            2.19 |        +0.50 (0.21) |           +0.00 |       +1.08 |                        16 / 7 |         20.2 |
| pastKom | all        |   152 of 160 |            1.91 |        +1.00 (0.16) |           +0.08 |       +1.28 |                       83 / 26 |         21.6 |
| all     | calm       |   106 of 120 |            1.75 |        +0.66 (0.14) |           -0.10 |       +0.86 |                       57 / 22 |         20.2 |
| all     | prevailing |   110 of 120 |            1.68 |        +0.87 (0.17) |           +0.18 |       +1.01 |                       64 / 22 |         19.5 |
| all     | strong     |   119 of 120 |            2.14 |        +0.72 (0.16) |           +0.05 |       +0.59 |                       61 / 26 |         23.5 |
| all     | northerly  |   117 of 120 |            2.05 |        +0.39 (0.10) |           +0.00 |       +0.61 |                       48 / 23 |         21.8 |
| all     | all        |   452 of 480 |            1.91 |        +0.66 (0.07) |           +0.03 |       +0.76 |                      230 / 93 |         21.3 |

## Reading

- **The block adds 0.66 s (se 0.07) to the move's gap after 30 s, over all 452 pairs.** That is over
  the half-second the ruling asks for, so it earns its place as measured, and it is not tuned. By
  place: 0.36 s on the flats, 0.59 s at the taper, 1.00 s past the KOM; by wind 0.39 to 0.87 s. In
  230 pairs the block helped, in 93 it hurt (a blocker's approach pushes and spends Legs; passed
  early it gives way).
- **The whole of it is the easing.** Position without easing adds nothing (+0.03 s). Easing without
  position adds 0.76 s, more than the whole block. Taking the front costs the blocker something and
  buys nothing the easing does not already, as measured here. If the block should cost the chasers
  (they must come round something), it does not yet: a chaser gets round a rider holding 85% of the
  field's pace in a few seconds. The gap it adds is the bunch that does not work being held back.
- The margins are mean seconds over 30 s of racing; one second of gap is about 15 m.

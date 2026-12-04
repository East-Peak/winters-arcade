# B4 hesitation sweep (ruling 18)

While a move is live and nobody is chasing or bridging, the field's front rider eases (the player's
own control, never a speed ceiling) whenever it is faster than `GAME.hesitate.share` of the pace the
field would ride in clear air (`fieldPace`: the free speed of the field's riders at that place, no
draft). Never inside the last 600 m, and only on a course with tactics. The sweep: the lone
three-boost move of step 0, 40 seeds a cell, calm and the three winds, at each share; "away" counts
races in which the move stayed away to the line. Re-run with
`npm run b4:measure -- move --wind <name> --willing set|zero|all --share <value>`.

## Result

**Chosen: 1.05.** The asked-for range, 85% to 100%, does not do it: at 100% hand-set survival is
already 78% at the taper (and 94% at 90%), because a bunch rides above clear-air pace in each
other's wake, so even "100% of free pace" sits the front rider well below what the bunch was doing.
The share has to be above 1 to ease the front rider only a little. At 1.05, hand-set survival over
the four winds is 5% on the flats (an attack in the first kilometer fails), 58% at the taper and
32% past the KOM: inside 10% to 70% at both. At 1.10 past the KOM falls to 8%, under the band; at 1.0
the taper is 78%, over it. 1.05 is the highest value in the sweep that holds both places in the band
(the higher the share, the less the front rider is slowed).

With everyone willing at 1.05 the field still catches the move 36% of races at the taper (64% stay
away) and 73% past the KOM (27% stay away): a chase can win. With nobody willing it never does at
the taper (100% away).

Per-place tables follow (all eight shares; each cell is races in which the move stayed away).

### flats

| share | arm              |     calm | prevailing |   strong | northerly |         all four |
| ----- | ---------------- | -------: | ---------: | -------: | --------: | ---------------: |
| 1.2   | hand-set         |  0 of 40 |    0 of 40 |  0 of 40 |   0 of 40 |    0 of 160 (0%) |
| 1.2   | nobody willing   |  1 of 40 |    1 of 40 |  3 of 40 |   6 of 40 |   11 of 160 (7%) |
| 1.2   | everyone willing |  0 of 40 |    0 of 40 |  0 of 40 |   0 of 40 |    0 of 160 (0%) |
| 1.15  | hand-set         |  0 of 40 |    0 of 40 |  0 of 40 |   0 of 40 |    0 of 160 (0%) |
| 1.15  | nobody willing   |  2 of 40 |    1 of 40 |  4 of 40 |  27 of 40 |  34 of 160 (21%) |
| 1.15  | everyone willing |  0 of 40 |    0 of 40 |  0 of 40 |   0 of 40 |    0 of 160 (0%) |
| 1.1   | hand-set         |  0 of 40 |    0 of 40 |  0 of 40 |   1 of 40 |    1 of 160 (1%) |
| 1.1   | nobody willing   | 17 of 40 |    4 of 40 | 22 of 40 |  34 of 40 |  77 of 160 (48%) |
| 1.1   | everyone willing |  0 of 40 |    0 of 40 |  0 of 40 |   1 of 40 |    1 of 160 (1%) |
| 1.05  | hand-set         |  2 of 40 |    0 of 40 |  0 of 40 |   6 of 40 |    8 of 160 (5%) |
| 1.05  | nobody willing   | 23 of 40 |   14 of 40 | 37 of 40 |  34 of 40 | 108 of 160 (68%) |
| 1.05  | everyone willing |  0 of 40 |    0 of 40 |  0 of 40 |  11 of 40 |   11 of 160 (7%) |
| 1     | hand-set         |  3 of 40 |    1 of 40 |  5 of 40 |  19 of 40 |  28 of 160 (18%) |
| 1     | nobody willing   | 23 of 40 |   15 of 40 | 38 of 40 |  34 of 40 | 110 of 160 (69%) |
| 1     | everyone willing |  2 of 40 |    0 of 40 |  1 of 40 |  16 of 40 |  19 of 160 (12%) |
| 0.95  | hand-set         |  5 of 40 |    3 of 40 | 13 of 40 |  22 of 40 |  43 of 160 (27%) |
| 0.95  | nobody willing   | 23 of 40 |   15 of 40 | 38 of 40 |  34 of 40 | 110 of 160 (69%) |
| 0.95  | everyone willing |  6 of 40 |    3 of 40 |  9 of 40 |  24 of 40 |  42 of 160 (26%) |
| 0.9   | hand-set         | 12 of 40 |   11 of 40 | 20 of 40 |  23 of 40 |  66 of 160 (41%) |
| 0.9   | nobody willing   | 23 of 40 |   15 of 40 | 38 of 40 |  34 of 40 | 110 of 160 (69%) |
| 0.9   | everyone willing |  7 of 40 |    7 of 40 | 22 of 40 |  24 of 40 |  60 of 160 (38%) |
| 0.85  | hand-set         | 12 of 40 |   11 of 40 | 24 of 40 |  23 of 40 |  70 of 160 (44%) |
| 0.85  | nobody willing   | 23 of 40 |   15 of 40 | 38 of 40 |  34 of 40 | 110 of 160 (69%) |
| 0.85  | everyone willing | 10 of 40 |    6 of 40 | 20 of 40 |  25 of 40 |  61 of 160 (38%) |

### taper

| share | arm              |     calm | prevailing |   strong | northerly |          all four |
| ----- | ---------------- | -------: | ---------: | -------: | --------: | ----------------: |
| 1.2   | hand-set         |  2 of 40 |    1 of 40 |  2 of 40 |   4 of 40 |     9 of 160 (6%) |
| 1.2   | nobody willing   | 33 of 40 |   39 of 40 | 40 of 40 |  39 of 40 |  151 of 160 (94%) |
| 1.2   | everyone willing |  5 of 40 |    0 of 40 |  0 of 40 |   6 of 40 |    11 of 160 (7%) |
| 1.15  | hand-set         |  9 of 40 |    2 of 40 |  4 of 40 |  14 of 40 |   29 of 160 (18%) |
| 1.15  | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 1.15  | everyone willing |  5 of 40 |    1 of 40 |  2 of 40 |  12 of 40 |   20 of 160 (12%) |
| 1.1   | hand-set         | 13 of 40 |   11 of 40 | 10 of 40 |  23 of 40 |   57 of 160 (36%) |
| 1.1   | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 1.1   | everyone willing | 20 of 40 |   10 of 40 |  6 of 40 |  20 of 40 |   56 of 160 (35%) |
| 1.05  | hand-set         | 25 of 40 |   19 of 40 | 23 of 40 |  26 of 40 |   93 of 160 (58%) |
| 1.05  | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 1.05  | everyone willing | 37 of 40 |   16 of 40 | 17 of 40 |  32 of 40 |  102 of 160 (64%) |
| 1     | hand-set         | 32 of 40 |   29 of 40 | 30 of 40 |  34 of 40 |  125 of 160 (78%) |
| 1     | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 1     | everyone willing | 38 of 40 |   31 of 40 | 30 of 40 |  35 of 40 |  134 of 160 (84%) |
| 0.95  | hand-set         | 33 of 40 |   31 of 40 | 33 of 40 |  37 of 40 |  134 of 160 (84%) |
| 0.95  | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 0.95  | everyone willing | 35 of 40 |   33 of 40 | 32 of 40 |  36 of 40 |  136 of 160 (85%) |
| 0.9   | hand-set         | 36 of 40 |   38 of 40 | 38 of 40 |  38 of 40 |  150 of 160 (94%) |
| 0.9   | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 0.9   | everyone willing | 37 of 40 |   34 of 40 | 37 of 40 |  36 of 40 |  144 of 160 (90%) |
| 0.85  | hand-set         | 37 of 40 |   35 of 40 | 35 of 40 |  38 of 40 |  145 of 160 (91%) |
| 0.85  | nobody willing   | 40 of 40 |   40 of 40 | 40 of 40 |  40 of 40 | 160 of 160 (100%) |
| 0.85  | everyone willing | 38 of 40 |   34 of 40 | 37 of 40 |  39 of 40 |  148 of 160 (92%) |

### pastKom

| share | arm              |     calm | prevailing |   strong | northerly |         all four |
| ----- | ---------------- | -------: | ---------: | -------: | --------: | ---------------: |
| 1.2   | hand-set         |  0 of 40 |    1 of 40 |  4 of 40 |   0 of 40 |    5 of 160 (3%) |
| 1.2   | nobody willing   | 11 of 40 |   13 of 40 | 17 of 40 |  31 of 40 |  72 of 160 (45%) |
| 1.2   | everyone willing |  0 of 40 |    2 of 40 |  2 of 40 |   0 of 40 |    4 of 160 (2%) |
| 1.15  | hand-set         |  0 of 40 |    3 of 40 |  5 of 40 |   0 of 40 |    8 of 160 (5%) |
| 1.15  | nobody willing   | 25 of 40 |   22 of 40 | 20 of 40 |  38 of 40 | 105 of 160 (66%) |
| 1.15  | everyone willing |  0 of 40 |    2 of 40 |  2 of 40 |   1 of 40 |    5 of 160 (3%) |
| 1.1   | hand-set         |  0 of 40 |    7 of 40 |  4 of 40 |   1 of 40 |   12 of 160 (8%) |
| 1.1   | nobody willing   | 30 of 40 |   32 of 40 | 32 of 40 |  38 of 40 | 132 of 160 (82%) |
| 1.1   | everyone willing |  0 of 40 |    8 of 40 |  4 of 40 |   3 of 40 |   15 of 160 (9%) |
| 1.05  | hand-set         |  4 of 40 |   18 of 40 | 13 of 40 |  16 of 40 |  51 of 160 (32%) |
| 1.05  | nobody willing   | 33 of 40 |   35 of 40 | 35 of 40 |  38 of 40 | 141 of 160 (88%) |
| 1.05  | everyone willing |  7 of 40 |   14 of 40 | 11 of 40 |  11 of 40 |  43 of 160 (27%) |
| 1     | hand-set         | 15 of 40 |   30 of 40 | 23 of 40 |  23 of 40 |  91 of 160 (57%) |
| 1     | nobody willing   | 32 of 40 |   35 of 40 | 35 of 40 |  37 of 40 | 139 of 160 (87%) |
| 1     | everyone willing | 16 of 40 |   24 of 40 | 21 of 40 |  23 of 40 |  84 of 160 (52%) |
| 0.95  | hand-set         | 22 of 40 |   34 of 40 | 31 of 40 |  27 of 40 | 114 of 160 (71%) |
| 0.95  | nobody willing   | 32 of 40 |   35 of 40 | 35 of 40 |  37 of 40 | 139 of 160 (87%) |
| 0.95  | everyone willing | 22 of 40 |   32 of 40 | 25 of 40 |  26 of 40 | 105 of 160 (66%) |
| 0.9   | hand-set         | 25 of 40 |   34 of 40 | 31 of 40 |  28 of 40 | 118 of 160 (74%) |
| 0.9   | nobody willing   | 32 of 40 |   35 of 40 | 35 of 40 |  37 of 40 | 139 of 160 (87%) |
| 0.9   | everyone willing | 22 of 40 |   31 of 40 | 31 of 40 |  25 of 40 | 109 of 160 (68%) |
| 0.85  | hand-set         | 26 of 40 |   36 of 40 | 32 of 40 |  29 of 40 | 123 of 160 (77%) |
| 0.85  | nobody willing   | 32 of 40 |   35 of 40 | 35 of 40 |  38 of 40 | 140 of 160 (88%) |
| 0.85  | everyone willing | 22 of 40 |   34 of 40 | 33 of 40 |  26 of 40 | 115 of 160 (72%) |

## At the chosen value (1.05): the legal personas, six seeds each, every wind

Lap times in seconds, mean place, chases / bridges / blocks per race, and the most entries by one
rider in a rolling minute (the gate is 6).

```
first-timer      calm       time 248-266 mean 256 place 5.7 chase 2.0 bridge 0.2 block 0.8 maxPerMin 4
first-timer      prevailing time 258-272 mean 266 place 5.7 chase 5.3 bridge 0.5 block 2.3 maxPerMin 6
first-timer      strong     time 267-277 mean 272 place 5.7 chase 1.8 bridge 0.2 block 1.2 maxPerMin 5
first-timer      northerly  time 254-263 mean 257 place 5.3 chase 4.8 bridge 0.2 block 3.8 maxPerMin 6
casual           calm       time 244-255 mean 249 place 4.3 chase 2.3 bridge 0.0 block 1.5 maxPerMin 5
casual           prevailing time 253-264 mean 259 place 4.5 chase 2.0 bridge 2.3 block 2.3 maxPerMin 5
casual           strong     time 264-283 mean 270 place 5.5 chase 2.3 bridge 0.0 block 2.3 maxPerMin 6
casual           northerly  time 244-252 mean 250 place 5.2 chase 3.0 bridge 0.2 block 1.5 maxPerMin 5
competent        calm       time 246-252 mean 249 place 3.0 chase 4.2 bridge 0.0 block 2.0 maxPerMin 5
competent        prevailing time 254-260 mean 257 place 3.2 chase 2.5 bridge 0.8 block 1.3 maxPerMin 4
competent        strong     time 260-268 mean 263 place 1.5 chase 4.7 bridge 0.7 block 3.2 maxPerMin 6
competent        northerly  time 249-251 mean 249 place 3.2 chase 9.0 bridge 0.5 block 3.5 maxPerMin 6
expert           calm       time 240-253 mean 246 place 1.8 chase 4.5 bridge 0.7 block 3.2 maxPerMin 6
expert           prevailing time 254-257 mean 256 place 2.0 chase 4.3 bridge 1.7 block 3.0 maxPerMin 5
expert           strong     time 261-269 mean 265 place 1.8 chase 5.7 bridge 0.8 block 4.2 maxPerMin 6
expert           northerly  time 245-250 mean 248 place 2.7 chase 2.3 bridge 0.7 block 1.2 maxPerMin 4
sit-in           calm       time 468-470 mean 469 place 6.0 chase 1.5 bridge 0.0 block 1.0 maxPerMin 4
sit-in           prevailing time 447-471 mean 466 place 6.0 chase 3.7 bridge 1.2 block 2.0 maxPerMin 5
sit-in           strong     time 473-475 mean 474 place 6.0 chase 1.2 bridge 0.0 block 0.3 maxPerMin 1
sit-in           northerly  time 459-461 mean 460 place 6.0 chase 3.3 bridge 0.2 block 1.7 maxPerMin 5
masher           calm       time 244-252 mean 249 place 5.7 chase 2.8 bridge 0.0 block 1.2 maxPerMin 3
masher           prevailing time 260-262 mean 261 place 5.7 chase 1.2 bridge 0.2 block 0.3 maxPerMin 3
masher           strong     time 268-270 mean 269 place 6.0 chase 0.2 bridge 0.0 block 0.3 maxPerMin 1
masher           northerly  time 251-255 mean 252 place 5.7 chase 2.2 bridge 0.0 block 1.3 maxPerMin 5
shoulder-cutter  calm       time 339-341 mean 340 place 6.0 chase 4.0 bridge 0.0 block 2.3 maxPerMin 6
shoulder-cutter  prevailing time 346-348 mean 347 place 6.0 chase 4.2 bridge 1.3 block 3.2 maxPerMin 6
shoulder-cutter  strong     time 352-354 mean 353 place 6.0 chase 0.5 bridge 0.0 block 0.2 maxPerMin 1
shoulder-cutter  northerly  time 336-337 mean 337 place 6.0 chase 3.0 bridge 0.2 block 1.3 maxPerMin 5
legal-rider      calm       time 253-256 mean 254 place 6.0 chase 4.7 bridge 0.0 block 0.7 maxPerMin 5
legal-rider      prevailing time 261-266 mean 264 place 5.8 chase 2.0 bridge 0.2 block 1.3 maxPerMin 5
legal-rider      strong     time 268-272 mean 270 place 6.0 chase 0.3 bridge 0.0 block 0.0 maxPerMin 1
legal-rider      northerly  time 254-258 mean 255 place 5.7 chase 4.0 bridge 0.2 block 2.7 maxPerMin 5
```

Lap times are within a few seconds of what they were before hesitation (step 5). The two personas
outside 3.5 to 5.5 minutes are the known exceptions (shoulder-cutter, sit-in).

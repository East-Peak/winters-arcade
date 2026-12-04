# B4 step 5: does a move survive a bunch that chases, bridges and blocks?

Measured on `winters` after step 5 (chase, bridge and block in; the catch-up help narrowed; a field that does not push or come through while it hesitates), the same move and the same 40 seeds per cell as `docs/b4-step3-survival.md`. Re-run with `npm run b4:measure -- move --wind <name> --willing set|zero|all`. No band is gated yet.

Columns: outcomes as in step 0 (a move that never formed is "no move"); "s to catch" is the mean
for those caught; "chase entries" and "chase s" are, per race, the times a rider went to work and
the rider-seconds spent working from the move to the lab rider's finish; "max/min" is the most
entries one rider made in a rolling minute, in any race of the cell (the flicker count; the gate is
6); "no job in 5 s" is the share of races in which nobody was given a job in the first five
seconds of the move's life, "job in 15 s" the share in which somebody was by fifteen.

## (a) Willingness as hand-set

| place   | wind       | no move | caught | stayed away |   n | away % | s to catch | chases | bridges | blocks | work s | max/min | no job in 5 s % | job in 15 s % |
| ------- | ---------- | ------: | -----: | ----------: | --: | -----: | ---------: | -----: | ------: | -----: | -----: | ------: | --------------: | ------------: |
| flats   | calm       |      21 |     19 |           0 |  40 |      0 |         27 |    5.0 |     1.8 |    3.1 |   63.3 |       6 |              98 |            60 |
| flats   | prevailing |      30 |     10 |           0 |  40 |      0 |         28 |    4.2 |     1.7 |    3.4 |   62.3 |       5 |              98 |            58 |
| flats   | strong     |       3 |     37 |           0 |  40 |      0 |         27 |    5.0 |     2.1 |    3.7 |   74.3 |       6 |              92 |            95 |
| flats   | northerly  |      18 |     22 |           0 |  40 |      0 |         40 |    4.6 |     2.2 |    2.8 |   73.5 |       6 |             100 |            85 |
| taper   | calm       |       0 |     40 |           0 |  40 |      0 |         41 |    3.7 |     2.3 |    2.2 |   73.1 |       6 |              90 |           100 |
| taper   | prevailing |       0 |     40 |           0 |  40 |      0 |         45 |    3.7 |     2.3 |    2.7 |   66.8 |       6 |              90 |           100 |
| taper   | strong     |       0 |     40 |           0 |  40 |      0 |         47 |    4.0 |     2.4 |    2.5 |   74.4 |       5 |              80 |           100 |
| taper   | northerly  |       0 |     40 |           0 |  40 |      0 |         45 |    4.5 |     2.1 |    2.7 |   81.9 |       5 |              85 |           100 |
| pastKom | calm       |      20 |     20 |           0 |  40 |      0 |         37 |    4.8 |     1.1 |    2.0 |   61.0 |       5 |              88 |            82 |
| pastKom | prevailing |       6 |     33 |           1 |  40 |      2 |         42 |    4.9 |     1.7 |    2.6 |   65.0 |       5 |              82 |            98 |
| pastKom | strong     |       5 |     32 |           3 |  40 |      8 |         42 |    5.0 |     1.5 |    2.2 |   60.8 |       5 |              70 |            95 |
| pastKom | northerly  |      21 |     19 |           0 |  40 |      0 |         40 |    5.0 |     1.1 |    1.9 |   66.8 |       5 |              82 |            92 |

## (b) Willingness zero for every rider (nobody works)

| place   | wind       | no move | caught | stayed away |   n | away % | s to catch | chases | bridges | blocks | work s | max/min | no job in 5 s % | job in 15 s % |
| ------- | ---------- | ------: | -----: | ----------: | --: | -----: | ---------: | -----: | ------: | -----: | -----: | ------: | --------------: | ------------: |
| flats   | calm       |      21 |     19 |           0 |  40 |      0 |         53 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| flats   | prevailing |      30 |     10 |           0 |  40 |      0 |         54 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| flats   | strong     |       3 |     37 |           0 |  40 |      0 |         54 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| flats   | northerly  |      13 |     27 |           0 |  40 |      0 |         67 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| taper   | calm       |       0 |     40 |           0 |  40 |      0 |         74 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| taper   | prevailing |       0 |     38 |           2 |  40 |      5 |         70 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| taper   | strong     |       0 |     36 |           4 |  40 |     10 |         78 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| taper   | northerly  |       0 |     40 |           0 |  40 |      0 |         73 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| pastKom | calm       |       8 |     28 |           4 |  40 |     10 |         58 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| pastKom | prevailing |       1 |     26 |          13 |  40 |     32 |         65 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| pastKom | strong     |       2 |     20 |          18 |  40 |     45 |         68 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |
| pastKom | northerly  |       8 |     30 |           2 |  40 |      5 |         61 |    0.0 |     0.0 |    0.0 |    0.0 |       0 |             100 |             0 |

## (c) Everyone willing (willingness 1)

| place   | wind       | no move | caught | stayed away |   n | away % | s to catch | chases | bridges | blocks | work s | max/min | no job in 5 s % | job in 15 s % |
| ------- | ---------- | ------: | -----: | ----------: | --: | -----: | ---------: | -----: | ------: | -----: | -----: | ------: | --------------: | ------------: |
| flats   | calm       |      21 |     19 |           0 |  40 |      0 |         27 |    4.6 |     1.9 |    2.6 |   60.5 |       6 |              98 |            60 |
| flats   | prevailing |      31 |      9 |           0 |  40 |      0 |         25 |    4.0 |     2.5 |    2.9 |   65.8 |       6 |              98 |            60 |
| flats   | strong     |       4 |     36 |           0 |  40 |      0 |         26 |    5.6 |     1.8 |    3.8 |   73.7 |       6 |              92 |            95 |
| flats   | northerly  |      18 |     22 |           0 |  40 |      0 |         40 |    5.4 |     2.4 |    2.9 |   78.1 |       6 |             100 |            85 |
| taper   | calm       |       0 |     40 |           0 |  40 |      0 |         44 |    4.6 |     2.3 |    2.5 |   76.5 |       6 |              90 |           100 |
| taper   | prevailing |       0 |     40 |           0 |  40 |      0 |         43 |    5.2 |     2.8 |    3.4 |   80.3 |       6 |              90 |           100 |
| taper   | strong     |       0 |     40 |           0 |  40 |      0 |         45 |    4.1 |     2.6 |    2.5 |   77.2 |       6 |              75 |           100 |
| taper   | northerly  |       0 |     40 |           0 |  40 |      0 |         45 |    3.8 |     2.1 |    1.8 |   68.7 |       5 |              85 |           100 |
| pastKom | calm       |      21 |     19 |           0 |  40 |      0 |         36 |    5.6 |     0.9 |    2.1 |   61.6 |       5 |              88 |            85 |
| pastKom | prevailing |       8 |     31 |           1 |  40 |      2 |         44 |    5.5 |     1.8 |    2.4 |   65.4 |       5 |              80 |            95 |
| pastKom | strong     |       7 |     31 |           2 |  40 |      5 |         35 |    5.0 |     1.4 |    2.3 |   59.2 |       6 |              65 |            95 |
| pastKom | northerly  |      21 |     19 |           0 |  40 |      0 |         38 |    6.4 |     1.1 |    1.9 |   71.2 |       6 |              82 |            92 |

## Reading

- Chase, bridge and block are all in. Blocks are sent only while someone is working to bring the
  move back, so with nobody willing (b) there is nothing to block and the numbers are the same as
  in step 3's table (b): hesitation alone, no help across the gap, nobody coming through.
- Against that, the hand-set field (a) and the field of volunteers (c) catch moves at the flats and
  the taper every time (0 stayed away in 320 races each); past the KOM 2 to 8% stay away in the
  winds (a) and 0 to 5% (c), against 5 to 45% when nobody works (b).
- (a) and (c) are almost the same again: two chasers at most, one blocker at most.
- Per race a hand-set field makes about 4 to 5 chases, 1 to 2 bridges and 2 to 4 blocks, and
  spends 60 to 80 rider-seconds at work. No rider enters a job more than 6 times in any minute in
  any cell: the spacing rule (ten seconds from the last entry) sets that bound.
- The blocks do slow the bunch: two of the thirty-two B3 "dropped 3 s just past the KOM" races now
  regain the bunch with no drafting and no boost (see the commit message of step 5).

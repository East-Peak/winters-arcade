# B4 step 3: does a move survive a bunch that works, hesitates, or all goes?

Measured on `winters` after step 3 (the field's jobs once a second, `chase`, the catch-up help narrowed across the gap to a live move, and a field that does not push or come through while it hesitates). The move is the pinned three-boost attack of step 0 (`docs/b4-step0-measure.md`); 40 seeds a cell; calm and the three winds. Re-run with `npm run b4:measure -- move --wind <name> --willing set|zero|all`. No band is gated yet.

Columns: outcomes as in step 0 (a move that never formed is "no move"); "s to catch" is the mean
for those caught; "chase entries" and "chase s" are, per race, the times a rider went to work and
the rider-seconds spent working from the move to the lab rider's finish; "max/min" is the most
entries one rider made in a rolling minute, in any race of the cell (the flicker count; the gate is
6); "no job in 5 s" is the share of races in which nobody was given a job in the first five
seconds of the move's life, "job in 15 s" the share in which somebody was by fifteen.

## (a) Willingness as hand-set

| place   | wind       | no move | caught | stayed away |   n | away % | s to catch | chase entries | chase s | max/min | no job in 5 s % | job in 15 s % |
| ------- | ---------- | ------: | -----: | ----------: | --: | -----: | ---------: | ------------: | ------: | ------: | --------------: | ------------: |
| flats   | calm       |      21 |     19 |           0 |  40 |      0 |         33 |           4.6 |    26.1 |       5 |              98 |            58 |
| flats   | prevailing |      30 |     10 |           0 |  40 |      0 |         25 |           4.8 |    25.7 |       6 |             100 |            42 |
| flats   | strong     |       3 |     37 |           0 |  40 |      0 |         31 |           5.2 |    30.4 |       6 |              92 |            95 |
| flats   | northerly  |      17 |     23 |           0 |  40 |      0 |         50 |           5.2 |    26.9 |       6 |             100 |            85 |
| taper   | calm       |       0 |     40 |           0 |  40 |      0 |         51 |           5.2 |    31.9 |       4 |              90 |           100 |
| taper   | prevailing |       0 |     40 |           0 |  40 |      0 |         51 |           5.0 |    30.5 |       5 |              92 |           100 |
| taper   | strong     |       0 |     40 |           0 |  40 |      0 |         57 |           6.2 |    33.8 |       5 |              80 |           100 |
| taper   | northerly  |       0 |     40 |           0 |  40 |      0 |         49 |           5.3 |    31.7 |       4 |              90 |           100 |
| pastKom | calm       |      19 |     21 |           0 |  40 |      0 |         39 |           4.5 |    23.6 |       5 |              90 |            82 |
| pastKom | prevailing |       2 |     37 |           1 |  40 |      2 |         42 |           4.9 |    24.7 |       6 |              85 |            98 |
| pastKom | strong     |       4 |     34 |           2 |  40 |      5 |         44 |           5.3 |    26.6 |       5 |              70 |            92 |
| pastKom | northerly  |      13 |     27 |           0 |  40 |      0 |         40 |           5.5 |    29.4 |       5 |              88 |            90 |

## (b) Willingness zero for every rider (nobody works)

| place   | wind       | no move | caught | stayed away |   n | away % | s to catch | chase entries | chase s | max/min | no job in 5 s % | job in 15 s % |
| ------- | ---------- | ------: | -----: | ----------: | --: | -----: | ---------: | ------------: | ------: | ------: | --------------: | ------------: |
| flats   | calm       |      21 |     19 |           0 |  40 |      0 |         53 |           0.0 |     0.0 |       0 |             100 |             0 |
| flats   | prevailing |      30 |     10 |           0 |  40 |      0 |         54 |           0.0 |     0.0 |       0 |             100 |             0 |
| flats   | strong     |       3 |     37 |           0 |  40 |      0 |         54 |           0.0 |     0.0 |       0 |             100 |             0 |
| flats   | northerly  |      13 |     27 |           0 |  40 |      0 |         67 |           0.0 |     0.0 |       0 |             100 |             0 |
| taper   | calm       |       0 |     40 |           0 |  40 |      0 |         74 |           0.0 |     0.0 |       0 |             100 |             0 |
| taper   | prevailing |       0 |     38 |           2 |  40 |      5 |         70 |           0.0 |     0.0 |       0 |             100 |             0 |
| taper   | strong     |       0 |     36 |           4 |  40 |     10 |         78 |           0.0 |     0.0 |       0 |             100 |             0 |
| taper   | northerly  |       0 |     40 |           0 |  40 |      0 |         73 |           0.0 |     0.0 |       0 |             100 |             0 |
| pastKom | calm       |       8 |     28 |           4 |  40 |     10 |         58 |           0.0 |     0.0 |       0 |             100 |             0 |
| pastKom | prevailing |       1 |     26 |          13 |  40 |     32 |         65 |           0.0 |     0.0 |       0 |             100 |             0 |
| pastKom | strong     |       2 |     20 |          18 |  40 |     45 |         68 |           0.0 |     0.0 |       0 |             100 |             0 |
| pastKom | northerly  |       8 |     30 |           2 |  40 |      5 |         61 |           0.0 |     0.0 |       0 |             100 |             0 |

## (c) Everyone willing (willingness 1)

| place   | wind       | no move | caught | stayed away |   n | away % | s to catch | chase entries | chase s | max/min | no job in 5 s % | job in 15 s % |
| ------- | ---------- | ------: | -----: | ----------: | --: | -----: | ---------: | ------------: | ------: | ------: | --------------: | ------------: |
| flats   | calm       |      21 |     19 |           0 |  40 |      0 |         33 |           5.3 |    27.8 |       7 |              98 |            60 |
| flats   | prevailing |      31 |      9 |           0 |  40 |      0 |         27 |           4.8 |    26.1 |       6 |              98 |            60 |
| flats   | strong     |       3 |     37 |           0 |  40 |      0 |         31 |           5.9 |    33.9 |       6 |              92 |            95 |
| flats   | northerly  |      17 |     23 |           0 |  40 |      0 |         49 |           5.8 |    30.1 |       6 |             100 |            85 |
| taper   | calm       |       0 |     40 |           0 |  40 |      0 |         49 |           5.2 |    31.7 |       4 |              90 |           100 |
| taper   | prevailing |       0 |     40 |           0 |  40 |      0 |         51 |           5.6 |    33.0 |       4 |              90 |           100 |
| taper   | strong     |       0 |     40 |           0 |  40 |      0 |         57 |           7.5 |    39.9 |       5 |              78 |           100 |
| taper   | northerly  |       0 |     40 |           0 |  40 |      0 |         50 |           5.7 |    33.9 |       4 |              88 |           100 |
| pastKom | calm       |      19 |     21 |           0 |  40 |      0 |         41 |           5.0 |    25.1 |       5 |              90 |            85 |
| pastKom | prevailing |       3 |     37 |           0 |  40 |      0 |         43 |           5.8 |    27.4 |       6 |              78 |            98 |
| pastKom | strong     |       4 |     34 |           2 |  40 |      5 |         44 |           5.8 |    28.4 |       6 |              68 |            95 |
| pastKom | northerly  |      19 |     21 |           0 |  40 |      0 |         40 |           6.7 |    32.3 |       5 |              85 |            92 |

## Reading

- With nobody working (b) the move is still caught at the flats and the taper (0 to 10% stay
  away), only later (53 to 78 s against 25 to 57 s when the field works). The lone rider is
  slower than the bunch once the three boosts are spent, so catching needs no help.
- Past the KOM a move stays away in 5 to 45% of races when nobody works (b), and in 0 to 5% when the field works (a, c).
- (a) and (c) differ very little: at most two riders chase at once, whoever is willing, so a
  field of volunteers does not chase harder than the hand-set one.
- The flicker count is at most 6 entries by one rider in a minute in every cell: the gate is not
  broken but it is touched (6) in several cells.

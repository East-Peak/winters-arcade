# Report card: Patterson Pass Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Patterson Pass Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 6310 | 6000 |
| Lap length, real metres | 39243 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 4:12 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 22.8 % | 9.5 % |
| Climbing, real metres | 651.8 | 427.2 |
| Longest stretch with no decision, game metres | 600 | 1300 |
| Steepest game grade | 14.9 % | 16.0 % |
| Longest gap lies between | Cup 2 and Cup 3 | KOM and Prime valley |

## Flags

- Sector Start and Patterson Pass Road sits at the minimum (100 m) for 804 real m of road.
- Sector Midway Road south sits at the minimum (100 m) for 837 real m of road.
- Start and Patterson Pass Road (804 real m) and Midway Road south (837 real m) come out the same length, 100 game m, though the road differs.
- The finish (5770 m) is 540 m short of the lap line (6310 m): the engine's separate finish must carry it.
- Not placed by the rules: Climb pad: no clear 100 m within 300 m of 140.

## Race lengths

The finish is short of the lap line, so N times up The finish climb is N minus 1 laps plus the distance to the finish (5770 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 time up The finish climb | 5770 | 3:51 |
| 2 times up The finish climb | 12080 | 8:03 |
| 3 times up The finish climb | 18390 | 12:16 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Midway Road climb to the line: 210 by density, 300 as a named climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Start and Patterson Pass Road | 804 | 100 | 1.0 % | 1.5 % | 2.2 % |
| Patterson Pass climb | 7225 | 870 | 5.1 % | 11.4 % | 14.9 % |
| Fast descent west from the pass | 6452 | 1680 | -4.6 % | 0.0 % | 0.0 % |
| Right turn north and the run to Flynn Road | 2783 | 340 | -0.5 % | 1.0 % | 1.5 % |
| Flynn Road climb | 4457 | 540 | 3.1 % | 6.6 % | 8.6 % |
| Top of Flynn and the descent toward Carroll Road | 1883 | 490 | -4.6 % | 1.7 % | 2.5 % |
| Carroll Road and Altamont Pass Road | 2944 | 360 | 0.1 % | 2.0 % | 3.0 % |
| Grant Line Road east, the tailwind run | 8013 | 990 | -1.8 % | 3.4 % | 5.1 % |
| Midway Road south | 837 | 100 | -0.1 % | 1.1 % | 1.6 % |
| Midway Road climb to the line | 1769 | 300 | 3.5 % | 7.0 % | 9.1 % |
| Past the line down Midway Road | 2076 | 540 | -1.4 % | 1.2 % | 1.8 % |

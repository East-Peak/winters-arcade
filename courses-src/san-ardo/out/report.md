# Report card: San Ardo Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | San Ardo Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 4760 | 6000 |
| Lap length, real metres | 36634 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 3:10 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 4.1 % | 9.5 % |
| Climbing, real metres | 251.3 | 427.2 |
| Longest stretch with no decision, game metres | 650 | 1300 |
| Steepest game grade | 14.6 % | 16.0 % |
| Longest gap lies between | Cup 5 and Feed zone | KOM and Prime valley |

## Flags

- Sector Start and Cattlemans Road to the river sits at the minimum (100 m) for 579 real m of road.
- Sector Into San Ardo sits at the minimum (100 m) for 483 real m of road.
- Start and Cattlemans Road to the river (579 real m) and Into San Ardo (483 real m) come out the same length, 100 game m, though the road differs.
- The finish (292 m) is 4468 m short of the lap line (4760 m): the engine's separate finish must carry it.
- Not placed by the rules: prime: room for 1 of 2 in the rolling stretches.
- Not placed by the rules: Early pad: no clear 100 m within 300 m of 450.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (292 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 292 | 0:12 |
| 2 laps | 5052 | 3:22 |
| 3 laps | 9812 | 6:32 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Paris Valley Road, the finish drag and the rise beyond: 300 by density, 500 as a decisive climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Start and Cattlemans Road to the river | 579 | 100 | -0.4 % | 0.0 % | 0.0 % |
| Paris Valley Road, the finish drag and the rise beyond | 2479 | 500 | 2.6 % | 4.6 % | 14.6 % |
| Paris Valley Road, rollers | 5312 | 650 | 0.3 % | 3.0 % | 4.5 % |
| Paris Valley Road, north | 7082 | 870 | -1.1 % | 3.4 % | 5.1 % |
| Lockwood-San Lucas Road and Highway 198, the north end | 4587 | 560 | -0.4 % | 2.7 % | 4.0 % |
| Cattlemans Road south, the long return | 16112 | 1980 | 0.1 % | 4.9 % | 5.4 % |
| Into San Ardo | 483 | 100 | -0.8 % | 0.0 % | 0.0 % |

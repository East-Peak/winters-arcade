# Report card: Snelling Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Snelling Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 3040 | 6000 |
| Lap length, real metres | 19270 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 2:02 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 3.2 % | 9.5 % |
| Climbing, real metres | 113.4 | 427.2 |
| Longest stretch with no decision, game metres | 580 | 1300 |
| Steepest game grade | 5.4 % | 16.0 % |
| Longest gap lies between | Cup 4 and Kite | KOM and Prime valley |

## Flags

- Sector Fields Road to the line sits at the minimum (100 m) for 386 real m of road.
- The lap length is 0.51 times the baseline's (3040 against 6000 game metres).
- Not placed by the rules: Pad 1: no clear 100 m within 300 m of 2450.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (3040 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 3040 | 2:02 |
| 2 laps | 6080 | 4:03 |
| 3 laps | 9120 | 6:05 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Nothing is lengthened by a floor.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Fields Road and Keyes Road west | 3670 | 450 | -0.2 % | 2.0 % | 3.0 % |
| Keyes Road past Cox Ferry Road | 1965 | 510 | -1.2 % | 3.2 % | 4.8 % |
| Keyes Road to the Olsen Road corner | 2704 | 330 | 0.5 % | 3.4 % | 5.2 % |
| Olsen Road northeast | 3171 | 390 | 0.5 % | 1.4 % | 2.1 % |
| Los Cerritos Road southeast | 2576 | 670 | -0.9 % | 0.3 % | 0.5 % |
| Los Cerritos Road rollers | 1514 | 190 | 1.3 % | 5.4 % | 5.4 % |
| Figmond Avenue east | 3284 | 400 | -0.0 % | 0.4 % | 0.6 % |
| Fields Road to the line | 386 | 100 | 0.2 % | 0.1 % | 0.2 % |

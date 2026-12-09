# Report card: Henleyville Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Henleyville Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 3560 | 6000 |
| Lap length, real metres | 28841 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 2:22 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 0.7 % | 9.5 % |
| Climbing, real metres | 97 | 427.2 |
| Longest stretch with no decision, game metres | 510 | 1300 |
| Steepest game grade | 10.5 % | 16.0 % |
| Longest gap lies between | Cup 5 and Cup 6 | KOM and Prime valley |

## Flags

- The finish (856 m) is 2704 m short of the lap line (3560 m): the engine's separate finish must carry it.
- The lap length is 0.59 times the baseline's (3560 against 6000 game metres).
- Not placed by the rules: Early pad: no clear 100 m within 300 m of 450.
- Not placed by the rules: Climb pad: no clear 100 m within 300 m of 1380.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (856 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 856 | 0:34 |
| 2 laps | 4416 | 2:57 |
| 3 laps | 7976 | 5:19 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Paskenta Road, the feed hill: 280 by density, 300 as a named climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Simpson Road, west | 10912 | 1340 | 0.4 % | 1.2 % | 1.8 % |
| Paskenta Road, the feed hill | 2301 | 300 | 0.9 % | 3.3 % | 10.5 % |
| Paskenta Road, north | 3364 | 410 | -1.1 % | 0.1 % | 0.1 % |
| Gyle Road, east | 6245 | 770 | -0.4 % | 0.7 % | 1.1 % |
| Rawson Road, south, and back to Simpson Road | 6019 | 740 | -0.0 % | 2.0 % | 3.0 % |

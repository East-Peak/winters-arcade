# Report card: Winters Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Winters Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 5400 | 6000 |
| Lap length, real metres | 40100 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 3:36 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 9.5 % | 9.5 % |
| Climbing, real metres | 427.2 | 427.2 |
| Longest stretch with no decision, game metres | 840 | 1300 |
| Steepest game grade | 15.2 % | 16.0 % |
| Longest gap lies between | KOM and Cup 5 | KOM and Prime valley |

## Flags

- The finish (4865 m) is 535 m short of the lap line (5400 m): the engine's separate finish must carry it.
- Not placed by the rules: Pad 2: no clear 100 m within 300 m of 4450.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (4865 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 4865 | 3:15 |
| 2 laps | 10265 | 6:51 |
| 3 laps | 15665 | 10:27 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Feed zone: 100 by density, 300 as a feed piece.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Winters Rd south | 7500 | 920 | -0.1 % | 0.6 % | 0.9 % |
| Allendale | 2300 | 280 | 0.5 % | 1.9 % | 2.8 % |
| Timm | 4300 | 530 | -0.2 % | 4.3 % | 5.6 % |
| Foot of Cantelow | 1511 | 190 | 2.0 % | 4.2 % | 5.5 % |
| Feed zone | 322 | 300 | -1.5 % | 0.0 % | 0.0 % |
| Cantelow climb | 6598 | 800 | 2.7 % | 10.1 % | 15.2 % |
| Cantelow descent | 1609 | 420 | -7.2 % | 0.0 % | 0.0 % |
| Pleasants Valley | 8360 | 1030 | -0.8 % | 2.9 % | 4.4 % |
| Putah Creek Rd | 7600 | 930 | -0.2 % | 4.6 % | 5.5 % |

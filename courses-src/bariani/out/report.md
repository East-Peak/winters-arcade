# Report card: Bariani Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Bariani Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 4680 | 6000 |
| Lap length, real metres | 32529 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 3:07 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 2.2 % | 9.5 % |
| Climbing, real metres | 165.8 | 427.2 |
| Longest stretch with no decision, game metres | 760 | 1300 |
| Steepest game grade | 14.7 % | 16.0 % |
| Longest gap lies between | Cup 6 and Feed zone | KOM and Prime valley |

## Flags

- Not placed by the rules: prime: room for 1 of 2 in the rolling stretches.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (4680 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 4680 | 3:07 |
| 2 laps | 9360 | 6:14 |
| 3 laps | 14040 | 9:22 |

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
| County Road 16 west and County Road 90A south | 3976 | 490 | -0.3 % | 1.3 % | 2.0 % |
| County Roads 19, 88A, 17 and 88 | 5327 | 660 | 0.0 % | 0.6 % | 0.8 % |
| County Road 16 west and County Road 87 north | 4845 | 600 | 0.2 % | 0.5 % | 0.7 % |
| County Road 14 east, the exposed north stretch | 5617 | 690 | -0.2 % | 2.1 % | 3.1 % |
| Road 14 and Road 13 east | 4958 | 1290 | -0.7 % | 3.4 % | 5.1 % |
| Road 92B south | 3847 | 470 | 0.6 % | 2.4 % | 3.6 % |
| The kicker | 1239 | 150 | 2.7 % | 5.3 % | 14.7 % |
| Road 15B, Road 90B and County Road 16 to the line | 2720 | 330 | -0.3 % | 0.6 % | 0.9 % |

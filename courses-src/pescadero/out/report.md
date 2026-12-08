# Report card: Pescadero Coastal Classic

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Pescadero Coastal Classic (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 7580 | 6000 |
| Lap length, real metres | 44393 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 5:03 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 16.1 % | 9.5 % |
| Climbing, real metres | 646.1 | 427.2 |
| Longest stretch with no decision, game metres | 1040 | 1300 |
| Steepest game grade | 14.5 % | 16.0 % |
| Longest gap lies between | KOM and Pad 1 | KOM and Prime valley |

## Flags

- Sector Highway 84 to La Honda: the grade cap flattens it (real max 6.2 % scaled past the cap, shown as 6.0 %).
- Sector Pescadero Road to the foot of Haskins: the grade cap flattens it (real max 6.5 % scaled past the cap, shown as 6.0 %).
- The finish (4430 m) is 3150 m short of the lap line (7580 m): the engine's separate finish must carry it.

## Notes

- The KOM is on Stage Road, second climb, the previous climb, because the finish stands on the summit of Haskins Hill.

## Race lengths

The finish is short of the lap line, so N times up Haskins Hill is N minus 1 laps plus the distance to the finish (4430 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 time up Haskins Hill | 4430 | 2:57 |
| 2 times up Haskins Hill | 12010 | 8:00 |
| 3 times up Haskins Hill | 19590 | 13:04 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: First Stage Road climb: 270 by density, 300 as a named climb; Second Stage Road climb: 150 by density, 300 as a named climb; Haskins Hill: 310 by density, 500 as a decisive climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Stage Road out of town | 3218 | 400 | 1.2 % | 3.0 % | 4.5 % |
| First Stage Road climb | 2204 | 300 | 3.7 % | 5.6 % | 9.5 % |
| Descent | 1819 | 470 | -4.4 % | 0.0 % | 0.0 % |
| Second Stage Road climb | 1206 | 300 | 6.7 % | 7.3 % | 12.4 % |
| Descent to San Gregorio | 2816 | 730 | -4.3 % | 0.0 % | 0.0 % |
| Highway 84 to La Honda | 12229 | 1500 | 0.8 % | 6.2 % | 6.0 % (capped) |
| Pescadero Road to the foot of Haskins | 1850 | 230 | 2.1 % | 6.5 % | 6.0 % (capped) |
| Haskins Hill | 2542 | 500 | 6.8 % | 8.5 % | 14.5 % |
| Descent through Loma Mar | 8158 | 2120 | -3.5 % | 0.9 % | 1.4 % |
| Pescadero Creek valley back to town | 8351 | 1030 | -0.3 % | 3.2 % | 4.8 % |

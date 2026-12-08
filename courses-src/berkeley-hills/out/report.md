# Report card: Berkeley Hills Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Berkeley Hills Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 5230 | 6000 |
| Lap length, real metres | 30116 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 3:29 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 15.1 % | 9.5 % |
| Climbing, real metres | 470.9 | 427.2 |
| Longest stretch with no decision, game metres | 600 | 1300 |
| Steepest game grade | 15.1 % | 16.0 % |
| Longest gap lies between | Cup 1 and Cup 2 | KOM and Prime valley |

## Flags

- Sector Over the top to Happy Valley Road: the grade cap flattens it (real max 7.0 % scaled past the cap, shown as 6.0 %).
- The finish (3870 m) is 1360 m short of the lap line (5230 m): the engine's separate finish must carry it.

## Notes

- The KOM is on Mama Bear, the previous climb, because the finish stands on the summit of Papa Bear.

## Race lengths

The finish is short of the lap line, so N times up Papa Bear is N minus 1 laps plus the distance to the finish (3870 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 time up Papa Bear | 3870 | 2:35 |
| 2 times up Papa Bear | 9100 | 6:04 |
| 3 times up Papa Bear | 14330 | 9:33 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Mama Bear: 140 by density, 300 as a named climb; Papa Bear and the finish: 190 by density, 500 as a decisive climb; Baby Bear: 100 by density, 150 as a named kicker.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Start and San Pablo Dam Road | 6261 | 770 | 0.2 % | 2.5 % | 3.8 % |
| San Pablo Dam Road descent | 2408 | 630 | -3.7 % | 0.0 % | 0.0 % |
| Castro Ranch Road | 3692 | 450 | 0.4 % | 8.9 % | 15.1 % |
| Alhambra Valley Road | 4334 | 530 | 1.1 % | 2.3 % | 3.5 % |
| Bear Creek Road | 2408 | 300 | 1.8 % | 2.8 % | 4.3 % |
| Mama Bear | 1124 | 300 | 6.5 % | 8.0 % | 13.7 % |
| Over the top to Happy Valley Road | 3211 | 390 | -1.2 % | 7.0 % | 6.0 % (capped) |
| Papa Bear and the finish | 1605 | 500 | 6.1 % | 8.1 % | 13.8 % |
| Descent past Briones Reservoir | 4656 | 1210 | -4.0 % | 3.2 % | 4.8 % |
| Baby Bear | 417 | 150 | 6.7 % | 8.2 % | 13.9 % |

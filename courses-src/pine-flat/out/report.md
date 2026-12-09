# Report card: Pine Flat Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Pine Flat Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 15040 | 6000 |
| Lap length, real metres | 104546 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 10:02 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 16.2 % | 9.5 % |
| Climbing, real metres | 1391.3 | 427.2 |
| Longest stretch with no decision, game metres | 1830 | 1300 |
| Steepest game grade | 14.5 % | 16.0 % |
| Longest gap lies between | Cup 5 and Cup 6 | KOM and Prime valley |

## Flags

- Sector Island Park Drive and East Trimmer Springs Road, out: the grade cap flattens it (real max 11.7 % scaled past the cap, shown as 6.0 %).
- Sector East Trimmer Springs Road, back past the start: the grade cap flattens it (real max 8.8 % scaled past the cap, shown as 6.0 %).
- The finish (14430 m) is 610 m short of the lap line (15040 m): the engine's separate finish must carry it.
- The lap length is 2.51 times the baseline's (15040 against 6000 game metres).
- The longest stretch with no decision (1830 m, Cup 5 to Cup 6) is over 1.25 times the baseline's (1300 m).
- Not placed by the rules: Early pad: no clear 100 m within 300 m of 450.
- Not placed by the rules: Pad 2: no clear 100 m within 300 m of 4450.

## Race lengths

One pass from the start to the far finish.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 pass | 14430 | 9:37 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Maxon Road climb to the line: 250 by density, 300 as a named climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Island Park Drive and East Trimmer Springs Road, out | 19313 | 2380 | 0.3 % | 11.7 % | 6.0 % (capped) |
| East Trimmer Springs Road, back past the start | 20906 | 2570 | -0.1 % | 8.8 % | 6.0 % (capped) |
| Short climb into the first descent | 1963 | 240 | 4.0 % | 7.1 % | 8.5 % |
| First descent, down to the valley | 3686 | 960 | -5.5 % | 0.0 % | 0.0 % |
| Valley: Trimmer Springs, Belmont, Riverbend and Ashlan | 26297 | 3230 | -0.3 % | 5.7 % | 5.7 % |
| Watts Valley Road, the gradual rise | 13133 | 1620 | 1.3 % | 5.7 % | 5.7 % |
| Watts Valley Road climb | 5150 | 620 | 5.6 % | 11.7 % | 14.0 % |
| Descent to Maxon Road | 9656 | 2510 | -2.3 % | 3.7 % | 5.5 % |
| Maxon Road climb to the line | 2092 | 300 | 5.8 % | 12.1 % | 14.5 % |
| Past the line, Maxon Road down to Trimmer Springs Road | 2350 | 610 | -7.7 % | 0.0 % | 0.0 % |

# Report card: Regalado Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Regalado Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 3340 | 6000 |
| Lap length, real metres | 26991 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 2:14 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 4.9 % | 9.5 % |
| Climbing, real metres | 198.2 | 427.2 |
| Longest stretch with no decision, game metres | 600 | 1300 |
| Steepest game grade | 5.5 % | 16.0 % |
| Longest gap lies between | Cup 2 and Cup 3 | KOM and Prime valley |

## Flags

- The lap length is 0.56 times the baseline's (3340 against 6000 game metres).
- Not placed by the rules: prime: room for 1 of 2 in the rolling stretches.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (3340 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 3340 | 2:14 |
| 2 laps | 6680 | 4:27 |
| 3 laps | 10020 | 6:41 |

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
| Warnerville Road east | 6470 | 800 | -0.1 % | 5.0 % | 5.5 % |
| Tim Bell Road south | 4040 | 500 | -0.5 % | 2.4 % | 3.7 % |
| Claribel Road west | 2366 | 290 | -0.2 % | 0.3 % | 0.5 % |
| Claribel Road rollers | 5263 | 650 | 0.3 % | 4.9 % | 5.4 % |
| Ellenwood Road north | 1625 | 200 | 0.1 % | 1.2 % | 1.8 % |
| Alvarado Road west | 1996 | 250 | -0.5 % | 0.0 % | 0.0 % |
| Stoddard Road north | 1610 | 200 | 0.4 % | 1.1 % | 1.7 % |
| Warnerville Road east to the line | 3621 | 450 | 0.4 % | 1.6 % | 2.4 % |

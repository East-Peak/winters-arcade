# Report card: San Francisco Grand Prix

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | San Francisco Grand Prix (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 2870 | 6000 |
| Lap length, real metres | 15552 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 1:55 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 13.1 % | 9.5 % |
| Climbing, real metres | 234.8 | 427.2 |
| Longest stretch with no decision, game metres | 350 | 1300 |
| Steepest game grade | 15.8 % | 16.0 % |
| Longest gap lies between | Early pad and Cup 1 | KOM and Prime valley |

## Flags

- Sector Broadway, Columbus Avenue and Stockton Street: the grade cap flattens it (real max 6.1 % scaled past the cap, shown as 6.0 %).
- Sector Polk Street rise sits at the minimum (100 m) for 483 real m of road.
- The lap length is 0.48 times the baseline's (2870 against 6000 game metres).
- Not placed by the rules: prime: room for 1 of 2 in the rolling stretches.
- Not placed by the rules: Pad 1: no clear 100 m within 300 m of 2450.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (2870 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 2870 | 1:55 |
| 2 laps | 5740 | 3:50 |
| 3 laps | 8610 | 5:44 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: Greenwich Street, back toward Fillmore Street: 190 by density, 300 as a feed piece; Fillmore Street climb: 100 by density, 500 as a decisive climb; Taylor Street climb: 100 by density, 300 as a named climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Start on The Embarcadero | 1964 | 240 | 0.1 % | 0.4 % | 0.6 % |
| Broadway, Columbus Avenue and Stockton Street | 1143 | 140 | 1.4 % | 6.1 % | 6.0 % (capped) |
| Union Street, Columbus Avenue and Beach Street | 1642 | 200 | -0.8 % | 1.2 % | 1.8 % |
| Polk Street rise | 483 | 100 | 4.1 % | 6.7 % | 6.7 % |
| Bay Street, west to Fillmore Street | 1192 | 150 | -1.8 % | 0.0 % | 0.0 % |
| Fillmore Street, Chestnut Street and Lyon Street, the Marina leg | 1368 | 170 | 0.4 % | 1.0 % | 1.5 % |
| Greenwich Street, back toward Fillmore Street | 1513 | 300 | 0.1 % | 4.5 % | 5.4 % |
| Fillmore Street climb | 596 | 500 | 10.8 % | 15.8 % | 15.8 % |
| Broadway east to Polk Street, and north | 2125 | 260 | -2.3 % | 2.2 % | 3.3 % |
| Bay Street and Columbus Avenue, down | 612 | 160 | -3.6 % | 0.0 % | 0.0 % |
| Taylor Street climb | 644 | 300 | 5.9 % | 8.5 % | 8.5 % |
| Union Street, down to Columbus Avenue | 499 | 130 | -3.7 % | 0.0 % | 0.0 % |
| Columbus Avenue, Broadway and The Embarcadero to the line | 1771 | 220 | -1.4 % | 2.5 % | 3.7 % |

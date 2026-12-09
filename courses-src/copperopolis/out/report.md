# Report card: Copperopolis Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Copperopolis Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 5400 | 6000 |
| Lap length, real metres | 35368 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 3:36 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 18.2 % | 9.5 % |
| Climbing, real metres | 531.1 | 427.2 |
| Longest stretch with no decision, game metres | 600 | 1300 |
| Steepest game grade | 14.9 % | 16.0 % |
| Longest gap lies between | Cup 2 and Cup 3 | KOM and Prime valley |

## Flags

- Sector Salt Spring Valley plateau east: the grade cap flattens it (real max 6.2 % scaled past the cap, shown as 6.0 %).
- Sector Hunt Road drag to the line sits at the minimum (100 m) for 435 real m of road.
- The finish (5100 m) is 300 m short of the lap line (5400 m): the engine's separate finish must carry it.
- Not placed by the rules: prime: room for 1 of 2 in the rolling stretches.
- Not placed by the rules: Pad 2: no clear 100 m within 300 m of 4450.

## Race lengths

The finish is short of the lap line, so N times up the lap is N minus 1 laps plus the distance to the finish (5100 game m). Time is distance over a fixed 25 m/s, not a ridden time.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 lap | 5100 | 3:24 |
| 2 laps | 10500 | 7:00 |
| 3 laps | 15900 | 10:36 |

## How sector lengths are set

- Game length of a sector is its real length times a density for its kind, rounded to ten metres, with a floor of 100 game metres (300 for the sector that ends at the feed zone, which holds the feed piece).
- Rolling and false flat: 0.123 game metres per real metre, the five Winters flats pooled (3,700 game m for 30,060 real m; each ships between 0.105 and 0.147).
- Climb and kicker: 0.121 game metres per real metre, the Cantelow climb (800 game m for 6,598 real m). It is the only shipped climb, so a short climb is a straight-line reading of it.
- Floors by climb rank, in game metres, for a climb listed in course.json: decisive 500, named 300, kicker 150. A climb's sector takes the density length or its floor, whichever is larger; a climb's own gameLengthM in course.json replaces both.
- What the engine needs (src/track/build.ts): a sector is a positive span in whole steps of 5 m (the engine's 5 m step is set in src/track/courses/index.ts), contiguous, and the lap a multiple of the step; it blurs each seam over about 25 m (5 samples) and holds every sample to its own sector's caps. It assumes no minimum length beyond that, so the 100 m floor here is a drawing choice, not an engine limit.
- Descent: 0.26 game metres per real metre, a judgment between the flats (0.123) and Cantelow's showcase descent (0.559, 900 game m for 1,609 real m), so a long descent cannot take half a lap.
- Lengthened by a floor: The short climb: 200 by density, 300 as a named climb.

## Sectors

| Sector | Real m | Game m | Real mean grade | Real max grade (300 m) | Game max grade |
|---|---|---|---|---|---|
| Milton Road and the approach | 3218 | 400 | -1.3 % | 0.0 % | 0.0 % |
| Rock Creek Road climb | 7080 | 860 | 3.6 % | 9.9 % | 14.9 % |
| Salt Spring Valley plateau east | 7483 | 920 | 0.6 % | 6.2 % | 6.0 % (capped) |
| Plateau rollers back west | 8769 | 1080 | -0.4 % | 4.0 % | 5.6 % |
| The short climb | 1690 | 300 | 4.0 % | 7.5 % | 11.2 % |
| The fast, twisty descent | 5551 | 1440 | -4.7 % | 1.4 % | 2.1 % |
| Hunt Road drag to the line | 435 | 100 | 2.2 % | 3.6 % | 5.5 % |
| Past the line into Milton | 1142 | 300 | -2.8 % | 0.0 % | 0.0 % |

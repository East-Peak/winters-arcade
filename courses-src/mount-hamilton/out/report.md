# Report card: Mount Hamilton Classic Road Race

This flags; it tunes nothing. The lap time is distance over a fixed reference speed, not a ridden time.

| Figure | Mount Hamilton Classic Road Race (draft) | Winters (as shipped) |
|---|---|---|
| Lap length, game metres | 14770 | 6000 |
| Lap length, real metres | 98374 | 40100 |
| Estimated lap time (distance over a fixed 25 m/s) | 9:51 | 4:00 |
| Share of the lap climbing (3 % over 300 m) | 32.8 % | 9.5 % |
| Climbing, real metres | 2047.1 | 427.2 |
| Longest stretch with no decision, game metres | 1230 | 1300 |
| Steepest game grade | 14.6 % | 16.0 % |
| Longest gap lies between | Climb pad and Cup 6 | KOM and Prime valley |

## Flags

- Sector Isabel Creek and the drop beyond: the grade cap flattens it (real max 7.6 % scaled past the cap, shown as 6.0 %).
- Sector San Antonio Valley Road, ranch land: the grade cap flattens it (real max 7.2 % scaled past the cap, shown as 6.0 %).
- The lap length is 2.46 times the baseline's (14770 against 6000 game metres).
- Not placed by the rules: Pad 2: no clear 100 m within 300 m of 4450.

## Race lengths

One pass from the start to the far finish.

| Race | Game metres | Estimated time |
|---|---|---|
| 1 pass | 14770 | 9:51 |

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
| Start and Fleming Avenue | 1030 | 130 | 1.0 % | 1.8 % | 2.7 % |
| Alum Rock Avenue and Mount Hamilton Road, first pitch | 10573 | 1280 | 4.8 % | 6.6 % | 13.9 % |
| Dip between the first and second pitch | 2880 | 750 | -3.3 % | 0.0 % | 0.0 % |
| Mount Hamilton Road, second pitch | 5086 | 620 | 4.6 % | 6.6 % | 13.8 % |
| Dip between the second and third pitch | 1561 | 410 | -3.8 % | 0.0 % | 0.0 % |
| Mount Hamilton Road, third pitch to the summit | 11152 | 1350 | 5.6 % | 6.9 % | 14.6 % |
| Descent from the summit to Isabel Creek | 7145 | 1860 | -8.5 % | 0.0 % | 0.0 % |
| Isabel Creek and the drop beyond | 2655 | 330 | -3.0 % | 7.6 % | 6.0 % (capped) |
| San Antonio Valley Road, ranch land | 8819 | 1080 | 1.4 % | 7.2 % | 6.0 % (capped) |
| Mines Road, south end | 6324 | 780 | -1.5 % | 6.0 % | 6.0 % |
| Mines Road, rolling | 5536 | 680 | 1.7 % | 5.1 % | 5.6 % |
| Mines Road, last hill | 5777 | 700 | 2.9 % | 6.8 % | 14.3 % |
| Mines Road, the long run-in | 21581 | 2650 | -1.4 % | 2.3 % | 3.4 % |
| Mines Road, the last drop | 8255 | 2150 | -4.0 % | 3.3 % | 4.9 % |

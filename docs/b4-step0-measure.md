# B4 step 0: does an unworking bunch catch a lone move?

Measured on `winters`, 2026-11-28, before any tactic exists (no chase, bridge or block; the shipped
riders and the shipped catch-up help). No rule was changed. Re-run it with
`npm run b4:measure -- move --wind <calm|prevailing|strong|northerly> [--seeds 40] [--help-off]`.

## The move that was made

The lab rider (the competent persona, so it steers and drafts like a person) makes its move the
first step the field's leader reaches the named place:

- it is put 6 m in front of the leader, at the leader's speed, keeping its lane and Legs;
- it holds exactly 3 boosts, lights all three at once (a full stack) and holds push for as long as
  Legs allow (until the push floor, once); after that it rides as the persona it is;
- three places on `winters`: **flats** 800 m (catch-up help full), **taper** 2,300 m (help full
  until the feed ends at 2,600 m, then fading to zero at the KOM, 3,400 m), **past KOM** 3,500 m
  (help zero);
- 40 seeds (1 to 40) per place and wind: calm and the course's three winds. Seeds draw the
  varied field the lab always uses, so every cell is the same 40 fields.

**Why three boosts and not one.** A boost plus push (the first thing tried) never opens a gap:
on the flats, seed 1, the lone rider's gap to the field peaked at 0.25 s and went negative inside
6 s, so it can never pass the 1.5 s that makes a move. That is one seed looked at by hand, not a
measured table; the table below is the strongest honest lone attack a rider can make.

## Outcomes (ruling 9's words)

A move **forms** when its gap to the field's front rider passes 1.5 s and is **caught** when it
falls back under 1 s (the spec's hysteresis), the gap being seconds at the field rider's own
speed. A move that has not formed 30 s after it was made is **no move formed**. A formed move
still formed when the lab rider crosses the line **stayed away to the line**. (**Became the race**
cannot happen to a one-rider move, and **race ended before the measure** never happened: the
lab rider's own finish is the measure.)

## Today's riders, today's catch-up help

| place   | wind       | no move | caught | stayed away | race ended first |   n | max gap median (s) | mean s to catch |
| ------- | ---------- | ------: | -----: | ----------: | ---------------: | --: | -----------------: | --------------: |
| flats   | calm       |      31 |      9 |           0 |                0 |  40 |               0.00 |              16 |
| flats   | prevailing |      34 |      6 |           0 |                0 |  40 |               0.00 |              16 |
| flats   | strong     |       5 |     35 |           0 |                0 |  40 |               1.54 |              16 |
| flats   | northerly  |      35 |      5 |           0 |                0 |  40 |               0.00 |              16 |
| taper   | calm       |       0 |     40 |           0 |                0 |  40 |               1.73 |              21 |
| taper   | prevailing |       0 |     40 |           0 |                0 |  40 |               1.82 |              21 |
| taper   | strong     |       0 |     40 |           0 |                0 |  40 |               1.89 |              20 |
| taper   | northerly  |       0 |     40 |           0 |                0 |  40 |               1.71 |              21 |
| pastKom | calm       |      10 |     30 |           0 |                0 |  40 |               1.68 |              46 |
| pastKom | prevailing |       1 |     36 |           3 |                0 |  40 |               1.93 |              46 |
| pastKom | strong     |       2 |     29 |           9 |                0 |  40 |               2.10 |              55 |
| pastKom | northerly  |       9 |     31 |           0 |                0 |  40 |               1.81 |              51 |

("max gap median": the widest the gap got, over the 40 races, median; 0.00 means it never formed
in most races. "mean s to catch": seconds from the move being made to its capture, among those
caught.)

## The same, with the catch-up help set to zero for the whole race

The control that answers ruling 1: `GAME.chase.bonus` = 0, nothing else changed.

| place   | wind       | no move | caught | stayed away | race ended first |   n | max gap median (s) | mean s to catch |
| ------- | ---------- | ------: | -----: | ----------: | ---------------: | --: | -----------------: | --------------: |
| flats   | calm       |       0 |     40 |           0 |                0 |  40 |               2.62 |              58 |
| flats   | prevailing |       0 |     40 |           0 |                0 |  40 |               3.37 |              83 |
| flats   | strong     |       0 |     40 |           0 |                0 |  40 |               3.61 |              79 |
| flats   | northerly  |       0 |     40 |           0 |                0 |  40 |               2.60 |              85 |
| taper   | calm       |       0 |     40 |           0 |                0 |  40 |               4.36 |              71 |
| taper   | prevailing |       0 |     39 |           1 |                0 |  40 |               4.70 |              75 |
| taper   | strong     |       0 |     32 |           8 |                0 |  40 |               5.51 |              87 |
| taper   | northerly  |       0 |     39 |           1 |                0 |  40 |               4.27 |              78 |
| pastKom | calm       |      10 |     30 |           0 |                0 |  40 |               1.63 |              50 |
| pastKom | prevailing |       3 |     31 |           6 |                0 |  40 |               1.90 |              52 |
| pastKom | strong     |       0 |     27 |          13 |                0 |  40 |               1.92 |              56 |
| pastKom | northerly  |       9 |     31 |           0 |                0 |  40 |               1.62 |              49 |

## Reading of ruling 1

**Yes: on the flats and the taper the catch-up help does the catching by itself.** With it, a
three-boost move on the flats forms in only 5 to 9 of 40 races in three winds (35 of 40 in the
strong wind), and is caught in about 16 s when it does; at the taper
it forms in all 40 and is caught in all 40, in about 21 s. With the help off, the same move opens
2.6 to 5.5 s and lives 58 to 87 s, and 10 of 160 taper moves (8 of 40 in the strong wind) stay away
to the line. So a bunch that does not work still reels a move in within 20 s while the help is on.
Narrowing the help across the gap to a live move (ruling 1's one permitted change) is justified
for the flats and the taper.

**Past the KOM the help is already zero, and an unworking bunch still catches the move** in 27 to
36 of 40 races (it stays away in at most 9 of 40 with the help on and 13 of 40 with it off, both
in the strong wind). Nobody is working there, so this is the draft and the descent, not
the help, and narrowing the help changes nothing at that place. The "past KOM" rows of the two
tables differ only because the field's race to 3,500 m was ridden with the help on in one and off
in the other.

Numbers to carry into the proofs (the "can live and can die" gate, 10% to 70%): today the lone
three-boost move stays away in 0% of races on the flats and the taper and 0 to 22% past the KOM
(strong wind 9 of 40). A move that is meant to survive 10% to 70% of the time needs either a
working field that is slower (no help across the gap) or a stronger or longer move, and this is
the number to retune against once the help is narrowed.

## Cost of `stepRace`

`npm run b4:measure -- bench` times 6,000 steps of the same `winters` race (prevailing wind, shipped
field, the competent persona at the controls) and prints microseconds per step (median and best
of the repetitions). The machine was loaded (load average 30 to 60, other sessions working), so
the median wanders from 19 to 90 microseconds; **the best of five repetitions, which load
disturbs least, was 14.8, 16.0 and 21.7 microseconds per step** on the unmodified rules (about
65,000 steps a second). Re-run it on a quiet machine for a number to compare against.

### Quiet-machine numbers, and after step 1

Re-run when the load average had fallen to about 5 (the loaded numbers above are best-of only):
`stepRace` cost **11.6 microseconds per step (median of 7; best 10.3 to 10.8)** on the unmodified
rules. After step 1 (the move kept on the race, one race read and one transition per whole
second) the same benchmark, run alternately with the unmodified tree three times, gave a median of
11.5 to 11.6 and a best of 10.2 to 10.4: a ratio of 1.00. The tick itself (one `readRace` and one
`stepMove`) costs about 0.9 microseconds, which is 0.015 microseconds on each of the 60 steps it
serves. The benchmark's race is the same before and after (checksum identical), as it must be:
the move changes no rider's behavior.

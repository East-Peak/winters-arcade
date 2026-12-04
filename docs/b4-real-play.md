# B4: legal attacks in real play (ruling 27, measurement only)

No rule changed; nothing here does what a player cannot do. Forty seeds (1 to 40) in each of the four winds, the
full lap on `winters`, the shipped field. Re-run with `npm run b4:measure -- attack --wind <name> --from-where
midBunch|secondWheel` and `... ordinary --wind <name> --persona competent|casual` (`src/lab/realPlay.ts`).

## (a) The competent persona's attack, made in place

The attack is the lab's move, made **where the rider already is**: no repositioning, its speed is not replaced, and
its boosts are not topped up or taken away (it lights the ones it holds, stacked, and pushes while it can; it held 2.2
to 3.1 boosts on average, and never none when it began). It begins
the first step at or past the place when the rider is **mid-bunch** (third or fourth on the road) or **second wheel**
(one rider ahead of it). Some races never offer the position (the rider is first, or deeper in the field), so
"began" is less than the 160 races.

_Formed_: a move that holds the player formed after the attack began. _Survives_: it did not end caught (it became the
race or was still live at the line; **none stayed live to the line**: every move that survives is joined by enough
riders to be the race). Pooled over the four winds:

| from        | place   |      began |           formed | caught | survives once formed | survives overall | player seconds in a move, per race that began |
| ----------- | ------- | ---------: | ---------------: | -----: | -------------------: | ---------------: | --------------------------------------------: |
| midBunch    | flats   | 152 of 160 |  97 of 152 (64%) |     27 |       70 of 97 (72%) |  70 of 152 (46%) |                                          39 s |
| midBunch    | taper   | 149 of 160 |  86 of 149 (58%) |     15 |       71 of 86 (83%) |  71 of 149 (48%) |                                          35 s |
| midBunch    | pastKom | 125 of 160 |  31 of 125 (25%) |      3 |       28 of 31 (90%) |  28 of 125 (22%) |                                           9 s |
| secondWheel | flats   | 116 of 160 | 102 of 115 (89%) |     34 |      68 of 102 (67%) |  68 of 115 (59%) |                                          68 s |
| secondWheel | taper   | 111 of 160 |  94 of 110 (85%) |     19 |       75 of 94 (80%) |  75 of 110 (68%) |                                          69 s |
| secondWheel | pastKom |  95 of 160 |   54 of 85 (64%) |      5 |       49 of 54 (91%) |   49 of 85 (58%) |                                          39 s |

By wind (calm / prevailing / strong / northerly), formed and surviving overall, of the races that began:

| from        | place   | formed                | survives overall      | player seconds in a move |
| ----------- | ------- | --------------------- | --------------------- | ------------------------ |
| midBunch    | flats   | 62% / 64% / 68% / 61% | 50% / 39% / 53% / 42% | 44 / 53 / 36 / 20 s      |
| midBunch    | taper   | 46% / 64% / 64% / 58% | 44% / 56% / 58% / 34% | 29 / 62 / 35 / 15 s      |
| midBunch    | pastKom | 33% / 26% / 16% / 22% | 31% / 22% / 16% / 19% | 9 / 16 / 8 / 4 s         |
| secondWheel | flats   | 78% / 91% / 96% / 91% | 53% / 48% / 63% / 78% | 60 / 76 / 69 / 65 s      |
| secondWheel | taper   | 83% / 88% / 88% / 82% | 70% / 61% / 68% / 77% | 62 / 77 / 76 / 58 s      |
| secondWheel | pastKom | 48% / 65% / 83% / 62% | 48% / 58% / 72% / 56% | 33 / 47 / 44 / 28 s      |

## (b) Ordinary races (no lab attacker)

The persona rides the lap as it always does; the watch only reads the race. 160 races each (40 per wind).

| persona   | races with a move | moves per race | a move that the player is in | life of a move (median / mean) | ends caught | ends as the race | stayed away |
| --------- | ----------------: | -------------: | ---------------------------: | -----------------------------: | ----------: | ---------------: | ----------: |
| competent |  123 of 160 (77%) |           1.20 |                    71 of 192 |                    15 s / 44 s |          14 |              178 |           0 |
| casual    |  101 of 160 (63%) |           0.92 |                     7 of 147 |                    17 s / 42 s |          12 |              135 |           0 |

By wind (calm / prevailing / strong / northerly):

| persona   | races with a move     | moves per race            | player seconds in a move |
| --------- | --------------------- | ------------------------- | ------------------------ |
| competent | 62% / 70% / 90% / 85% | 0.85 / 1.05 / 1.43 / 1.48 | 7 / 13 / 14 / 1 s        |
| casual    | 58% / 60% / 68% / 68% | 0.80 / 0.88 / 0.97 / 1.02 | 3 / 0 / 0 / 0 s          |

Seconds per race each line of the race panel is up, and the seconds the player is in the move (the race is about 255 s):

| persona   | CHASE ON | BUNCH HESITATING | BLOCKING | player in a move |
| --------- | -------: | ---------------: | -------: | ---------------: |
| competent |   18.3 s |           30.5 s |    3.5 s |            8.9 s |
| casual    |   12.9 s |           22.0 s |    3.4 s |            0.8 s |

Who is in the moves (riders ever in a move, over the 160 races; "alone" counts moves that formed with one rider):

| persona   | rider: moves it was in (alone)                                                               |
| --------- | -------------------------------------------------------------------------------------------- |
| competent | diesel 105 (36), you 71 (45), feather 70 (14), metronome 19 (3), limpet 10 (2), rookie 8 (2) |
| casual    | diesel 93 (28), feather 75 (11), metronome 37 (17), rookie 11 (5), you 7 (3), limpet 6 (1)   |

## What it says

- **Moves form in ordinary races: 77% of the competent persona's races and 63% of the casual's have at least one
  (more than one in five by a wide margin), 1.2 and 0.9 a race.** So the question the ruling asks, what closes a
  legal attack before 1.5 s, was not triggered and I traced nothing. The field forms moves on its own: the Diesel is
  in 105 of the competent persona's 192 moves, the Featherweight in 70.
- **A legal attack from second wheel makes a move most of the time: 85 to 89% on the flats and the taper, 64% past
  the KOM; from mid-bunch 58 to 64% on the flats and the taper, 25% past the KOM.** It survives (is not caught) in
  46 to 68% of the races that began on the flats and taper, 22 to 58% past the KOM. Once formed it survives 67 to 91%.
- **Nothing stays away alone.** In no race, in either study, did a move reach the line still live: 313 of 339 moves
  in the ordinary races and every surviving attack ended as the race, which is the rule at three riders of six. A move
  is not caught or alone; it is joined. The bunch's answer to an attack that works is to ride with it.
- **The player's seconds:** an attack from second wheel puts the player in a move for 60 to 77 s of a lap on the flats
  and taper (about a quarter of the race), from mid-bunch 15 to 62 s, past the KOM 4 to 47 s. In ordinary races the
  competent persona is in a move 9 s a lap on average (1 to 14 s by wind: northerly, 1 s), the casual persona
  under 1 s (it makes 7 of 147 moves).
- **The panel:** a lap shows CHASE ON for 18 s (competent) or 13 s (casual), BUNCH HESITATING for 31 s or 22 s and
  BLOCKING for 3.5 s: a line is up for about a fifth of the lap (competent) or a sixth (casual). BLOCKING is up for
  1.4 to 6 s a lap.

## Caveats

- The attack rows count a move holding the player after the attack began, which includes a move the field would
  have formed anyway (ordinary races put the competent persona in a move in 71 of 160 races). The study does not
  isolate what the attack adds over riding on; that is a paired study, not asked for.
- "Survives" counts a move that became the race: it is not a rider alone in front. If "away" is meant as ahead of
  the whole field to the line, no legal attack did that on this course in these 960 attacks.
- The persona's boosts at the attack are whatever the roster and the race gave it (2.2 to 3.1 on average): it is the
  honest in-place attack, not three guaranteed boosts. Races in which the position never came (first or last on the
  road) are not attacks and are not counted in the rates (`began`). In 12 second-wheel races the player was already
  in a move when the attack began; they are left out of formed, caught and survives.
- Seeds 1 to 40 only (the pinned set). No fresh-seed repeat: nothing here is a gate.

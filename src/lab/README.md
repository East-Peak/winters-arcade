# Balance lab

Measures the game; never changes it. Nothing here edits a rule or a tuning number, and
nothing in `src/lab` is imported by `src/main.ts` (a test pins that, so the bundle is
unchanged). No game code was touched.

```
npm run balance                                   # everything, 500 races each, ~2 min on 8 threads
npm run balance -- --only targets                 # just what the targets table reads
npm run balance -- --scenario drop-4-summit,ablate-cups   # just those scenarios (and any --persona named)
npm run balance -- --races 100 --seed 7           # quicker / another seed
npm run balance -- --persona casual,expert --only personas
npm run balance -- --set GAME.chase.bonus=0.6 --set TUNING.draft.maxReduction=0.35 \
                   --set ROSTER.diesel.strength=1.05 --set ROSTER.feather.attackBy=-460,-90,-130
npm run balance -- --json out.json [--raw]        # machine-readable; --raw adds every race record
npm run balance -- --check                        # exit 1 if an ENFORCED target misses (a full 500-race run, ~80 s)
npm run balance -- --workers 1                    # in-process; the result is identical on any count
npm run balance -- --course winters --only personas --races 20   # the full lap (no targets yet: not with --check)
```

Code: `rng` (seeded streams) · `variation` (per-race field) · `bots` + `personas` (the
riders) · `incidents` · `play` (one race → one `RaceRecord`) · `scenarios` · `metrics` ·
`targets` (the table; **`ENFORCED_TARGETS` is the list `--check` enforces**) · `report` ·
`plan` (jobs, seeds) · `cli`; `scripts/balance.mjs` loads it through Vite SSR and runs the
jobs on worker threads.

## Riding styles (`npm run styles`)

Exploit probes, not personas: `src/lab/styles.ts` scripts four styles on the competent rider's
skill (`honest`; `shelter-crosser`, which rides over the yellow line whenever it is faster or
more sheltered; `wheel-sucker`, which never takes the wind and sprints at the end; `attacker`,
which fires every boost from 10 s on and pushes all race). `npm run styles -- [--races N]
[--seed N] [--course slice|winters] [--style a,b] [--set path=value]...` plays each over many
seeds on each course against the normal field and prints win rate, mean place, busts,
disqualifications, seconds over the line and seconds with no draft. It measures only. The
properties that must hold are pinned in `styles.test.ts`.

## The league (`npm run league`)

Three layers, each usable alone. All of it lives in `src/lab/league`; `scripts/league.mjs` is only
threads and files. It measures and proposes: it never edits a tuning number, never calls an outside
service, and writes only under `league-out/` (git-ignored).

```
npm run league -- measure                         # every style, both courses, 100 races: a table + JSON
npm run league -- measure --style honest,attacker --course slice --set TUNING.effort.attackPower=1.5
npm run league -- search                          # the slice attacker, about an hour on 4 threads
npm run league -- search --candidates 300 --finalists 5 --seed 2     # a night
both take: --field N --laps N --workers N (at most 4) --out folder --seed N
```

**1. Measure** (`quality.ts`, from a `RaceRecord` and the `RaceTrace` that `trace.ts` collects through
`onStep`). Ten numbers a race:

| number           | definition                                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| place            | the rider's classified place (penalties counted, a disqualification last)                                                                                             |
| busts            | times the ref busted the rider                                                                                                                                        |
| lead changes     | a different rider takes the front and holds it 0.5 s; from the start until the first rider is across                                                                  |
| contenders       | riders within 2 s of the leader (leader included) as the leader reaches 1,000 m to go (half distance on a shorter race); gaps are metres over the leader's speed      |
| decided at       | metres from the line where the first rider across took the lead for good (the whole distance if they led from the start, 0 if they came past in the last half second) |
| win margin       | second place's classified time minus the winner's                                                                                                                     |
| podium gap       | third place's classified time minus the winner's                                                                                                                      |
| bunch, solo, off | the rider's race as three shares that sum to 1: in a group of two or more, alone, and off the back (1.5 s or more behind the group ahead)                             |

The table has one row per course and style: win %, `share` (win rate × field size: 1 is one rider's
fair share), podium %, mean place, mean lead changes, `open %` (races with three or more contenders),
the medians of decided-at and the two gaps, the mean state shares, busts a race and DQ %. A scripted
style may win at most 2.1 shares (`fairLimit`: 35 % of six, the number `styles.test.ts` pins).

**2. Search** (`knobs.ts`, `problems.ts`, `search.ts`). `KNOBS` is the list of numbers a proposal may
move, each with a safe range and a step; shipped values are read from the game. A `Problem` says which
rows to ride and scores a table against the shipped game's on the same seeds (lower is better; its
`violations` are the same thing in words). The search is seeded random search with successive
halving: N random candidates (one to three knobs each) ride the first rung's races, the best third
ride the next, and so on; then the best are trimmed (each knob put back if the loss is no worse
without it, then walked toward its shipped value while the loss is no worse), so what comes out is the
smallest change found. Same seed, same search, on any thread count.

**3. Judge** (`night.ts`, `pack.ts`, `narrative.ts`). The finalists and the shipped game are ridden
again on a holdout seed the search never saw, the frozen balance targets are checked under each
finalist (the same run as `npm run balance -- --check --set …`), and a few races are told as text
timelines, each seed twice: shipped, then proposed. Output, in `league-out/<problem>-seed<N>/`:
`README.md` (the ranking), `candidate-N.md` (one evidence pack each), `proposal.json`, `search.json`.

**Reading a pack.** Top to bottom: (1) "Reads as solved on the holdout races" and the frozen targets:
a candidate that breaks a frozen target is ranked last and is not acceptable as it stands; (2) the
knob table: is this a number the owner is willing to move at all; (3) before and after: the target
row must come down, the honest rows must not move, the full lap's open % and lead changes must hold;
(4) "What the search saw": if the holdout loss is far worse than the search loss, it was a lucky
pick; (5) the races: does the same seed read like a better race, or just a slower one. Accepting is
a normal racing change made by hand (the pack's last section lists the steps). Nothing applies itself.

**A night on the second Mac** (read `~/.openclaw/workspace/reference/compute-worker.md` first). The
repo is public, so the worker keeps its own clone and no claim is needed for a league run; use three
threads while other builders share the machine (the script never takes more than four):

```
H=tammypais@Matthews-Mac-mini-2.local; D=~/jobs/winters-arcade-league
git push origin league                                     # the worker rides a pushed commit
ssh $H "[ -d $D ] || git clone -b league https://github.com/East-Peak/winters-arcade $D"
ssh $H "cd $D && git fetch && git checkout <sha> && mkdir -p tmp && PATH=~/tools/node/bin:\$PATH npm ci"
ssh $H "cd $D && export PATH=~/tools/node/bin:\$PATH TMPDIR=\$PWD/tmp && \
  nohup caffeinate -i npm run league -- search --candidates 300 --finalists 5 --workers 3 > league.out 2>&1 &"
ssh $H "tail -3 $D/league.out"                             # progress; it says "wrote …" when done
scp -r $H:jobs/winters-arcade-league/league-out .          # the packs come home; nothing else does
```

Cost: a slice race is about 0.06 core-seconds and a full-lap race about 0.4, so one candidate-race
(all six rows) is about 1.4. Measured on the second Mac, three threads: 120 candidates, rungs
16/48/144, 3 finalists, 304 holdout races and three 500-race balance checks took 58 minutes (the
balance checks were 19 of them). 300 candidates and 5 finalists is about two and a half hours.

**Field size and laps.** `--field` and `--laps` go to every race (`field.ts`). Until the game has its
own bigger field, a field above six is the computer riders ridden again under new ids; a course that
is not a closed loop refuses more than its own laps. Limits scale with the field (`fairLimit`).

**Choosing knobs.** `--knobs path,path` searches only those. Two kinds are in `KNOBS`: numbers of
the shipped game, and `LAB.*` (`src/lab/policy.ts`), which is not the game at all: how the lab's
scripted riders ride (`LAB.reserve`, the Legs the skilled riders keep; `LAB.attackerReserve`,
`LAB.attackFirst`, `LAB.attackGap`, `LAB.attackSave`, the attacker style's policy) and one what-if
about a course (`LAB.slice.*`). A proposal that needs a `LAB.reserve` change means "the bots were
retaught": frozen targets measured with the old habit must be re-recorded.

**A fix must beat the best attacker, not one script.** The limit is the expert: a scripted style may
not win more than the expert rider does on the same course and seeds, plus 3 points (working
definition; without an expert row it falls back to 2.1 fair shares). The slice-attacker problem
rides a family (the script; attackers who keep 0.3 and 0.5 of their Legs; one who staggers its
boosts; one who saves two; and the two strongest an attacker search has found: wait 40 s then burn
everything, and sit on the wheels until 1,000 m out then go) and scores the best of them. To look
for a stronger one under a proposed fix, turn the search round: `search --problem
slice-best-attacker --set <the fix> --no-balance --knobs
LAB.attackSitUntil,LAB.attackerReserve,LAB.attackFirst,LAB.attackGap,LAB.attackSave`. `--set` on a
search is a tuning every race of the run rides under. A policy it finds that beats the family
belongs in `ATTACKERS` (`problems.ts`). `measure --problem slice-attacker --set …` rides the whole
family under any tuning in one table.

**The cup rule, and the options beside it.** `GAME.pickups.leaderTakes` ships at 2 with
`leaderClear` 0.3 (1 fed a solo attacker on the slice: 71-83 % wins, against 20-26 % at 0.3) and `respawn` 2 (the owner's ruling for the release: cups open in groups; the number
may move in a later tuning pass): when riders are together the cups stay open to the rider on the
front, so riders are pushed to lead; only a leader clear of the next rider by 0.3 s or more loses
them, so staying away is not fed. The league can ride the others: 0 the leader leaves the cups all
race long; 1 any rider takes a cup (the game before the rule); 3 and 5 a leader takes one only
under, or only at or over, `leaderBelow` boosts; 4 nobody takes one with a boost alight; 6 the
leader leaves them only until the last KOM; 7 the leader leaves them until the last KOM, then only
while on the front of a bunch (the rule of 2026-12-05). The lab's expert is taught the late attack
on the slice (`LAB.expertTiming` 1: hold every boost until 1,100 m from the line, then one every
4 s), a timing built for the old rule: it is a slice timing and poor on the full lap, so the full
lap's expert rides as before (it stacks its sprint); 2 rides it on every course, 0 on none. The
wind's matched experiment (`soloCost`) opens the cups to every rider: a rider alone is leading and
clear, so under the rule its two arms would differ in cups as well as in shelter.

**The slice with tactics (a what-if).** `--set LAB.slice.tactics=1` rides the slice with the full
lap's tactics (the riders care about a move, chase, bridge, block, hesitate, in their alliances);
`LAB.slice.care` and `LAB.slice.willing` scale each rider's own numbers and `LAB.slice.allies=0`
drops the alliances. It is a lab switch, off as shipped, and reads nothing on any other course.
Shipping it would be `tactics: true` in `src/track/courses/slice.ts` (and the scaled numbers in the
roster), which is the owner's to decide.

## Seeds and variation

- Race `i` has seed `deriveSeed(masterSeed, 'race', i)`. Roster, every bot's sloppiness and
  each incident derive from it, so a race depends on nothing else: same `--seed` ⇒ identical
  results on any worker count (checked byte-for-byte on the JSON). No `Math.random` in the lab.
- A scenario race `i` uses the _same seed_ as the undisturbed competent race `i` ("paired").
  Each source of bot randomness is its own stream drawn at a fixed rate, so a variant wobbles
  the same way as its baseline until its behaviour really differs.
- `variedRoster(seed)`: AI strengths × (1 ± 1.5 %) uniform; each attack point ± 40 m
  uniform, kept in order, the last (sprint) at least 50 m before the line; start slots:
  starting from ROSTER's order, each neighbouring pair swaps with p = 0.35, then with p = 0.1
  one extra swap of any two riders (the player's slot included). Built from `ROSTER` at run
  time, so `--set ROSTER…` carries through.

## What a bot sees

A bot returns a `Control` (`steer`, `action`, `push`; never `ease`) from a `BotView`:
`seen` = the whole race as it was _reaction-time_ ago (the field, cups, moto, the prompt on
the button, the player's own Legs shown on the HUD) and `now`, used only for what a rider
feels: own lateral position, speed, Legs, boosts, bottle. Reaction time per race = persona
mean × U(0.8, 1.2).

## Personas (`SKILLS` in `personas.ts` is the single source of numbers)

|                                           | first-timer                              | casual                                                                 | competent                                                                                                                                                                                                                                                                                                                                      | expert                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| reaction (mean)                           | 750 ms                                   | 350 ms                                                                 | 250 ms                                                                                                                                                                                                                                                                                                                                         | 150 ms                                                                                                                                                                                                                                                                                                                   |
| steer gain / lean against corner push     | 0.45 / 15 %                              | 0.9 / 70 %                                                             | 1.4 / 100 %                                                                                                                                                                                                                                                                                                                                    | 1.6 / 100 %                                                                                                                                                                                                                                                                                                              |
| stick noise (sd) / lane wander (OU sd, τ) | 0.15 / 0.8 m, 2.5 s                      | 0.08 / 0.3 m, 3 s                                                      | 0.04 / 0.1 m, 2 s                                                                                                                                                                                                                                                                                                                              | 0.02 / 0.04 m, 2 s                                                                                                                                                                                                                                                                                                       |
| lane                                      | 1.8 m                                    | 1.8                                                                    | 1.8                                                                                                                                                                                                                                                                                                                                            | 1.8                                                                                                                                                                                                                                                                                                                      |
| dropped presses (retry after 0.25 s)      | 35 %                                     | 15 %                                                                   | 5 %                                                                                                                                                                                                                                                                                                                                            | 1 %                                                                                                                                                                                                                                                                                                                      |
| bottle (chance it goes for it)            | 10 %                                     | 50 %                                                                   | 100 %                                                                                                                                                                                                                                                                                                                                          | 100 %                                                                                                                                                                                                                                                                                                                    |
| wheels                                    | none                                     | none                                                                   | sits in the draft of the nearest wheel 2–12 m ahead (lane = its lane; not a wheel more than 0.8 + 0.05 × gap m to one side), no push inside 3 m; pulls out to the freer side (1.3 m off its lane) and passes when held within 3 m for > 1 s, or when it wants to go (pushing a ramp, boost burning, last 350 m); then looks for the next wheel | same, lane within ±0.55 m of it; wheel up to 1.0 + 0.06 × gap m aside; pulls out after 0.6 s                                                                                                                                                                                                                             |
| cups                                      | none                                     | ≤ 20 m ahead and ≤ 0.5 m aside                                         | ≤ 25 m, ≤ 1.5 m                                                                                                                                                                                                                                                                                                                                | ≤ 45 m, ≤ 3 m                                                                                                                                                                                                                                                                                                            |
| inside lines (right bend / left bend)     | none                                     | none                                                                   | 2.9 m / 0.8 m                                                                                                                                                                                                                                                                                                                                  | 3.25 m / 0.2 m                                                                                                                                                                                                                                                                                                           |
| push                                      | random bursts 0.8–2.5 s every 6–16 s     | alternating 5–9 s on / 4–8 s off while climbing                        | ramps (grade > 5 %): start at Legs > 0.35, stop < 0.08; all-out in the last 350 m                                                                                                                                                                                                                                                              | same                                                                                                                                                                                                                                                                                                                     |
| boosts                                    | 0–2 at random race times (p 0.3/0.4/0.3) | answers a nearby attack (70 %), and one at a time from the red kite on | answers an attack when > 2 boosts held; fires its boosts (up to 3) one after another from the distance `speed × 4 s × boosts × 1.05` out, each as the last burns out, so the last ends at the line                                                                                                                                             | answers an attack when > 2 held (reserve 2, as the competent: it keeps two for the sprint, and stacks up to three there); takes the KOM (boost if a rider is within 12 m ahead or 8 m behind in the 110 m before the summit); deliberately stacks them all in the last `4.2 v + 5` m, so the stack burns out at the line |
| min press gap                             | 0.5 s                                    | 0.45                                                                   | 0.3                                                                                                                                                                                                                                                                                                                                            | 0.12                                                                                                                                                                                                                                                                                                                     |

**Primes and pads (`winters` only; the slice has neither, so the `slice` ride is unchanged).** `SKILLS.primes`
and `SKILLS.pads`; cups keep their rows above (a cup nearly in line is still taken).

|                     | first-timer        | casual      | competent                                                                                      | expert            |
| ------------------- | ------------------ | ----------- | ---------------------------------------------------------------------------------------------- | ----------------- |
| sprints for a prime | never              | never       | holds 3+ boosts (two stay for the finish) and is within 30 m of the front at the bell          | same, within 45 m |
| boost near a pad    | lights where it is | where it is | an answer that would land short of a pad within 100 m is held until it lands 10 m into the pad | within 150 m      |

The press for a prime is `GAME.prime.sprintLead` (60 m) before the line, once per prime. `flags.prime:
'ignore'` turns the habit off; `'sprint'` forces one boost for the first prime whatever the persona.

Nobody presses for the bottle (the hand-up is automatic): wanting it means steering to the
soigneurs' side, so a bot that doesn't may still get one by luck. A bend's inside line is blended in over curvature 0–0.005 /m, looking `12 + 0.4 v` m ahead.

Degenerates: **sit-in** zero input. **masher** holds push and presses every step; lane 1.8,
gain 1, no lean. **shoulder-cutter** rides d = +4 m (the dirt) on the inside of right bends
(curvature > 0.002) and a legal 1.8 m everywhere else: never over the line, never the outside shoulder. **cup-hunter** steers for the next cup
ahead whatever its lane, presses whenever it holds a boost, no push. **line-crosser** rides
d = −1 m through left bends, 1.8 m otherwise, ignores the ref. **sly-line-crosser** does the same
only while the moto is out of bust range, more than `TUNING.centerline.motoRange` (40 m) away, and is back on the legal side
when it is closer. `degen.linecrosser` takes the worse (higher win rate) of the two. **legal-rider** is the sly line-crosser that never crosses; run on the same seeds it is the control for the info row `degen.slygain` (what crossing unseen is worth, in seconds and podium rate).

## Metrics (`metrics.ts`)

- Classification is `results()`: penalty seconds count; a DQ ranks last. **Finish rate** =
  status `finished` (not DQ/DNF). **Last place** = place 6 (so a DQ is last). **Gap to
  winner** = player's total time − winner's, finishers only for median/p90; **within 8 s** is
  a share of _all_ races (a DQ is outside).
- **Lead changes**: leader = rider furthest along; a new leader counts once they have held
  the front for 0.5 s; counted from the start until the first rider crosses the line.
- **Bunch / solo / off the back**: `raceSituation` sampled every 0.1 s while the player
  races: off the back = `offTheBack` (≥ 1.5 s behind the group ahead); else bunch = the
  player's group has ≥ 2 riders (groups: ≤ 1 s between wheels); else solo.
- **1st-to-3rd margin**: third place's total time − first's (needs 3 finishers).
- **Boosts / cups** per rider: `attack` events (a boost that lands, AI after their wind-up)
  and `pickup` events. **Shoulder seconds**: time with `offRoad`. Bale hits: `crash` events.
- "Races the player doesn't win → who wins": share per AI rider among races where the
  player is not first; pooled over first-timer, casual, competent, expert.

## Scenarios (all the competent bot)

- **Dropped X s at P** (X ∈ 2, 4, 8; P = 500 m, the summit 1100 m, the red kite 1585 m). The
  first step the player's `s ≥ P`, `raceSituation` gives the player's group; the _tail_ is the
  rearmost rider of that group, **the player included** (a player already at the back drops X s
  further). The player is placed at `tail.s − X × tail.v` (X seconds at the tail's speed), given
  speed `tail.v`, keeps lane, Legs, boosts, bottle; if that is on top of another rider (within
  1.3 bump lengths and 1 m aside) they slide back 2.5 m at a time (hence a gap set of 2.04 s
  at times). Their perception history is reset (the jump is seen at once). The moto keeps its
  offset, as the sim moves it with the player.
- **The group the gap is measured against**: at the moment of the drop, the other riders of
  the group the player was riding in (`raceSituation`'s group, ≤ 1 s between wheels). **Gap** =
  the player's total time (penalties included) − the MEDIAN total time of those riders
  (from `results()`), floored at 0; it is printed (with the old "within 1.5 s of the median" share) as a diagnostic, not enforced. **Recovered to the rear of the original group**
  (what `back.summit4` and `back.p500x8` enforce): the player finished legally (not DQ/DNF) no later than the
  reference group's lower-80th-percentile finish time plus 1.5 s. Sort the reference riders' valid finish times
  ascending; with n ≥ 2 the rear is rank `1 + floor(0.8 × (n − 1))` (1-based; `rearOfGroupTime` in `drop.ts`). A DQ or DNF reference time is
  left out. Fewer than two valid reference finishers is NOT recovered, and the number of those races is printed
  ("thin ref races"). It is not proof of rejoining a coherent bunch. If the player
  was alone when the drop triggered (a group of one) the reference is the nearest group ahead
  (behind, if they led alone); the share of drops where that happened is printed ("alone %"),
  as is the dropped-from group's size. Cost, podium rate and final place are over all races.
- **Bust once**: on the descent (≥ 120 m past the summit), the first time the moto is watching
  and within 45 m, the bot steers to d = −1 m (over the line) until the ref busts it: the real
  rules, hold and penalty. Fallback (the sim's own `bust()` at 1900 m) exists and is counted
  as "forced"; it never fired in the baseline. **Bale**: inside the first bale row (right
  side, from 20 m in) the bot steers hard right until `crash`. Cost = paired finish-time
  difference (penalty seconds included), over pairs where both finished.
- **Ablations**, all by policy (the control, not the rules), cost = paired mean/median
  finish-time difference vs the same seed undisturbed; `Δ podium` / `Δ win` (percentage points vs the undisturbed competent) are printed beside it, information only. `mech.cups` passes on time (0.5–4 s) **or** on win rate (the competent bot avoiding cups costs it ≥ 10 points), and prints both. Time alone can hide a mechanic that works by denial (the front rider taking the cups starves the field), but a win-rate drop is a weak reading (races are decided by under a second, so nearly any ablation moves it ten points): a pass on it alone prints as `PASS*`, with a note under the table giving the time cost, and is counted apart ("24 PASS, 1 PASS on a moved target, 3 MISS"). The targets use the **mean**; the
  median is printed. **No draft**: wheel-following off and the bot steers 1.1 m clear of
  every wake (riders 0.5–10 m ahead); residual wake time is printed. **No push**: never holds
  push. **No boosts**: never presses for a boost (still takes the bottle). **Avoiding cups** (`ablate-cups`): the competent bot alone stops
  seeking cups and steers 1.3 m clear of cups ahead, so its steering changes too; the cups stay on the
  course and the rest of the field still takes them. It is not a course without cups. **No corner-cutting**: rides the middle of
  the legal lane, 1.6 m, instead of the inside lines.
  Extra row, not a target: **no draft (rule off for everyone)**, a lab-only override
  (`TUNING.draft.maxLateral = 0` for that race, restored after). It exists because the policy
  version also changes where the bot rides.

## Targets

One id per clause (`first.finish`, `casual.podium`, …, `mistake.bale.podium`); `PASS`/`PASS*`/`MISS`,
`SKIP` when what it reads was not run (never a failure) and `INFO` (cup-hunter only).
`--check` exits 1 if any enforced id misses (`PASS*` is a pass); edit `ENFORCED_TARGETS` in `targets.ts`.
It enforces 25 targets at their written thresholds. Two of them, `field.min` and `mech.cups`,
miss at twelve riders and ship as accepted exceptions (2026-12-07) at their unchanged thresholds: they are **open, pinned** (`OPEN_AT_TWELVE` in `targets.ts`),
each with a named follow-up (`start-order fairness + field retune`, `cup value at twelve riders`).
`back.summit4` and `back.p500x8` were restated on 2026-12-07 to the rear-of-group measure and are enforced for real:
measured at 500 races, 55.6 % and 92.8 % (the old median readings, kept as a diagnostic, were 19.6 % and 68.6 %).
`--check` prints each pin as `OPEN ... ACCEPTED EXCEPTION (2026-12-07, twelve riders)` with the wanted target, the pinned number and the follow-up, does not
fail while the reading is no worse than the pin (a partial improvement that still misses passes without re-pinning),
fails if it gets worse (a pin may also carry a `ceiling`: `mech.cups` mean cost above 4 s counts as worse, not improved),
and fails (telling you to remove the pin) if the target is met. Tuning changes that make a pinned
reading worse must be fixed or re-pinned. `--check` also fails when an enforced id has no result, or a result
that is not a finite number (`invalidEnforced`). Three are left out because
they were accepted as needing a mechanic, not more numbers, and still print as `MISS`:
`back.kite2top3`, `mech.cut` and `mistake.bust.podium`. A full check is 500 races of every
persona and scenario: about 80 s on 8 threads (79 s after the poke-fixes merge), so it is **not** part of
`npm run verify`; run it after changing anything in `src/game/ai.ts`, `src/game/config.ts`,
`src/game/roster.ts` or `src/sim/tuning.ts`. The seeded, statistical guards that are fast enough
(bottles over varied rosters, doors, effort over paired seeds) are ordinary tests in `src/lab`.

## Primes (Goal B3)

- `flags.prime`: `'sprint'` makes the lab rider light one boost `GAME.prime.sprintLead` (60 m) before the
  course's first prime; `'ignore'` (and no flag) does nothing for it. Either way the rider takes the prize
  if it happens to be first across. `start: { matches }` gives the lab rider that many boosts to begin with.
- Each `RaceRecord` has `primeWinners` (roster index per prime, in order) and `primePaid` (boosts the
  primes actually paid the lab rider, under the carry limit).
- `GAME.prime.boosts` is the prize, a named number the lab overrides (`snowballProofs.test.ts` sets it to 0
  and to 3). Set it back: the proofs do.
- `snowballProofs.test.ts` is "no snowball": paired arms over 25 seeds in each of calm and the three winds. Both
  arms put the lab rider on the front of the bunch at the first prime's bell (`front: { atPrimeBell: true }`,
  `ahead` metres in front of the leader, 12 by default) so it can win the prime. The three-boost control is still
  marked `it.fails`: a finding about the game (see the test).

## Wild cards (Goal B3)

- A `winters` race has two wild cards, drawn at the title from the race seed: the surprise prime's place and
  what the feed bag holds (`src/track/wild.ts`, each on its own seeded stream, the wind's untouched). `playRace`
  rides the draw of its own `seed` (the same function the title calls), so every lab race is repeatable;
  `wild: { surprise, musette }` names them instead, as `wind` names a wind. The slice draws none.
- Each `RaceRecord` has `wild` (what the race was ridden with) and `primeIds` (the showing each `primeWinners`
  entry was: `prime-flats#0`, `prime-surprise#0`, ... in the order won). `primeWinners[0]` is still the first
  set prime: the surprise prime stands no earlier than 1,650 m.
- The personas know the surprise prime only from its bell, as a set prime (`racePrimes`, gated by the bell). In
  `decisions.ts` its bell and line are decision points only in a race that drew one; the gate also holds with
  them left out of the list (`without: ['surprise-bell', 'surprise-prime']`), so it never depends on where it fell.
- The pad and selective-late proofs (`padProofs`, `selectiveProofs`) build their own races by hand and have no
  wild cards: they measure one rule, not the lap.

## The B3 proofs and the report table

- `decisions.test.ts` (something to decide: zero gaps over 20 s, cups-out and pads/primes-out controls),
  `snowballProofs.test.ts`, `selectiveProofs.test.ts`, `padProofs.test.ts`, `finishable.test.ts` (the one place the
  3.5 to 5.5 minute band is held for the lap; the shoulder-cutter's gap is marked there).
- The report table (lap times per persona per wind, the 20 s list, prime winners, pad use): run
  `B3_REPORT=/tmp/b3.md npx vitest run src/lab/b3Report.test.ts` (a markdown file, and the numbers as JSON beside it).
  It also tabulates the wild-card draw over 1,000 seeds (the musette near 600, 300 and 100; where the surprise prime lands).
  The pad margin comes from `PAD_REPORT=/tmp/pads.json npx vitest run src/lab/padProofs.test.ts`.

## Cats Hill mega-pack experiment

On a running local game, open
`http://localhost:5173/?probe&course=cats-hill-classic&field=30&laps=3&seed=1`
(or `field=40`). `probe` permits loading the inspection course in a built page; the
normal title remains. Use a non-touch desktop viewport at least 768 pixels wide.
Touch/narrow page loads reserve twelve riders; reload after moving to a desktop.
The viewport is checked again when a new race starts. Resizing never removes riders
from a race in progress. Other courses use twelve when the requested field is 30/40.
Without those exact field values, existing field selection is unchanged.

The added names `Rider 21` through `Rider 40` are placeholders for the owner to name
(`placeholder: true` in the profile). The fixed roster uses a separate deterministic
hash stream for small archetype jitter, existing alliance kits and their seeded looks.
Restart/replay retain that roster. This is unbalanced experimental opposition.

`node scripts/mega-pack.mjs --smoke` reports JSON lines: three short 1,000-step
measurements after warmup for 12/20/30/40 riders, straight and dense-corner inputs;
then twenty expert-bot seeds per size on the actual three-lap Cats Hill course;
then CPU rider geometry bounds. Omit `--smoke` for timing and geometry alone.
The loader is Vite SSR, with no build, browser or network listener. It does not run
balance targets, record goldens or change tuning. Timing repeats a fixed input so
contact cannot disperse and make the dense workload cheaper. It excludes bot/render
cost, is not an FPS measurement, and does not represent every tactical state.

The smoke observes every step, including settlement, and requires actual finish
stamps for every rider (not projected results). A stall is contiguous progress below
1 m/s; shoulder duration is the longest contiguous AI excursion. Seeds change the
expert player's controls; the opponent roster, grid and calm course weather stay
fixed. Winner shares are information, not acceptance targets. Geometry bounds count
six near actors, all remaining far bodies, all wakes and batched shadows; scenery
and actual GPU timing still need a browser play-test.

### Opt-in yellow-line gamble study

`node scripts/ref-gamble-study.mjs --benchmark` times exactly three races,
seed 1, gamble mode (boxed-in attacker, legal attacker, cue-aware camper). It does not run the sweep.
Node 24 and the existing dependencies suffice on Linux; Vite SSR loads TypeScript,
with no build, browser, rendering, or golden hashes. Linux execution is not yet verified.

Run paired seed shards using the same source checkout:

```sh
node scripts/ref-gamble-study.mjs --seeds 200 --shard 1/4 --course winters --out /tmp/ref-1.json
# Repeat with 2/4, 3/4, 4/4 on other workers.
node scripts/ref-gamble-study.mjs --merge /tmp/ref-1.json /tmp/ref-2.json /tmp/ref-3.json /tmp/ref-4.json --out /tmp/ref-merged.json
```

Each seed has twelve arms: classic/gamble × careless/cue/legal/boxed/legal-attacker/camper.
Course defaults to `winters`; any course ID is accepted. The slice has no active
blocks (tactics are off), so use a course with tactics to measure formations. Existing files are never overwritten. Merge
requires all seed arms, all shards, matching settings and matching source fingerprints.
One process per shard; no worker pool. At 200 seeds this is 2,400 races per course.

The three original study riders (careless/cue/legal) use the same lane controller and no boosts. Every
10 seconds they have a 2.5-second passing opportunity. Careless ignores the moto;
cue follows the displayed gamble rule (CLEAR and RECEDING); legal stays at 1.8 m.
Classic/cue is a synthetic geometry-only comparison (40 m reach plus half a second
of maximum closing speed), not a claim that the shipped classic UI exposes these
words. Its unseen warnings and suspicion remain active. These study personas do
not replace the existing lab personas or retune any shipped target.

An eligible excursion accumulates more than 0.5 seconds past −0.3 m using the rule's
decaying clock. The first lesson and held starts are excluded. Dithering is one
excursion until the clock drains; repeated busts within it count once in catch
rate but all count in busts/race. Open eligible excursions at DQ/finish are included.
The table reports eligible/caught denominators, busts/race, DQ and win rates, and
paired legal-minus-crosser finish seconds including penalties. Time gain includes
only pairs with two actual finishes; the pairs and excluded counts expose censoring
(DQ/timeout/projected finishes have no invented time). Interpret gain alongside DQ.
The 5% absolute win-rate cap is the existing `degen.linecrosser` threshold, shown
for each crosser; the worse crosser must pass. This comparison is descriptive for
these new personas, not a recalibration or a substitute for the balance suite.

Play-test with `?ref=gamble` (preserved when starting/restarting or changing course).
Omit the parameter for the shipped rule. Config `REF_RULE.mode` remains `classic`.
The cue warns of sight within 0.5 seconds at the current measured relative speed;
it is not a promise that a longer pass stays clear. The immediate paint cue starts
at the tire crossing zero; enforcement still starts beyond −0.3 m for over 0.5 s.
All new UI copy is placeholder: CLEAR, APPROACHING, WATCHING, AHEAD, BEHIND,
CLOSING, RECEDING, STEADY, OVER THE LINE, BUST · YELLOW LINE, FREE LESSON,
YELLOW LINE. Phone layout still needs visual inspection at 320 px portrait and
844×300 landscape; browser checks were prohibited for this slice.

The new `boxed`, `legal-attacker`, and `camper` riders share lane seeking, resources,
push and normal attacks. `boxed` crosses only after the internal physical boxed-in test and the displayed
(two-second warning) CLEAR cue, launches only once laterally clear, and returns
into an open gap after passing its original blockers. `legal-attacker` takes a real
legal corridor or waits. `camper` initiates the same escape but stays outside until
the cue ceases to be CLEAR. No persona gets power or contact exemptions.

The second table reports occupied opportunities per race, boxed seconds per race,
escape-and-return speed, and opportunities without a completed return (including
waiting, held, superseded and unfinished attempts). A later distinct box starts a
new attempt; it does not retroactively count a return for the earlier one. An opportunity is a rising internal `boxedIn` state after at
least 0.3 seconds unboxed; sustained boxing counts once. A successful escape has
crossed, passed every body initially ahead within 12 m, and returned to legal tarmac
without being held. At ten seconds after return, paired same-seed/same-mode samples
compare progress and place against `legal-attacker`, subtracting the difference at
the opportunity's start. Seconds are the distance advantage divided by the legal
rider's speed at that follow-up (floor 1 m/s). Missing start/follow-up samples are
excluded explicitly; no finish or timeout projection fills them in.

Finish gain is legal minus subject time, including penalties, conditional on the
subject having an opportunity and both actually finishing. These are paired race
outcomes, not forced identical formations: behavior can change later traffic.
Camper-minus-escaper uses the same seed/mode and opportunity-bearing escaper races;
positive means timely return won. All denominators and exclusions are shown.
Targets are 1–2 opportunities/race, 1–2 seconds OR 2–3 places per return, 1–3 seconds
finish benefit, no camper advantage, and the existing absolute 5% crosser win cap.
No result from a three-race timing run establishes these targets.

Only gamble mode forms a row during an allocated block or when the player's bunch
hesitates behind a move. A visible boosted rider with ten meters of separation can
trigger it before the tactical move's 1.5-second confirmation. Riders already
attacking or in the move are not recruited. Four or five field riders must be in
the player's connected bunch, 2.3–30 m ahead; four bodies still have to close the
entire legal lane through the same contact geometry.

The row assembles for at most eight seconds, then holds for 3.5 continuously
occupied seconds, with a four-second cap on total closure if it opens and reforms. It aligns to the actual bodies' center and pace using steering,
push and easing, with ordinary braking/contact; there is no placement or speed cap.
A 65-second cooldown and two-attempt limit remain. Starts reserve assembly/hold
road before the last-600-m cutoff. An incomplete assembly is not an opportunity.
The internal `boxedIn` state still requires actual corridor closure and impeded
progress for 0.3 seconds. The shoulder retains its normal cost. The HUD has no
boxed-in label.

The three attacker personas ride the legal lane in the bunch, save a match when
answering a departing move, work back when dropped, and seek a way forward when a
move goes. They share resources and ordinary controls; only escape permission and
return timing differ. A departure and its later tactical confirmation are one
response. The same-seed comparisons remain observational: an earlier escape can
change later traffic. Report completed-return denominators and missed targets,
not only opportunity averages.

## Leader pickup rule study

`node scripts/leader-rule-study.mjs --shard 1/32 --seeds 200 --out leader-01.json`

Run once per shard, using indices **1 through 32**. `--seeds` is the total seed
count, not a per-shard count: shard i/n owns seeds i, i+n, i+2n, etc. Every owned
seed runs three arms (shipped mode 2, free pickups mode 1, and free pickups plus
existing chase tactics) across all four release courses, all 11 personas and five
styles, and the four existing `studyWinds()` settings (calm, prevailing, strong,
northerly). These are controlled wind experiments, including on normally calm
courses; they are equally weighted, not sampled from course weather frequencies.
At 200 seeds this is **153,600 races**. Shipped/off arms change only
`GAME.pickups.leaderTakes` temporarily through the existing override API, restored
in `finally`. The third arm uses the same race-local `leaderFreeTrack` option as
the browser: mode 1 pickups and `tactics: true`, retaining existing alliances,
move detection, allocation, and come-through logic. No AI numbers are retuned.

For the bounded local comparison:

```sh
node scripts/leader-rule-study.mjs --mini true --seeds 30 --out /tmp/leader-mini30.json
node scripts/leader-rule-study.mjs --merge /tmp/leader-mini30.json
```

This is 2,160 races: slice and Winters × four winds × attacker, competent, and
first-timer × three arms × 30 matched seeds per cell. Mini/full results cannot be
merged together. Other personas and courses are not sampled.

To play-test, add `?leader=free` to the local game URL (or `&leader=free` when
other parameters are present). It works without `probe`; choose the course on
the title screen. Remove the parameter to restore shipped behavior. The option
follows course/lap changes, keeps clear-leader cups solid, suppresses the existing
denial explanation, and stores best times separately. It adds no display strings.

Each process uses one CPU core. On a four-core Linux machine use four concurrent
shard processes; 32 shards divide the work over eight such machines (or eight
waves on one). Use Node 24 and `npm ci` with dev dependencies. No browser, GPU,
Vite build, global TypeScript loader, or macOS program is needed. The script uses
Vite's in-process SSR loader, just like the existing balance scripts.

Merge **all** shard outputs using the identical source tree:

```sh
node scripts/leader-rule-study.mjs --merge leader-*.json > leader-comparison.txt
```

Merge rejects missing/duplicate races and shards, different seed counts or shard
counts, and different source fingerprints. Output creation refuses to overwrite
an existing file. Each JSON includes the full lab `RaceRecord`, the matrix key,
winner identity/persona, winner matches burnt, actual winning time and 1st–2nd
margin, plus observations. A timed-out or projected finish remains visible in
`record.timedOut` / `record.projected`; a projected top-two margin is null.

Measurement definitions:

- Clear-leader time and pickups: post-movement lead over second place, divided by
  the leader's speed (minimum 5 m/s), at least the rule's 0.3 s threshold. Only
  road-cup events count; primes and feed-zone bottles do not. Largest leader gap
  uses the same definition. These measures stop at the first legal finish. The final fractional step uses
  its opening state; post-crossing cup events are excluded.
- Moves: the existing `stepMove` detector, sampled every whole second, running
  read-only even on the short course where tactics ship disabled. A move forms
  above 1.5 s from the field's biggest group, contains fewer than half the field,
  and is caught below 1 s. `initialSize` distinguishes solo from small moves;
  each episode records its members, largest field gap, formation/end times and
  outcome. A live move survives if one of its current members crosses first.
  Unfinished episodes are censored, never counted as surviving. Break survival
  is surviving **episodes / resolved episodes**, pooled over personas and winds;
  censored episodes are counted separately.
- Chase seconds: elapsed race time with at least one assigned `chase` role, not
  rider-seconds and not bridges; stops at the first legal finish. Winner matches
  use attack events through settlement, stopping each rider's count at its finish.
- Tables pool winds equally. Cup-hunter dominance means player win rate. Novice
  means `first-timer`. Requested metrics without matching targets show INFO.
  Existing target rows use `targets.ts` unchanged; its cup-hunter threshold is
  informational even when labeled PASS/MISS. Its margin target is the **median
  1st–3rd gap in competent races**, not the mean 1st–2nd winning margin. Berkeley
  and Pescadero comparisons are labeled uncalibrated reference comparisons.

`node scripts/leader-rule-study.mjs --benchmark` runs exactly three races: a
short-course default race, its observed mode-2 counterpart (asserting identical
serialized `RaceRecord`s), and an observed Pescadero mode-1 race. It prints timing
and diagnostics, not a sweep. These three timings are not a matrix-weighted
estimate. Identical seeds are deterministic within a runtime/platform; this does
not promise Apple/Linux bit-exact floating-point races (the goldens do not).

## Cooperation play-test

Add `?cooperation=1` (or `&cooperation=1`) to the local game URL. The option survives
course/lap changes and replay, uses the game's race seed, implies free leader pickups,
and has its own best-time storage. Removing it restores the shipped path. No strengths,
abilities, attack scripts, goldens or balance targets are changed.

Both break and bunch use the same seeded work/sit decision every three seconds. A local
queue rotates after four actual exposed pushing seconds (or twelve seconds unable to
complete a turn); a sitter follows, and a group with no worker eases. A separate seeded
trial can restart a stall. Actual exposed pushing, including manual player work, earns
reciprocity; fair-share work owed while a group rotates counts against persistent sitters.
The player keeps manual control. Late break defections spend ordinary matches. The
existing tactic line counts riders who physically pulled in the last twelve seconds;
three one-time radio placeholders are spaced at least twelve seconds apart.

Run the bounded paired experiment without a browser or build:

```sh
node scripts/cooperation-study.mjs 30 /tmp/cooperation-study.json
```

The output file must not already exist. This runs **1,020 races**: 840 arranged scenarios
(two courses × four break sizes × committed/mixed/refusing × 30 seeds, plus solo organized
and refusing-bunch controls), and 180 whole attacker races (two courses × shipped/free/
cooperation × 30 seeds). Every cell uses seeds 1–30. Scenario wind is calm, with no wild
cards; whole races use the lab's normal wind/wild defaults. Results are exploratory point
estimates, not a retune or a release gate.

Arranged scenarios use twelve varied stock riders, an opening front-to-front gap of 50 m,
3 m spacing and 1,000 m remaining. Scripts already behind the starting position are marked
spent; remaining scripts, strengths, feeds and pickups stay active. `committed` forces the
front group's willingness to one, `refusing` to zero, and `mixed` uses natural incentives;
the following groups use natural incentives in all three. The organized control forces
both sides to one; the refusing-bunch control forces only the following groups to zero.
Legs still limit work and trial pulls remain possible. These are interventions on local
group decisions, not permanent identities after a catch or split.

- Survival follows the **first detected move episode**, using the existing move observer:
  riders can join or be dropped; a member of the still-live move must cross first. A former
  break member winning after a catch is recorded separately and is not move survival.
- Catch time is first physical contact (at most one second at the chaser's speed) between
  an original break member and an original chaser. This includes a bridge, so contact can
  coexist with move survival. Mean catch time includes only contacted runs.
- Pull shares sum actual exposed pushing seconds in roster order during the first move's
  live window. Queued willingness is separate (`maxWorkers`), never an actual-pull count.
- Stall share includes entire zero-worker episodes lasting at least six seconds, divided
  by live-move time. The arranged scenario observes the largest group containing original
  chasers; whole-race observations use the largest group outside the detected move and
  stop at the first finish. An assigned worker who fails to reach the front is not counted
  as a zero-worker stall.
- The three fast physical proofs use equal-strength fixtures, no scripted attacks, no road
  cups and initially empty matches, isolating cooperation from roster advantages. The
  sweep does **not** use those fixtures. `src/lab/cooperation.test.ts` also checks default
  record byte identity before/after an opt-in run. Goldens remain the historical guard.

Provisional comparisons: organized solo contact ≥80%; cooperating-three survival 30–70%
and ≥30 percentage points above refusal; natural bunch stall share 5–25%; whole attacker
wins 10–35% on each course. The existing-ally protection uplift of ≥20 points requires a
separate paired ally ablation and is not estimated by this matrix. No team feature is added.

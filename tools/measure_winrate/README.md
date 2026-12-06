# measure_winrate

Measures how far simulated players get through one day's dungeon, so a tweak to the game can be checked for unexpected
changes in difficulty. It does not change the game and nothing in the game uses it.

```
node tools/measure_winrate/winrate.mjs [--date YYYY-MM-DD] [--runs 2000] [--sigma 125,150,175,200] [--jobs 8] [--out runs.html] [--save before.json | --compare before.json]
```

| Flag | Default | |
| --- | --- | --- |
| `--date` | today (game date) | the dungeon to play |
| `--runs` | 2000 | how many simulated players for each timing error |
| `--sigma` | 125,150,175,200 | timing errors to try, in milliseconds (the spread of a normal curve); one or several, comma-separated |
| `--jobs` | one a core | how many workers play runs at once; the numbers are the same whatever it is |
| `--out` | `runs.html` | where the charts go (open it in a browser) |

For each timing error it prints the win rate (with a 95% interval), the median death point, and the share of runs still
going at each 10% of the way. It writes one HTML page of charts: hearts left (up) against how far through the dungeon
(across), dashed lines at the troll, demon, lich and dragon. The first chart has every timing error on it, one colour
each: thin, faint lines for single runs and a thick line in the same colour for that error's average. After it comes one
chart for each timing error (green lines won, red went down, black is the average, a vertical line is the median death).
Lines that pile up show where most runs are; a steep drop in the average is a hard stretch. The key and the chart titles
give the wins as a count, such as "1 of 2000 (0.05%)", and when 10 runs or fewer won, those lines are drawn dark so a lone
survivor can be seen.

## How a simulated player works

1. The day's dungeon and the solver's way through it (`G.day(date, { path: true })`): the frames a jump is pressed on.
2. Every press is moved earlier or later by normal noise, `sigma` milliseconds wide (presses land on whole frames, 17 ms each). Early is a panic press, late is a slow
   one. The noise is seeded by run and press, so the same command gives the same numbers: run it before and after a
   change and the difference is the change, not luck.
3. The run is played through the real rules (`src/rules.js`): 3 hearts, no hits for 1.5 s after one, the demon and the
   lich take two hearts, the dragon all of them, a pit costs a heart.

## Using it to check a tweak

To answer "how did this feature change the game?":

```
git checkout main     && node tools/measure_winrate/winrate.mjs --date 2026-12-08 --save before.json
git checkout my-branch && node tools/measure_winrate/winrate.mjs --date 2026-12-08 --compare before.json
```

Use the same `--date`, `--runs` and `--sigma` both times (it refuses to compare if they differ). It prints one line for
each timing error, for example:

```
Off by 5 ms: win rate 84.0% -> 56.0% (-28.0 points, beyond noise); hearts left -0.96 on average (beyond noise); gets -13.9 points further (beyond noise)
```

- **win rate**: the share of runs that won. It jumps a lot near a hard obstacle, so don't lean on it alone.
- **hearts left**: the average hearts a run has across the whole dungeon, which is the area between the two average
  lines on the chart divided by the dungeon's length. Smoother than the win rate; the best single number.
- **gets further**: the average share of the dungeon a run gets through, in percentage points.
- **beyond noise / within noise**: a change bigger than about two standard errors is called beyond noise. Within noise
  means it may be luck; run more `--runs` to tell.

It also writes a page with the before and after charts side by side for each timing error, and both on one chart
(blue before, orange after). A dungeon can change from one day to the next, so compare the same date, and pick a
`--sigma` where the win rate is not 0% or 100%. Saved runs are only for comparing; don't commit `before.json`.

## Limits (read before trusting a number)

- **Presses are at fixed frames.** A real player who jumps late also lands late, and adapts the next jump. These
  players don't, so one early mistake can ruin every press after it. Expect rates lower than real players get. Treat the
  numbers as a way to compare two versions of the game, not as the share of people who would win.
- **Very sensitive.** On 2026-12-07, noise of 5 ms already gave about 25% wins, and 33 ms gave 0%. The
  curve is steep, so compare at a `--sigma` where the win rate is neither 0% nor 100% (here about 3 to 8 ms), or the
  comparison says nothing. The default list spans that on purpose.
- **One route.** The solver's route is one of very many. A tweak that closes that route but leaves others open would
  look worse than it is.
- Shield, boots and light power-ups are picked up only if the route happens to run through them.
- About 6 s to find the route, then the runs: 8,000 take about 2 s on a 24-core machine (about a core's 12 ms a run, shared out by `--jobs`).

## Files

- `winrate.mjs`: the command: reads the flags, shares the runs out to workers, prints the numbers, writes the page.
- `worker.mjs`: one worker: plays its slice of the runs.
- `simulate.mjs`: sets up the day, plays runs through the rules, and sums a set of runs up (wins, interval, median death).
- `chart.mjs`: draws the charts as one self-contained HTML file of SVGs (no dependencies), alone or before and after.
- `compare.mjs`: saves runs, loads them back, and turns two sets into the one-line answer.
- `human.mjs`: measures the jumps of a real player. `clearance.mjs`: the room of each stretch (above).
- `before_after.mjs`: both tools on `main` and on your branch, in one command. `clearance_chart.mjs`: the charts of `clearance.mjs`.

Each file is under 250 lines; keep it that way (a soft rule).

## Measuring a real player (`human.mjs`)

How tight is the game for a person, not a simulation? Play a dev build, then measure your own jumps:

```
node tools/build.mjs --dev && node tools/render.mjs --dev && node tools/dev_server.mjs 8081
```

Play as far as you like (a death is fine), then in the browser console:

```
copy(JSON.stringify({ presses: dungeonScene.state().R.presses, frames: dungeonScene.state().R.f }))
```

Paste it into a file, `mine.json`, and run `node tools/measure_winrate/human.mjs mine.json`. It reads the day that
`render.mjs` wrote to `dist/day.json` (or give `--date`). For your jumps and for the solver's route over the same stretch
it prints the safe window of each jump in milliseconds (how much earlier or later it could have been, the rest held
where it was, without losing more hearts or getting less far) and how often the run would have come out as good with
timing noise on every jump. About 25 s.

## Before and after in one command (`before_after.mjs`)

```
node tools/measure_winrate/before_after.mjs --date YYYY-MM-DD [--base origin/main] [--out compare] [--runs 2000]
```

Run it on your branch. It checks `main` out in a temporary folder (your files are not touched), copies these tools over
it so both sides are measured by the same code, and measures both with the same date: the day your change starts, or one
after. It prints what changed and writes two pages into `--out`: `winrate.html` (simulated players, before and after)
and `room.html` (the room of each stretch: both lines on one axis, and under it how much each stretch gained or lost).
A few minutes. `clearance.mjs` also takes `--save` and `--compare` by itself, like `winrate.mjs`.

The simulated players at the default timing errors often win 0% of runs, and then the win rate can't show a change:
read `room.html` and "gets further" too.

## How hard each stretch is (`clearance.mjs`)

A different question, with no simulated players: for each slice of the dungeon (5% by default), how much room does the
best possible player have?

```
node tools/measure_winrate/clearance.mjs [--date YYYY-MM-DD] [--slices 20] [--level 0] [--jobs 8] [--out clearance.html]
```

The hazards in a slice (crates, barrels, spikes, fire, beams, flyers, foes, arrows, pit edges) are made `m` pixels bigger
on a copy of the level, and the solver is asked whether there is still a way through without a hit. The most `m` that
still has one is the room of that slice, found by halving (a slice that still works at 64 px is shown as `>=`). It is
printed in pixels and in milliseconds each side (`m` over the running speed there), and drawn across the dungeon as a line,
an area and faint bars that grow out of the median line, coloured by height (green at the top, red at the bottom). Up is more room (easier), down is less
(harder), and the dashed line in the middle of the axis is the median stretch. "No way through" is how the search ends,
not an error. About 30 s for 20 slices.

Checked on 2026-12-08: a run by hand lost its two hearts at 26% and 34%, both fire, in the two slices with the least room
before 40% (about 66 ms each side).

- The demon, troll, lich and dragon aren't padded: their sizes are constants in `src/physics.js`, not on the item
  (issue #32). Their stretches look easier than they are; the chart marks where they stand.
- Padding grows things sideways and up (a flyer down), so milliseconds is the sideways room only. The solver presses
  every 4 frames (68 ms), so room smaller than that is not told apart.
- A slice's room holds the rest of the dungeon as built, so it says how hard that stretch is by itself.

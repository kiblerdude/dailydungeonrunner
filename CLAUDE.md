# CLAUDE.md

Guidance for Claude Code (and anyone else) working on Daily Dungeon Runner. Read `README.md` first: it explains how a day
happens and what every file does. This file is how to work on it.

## Contributing

- Work on a branch, never on `main`: fork the repository if you can't push to it. Open a pull request against `main`.
- **Merging a pull request into `main` deploys it to the live site** (`.github/workflows/deploy.yml`). Only the owner
  merges. Claude never merges, never pushes to `main`, and never runs `./deploy.sh`.
- Contributors don't need AWS access. Everything runs locally against an in-memory api (below). Don't create AWS
  resources, and don't add anything that would cost money to run (a new table, bucket, queue, paid service) without
  asking the owner first. A new api route on the existing HTTP API is fine.
- Every pull request runs `.github/workflows/checks.yml`: the next 30 days' dungeons can all be finished, and the
  production build works. Run both yourself before you open one (below).
- Keep personal details out of the repository, commits and pull requests: no emails, no AWS account ids, no table names
  or keys. The repository is public.

## Set up

Node 24 (CI's version), then:

    npm install
    npm run build:dev                    # readable build with test hooks
    npm run render -- --dev              # today's page into dist/site/ (or: npm run render -- 2026-12-25 --dev --level=3)
    node tools/dev_server.mjs 8080       # serves dist/site/ and the api from memory
    node tools/dev_server.mjs 8080 --report 2026-12-10   # and that day played by 300 made-up runs, for /?report=

Open http://localhost:8080/. After changing anything in `src/page/`, run the build and the render again and reload.
After changing `api/`, restart the dev server: it keeps its data in memory, so a restart starts the day empty.
On Windows, Node from its installer is at `C:\Program Files\nodejs` if it isn't on the PATH.

Before a pull request:

    node tools/check.mjs 30              # the next 30 days can all be finished (takes a few minutes)
    npm run build                        # the production build (obfuscated)

## Testing in a browser

- A dev build exposes `window.dungeonScene`: `autopilot()` plays the solver's way through, `fast(8)` runs eight times
  as fast, `warp(t)` jumps to a time in the run, `steps(n)` runs n frames without drawing, `popup(won, percent)`
  opens the end-game box, `state()` gives `{mode, R, day}`. None of it is in the production build.
- A dev build also has a small dev panel (the cog at the top right): it draws every collision box the physics tests (blue the hero's, white
  in range, red touching), and `P` pauses and resumes, with buttons to step a frame forward or back, a game-speed slider (frames a second), an invincible switch and a reset-hearts button. The live game has no pause: this is
  in the dev build only (inside the `/*DEV*/` markers), and the production build strips it.
- **Asset review**, http://localhost:8080/review/ (linked from the dev panel): look at any obstacle or monster alone,
  in any zone or every zone at once, or play a dungeon made only of it. Use it to check a new or changed look in all
  ten zones before a pull request. A new obstacle or monster should show up there: monsters come from the bestiary's
  `CATALOG`, builder chunks from `src/generate.js`; other things are listed at the top of `reviewPanel()` in `game.js`.
- The dev server's api accepts results and runs only for the last few days (as the live one does). Seed today's
  totals by posting to it: `curl -XPOST localhost:8080/api/results -d '{"date":"YYYY-MM-DD","percent":40,"won":false,"lost":[12,30,40],"got":[0,2]}'`.
- A browser tab that isn't visible doesn't run `requestAnimationFrame`, so the game freezes there. To test in a hidden
  tab, copy `dist/site/index.html` to `dist/site/rafcheck.html` with this before the game's script tag, and delete it
  afterwards: `<script>window.requestAnimationFrame=function(cb){return setTimeout(function(){cb(performance.now())},16)}</script>`
- **Phones first.** Check every change to the page at 320px and 375px wide as well as on a desktop. Nothing may ever
  scroll sideways (`document.documentElement.scrollWidth` must equal the window's width), and text on the canvas must
  fit the screen (measure it and shrink or wrap it).

## Rules that keep the game fair

- **Determinism.** The physics (`src/physics.js`) and the rules (`src/rules.js`) are shared by the page, the solver and
  the api, which replays a run's presses to score it. Anything that changes how a run plays must come out exactly the
  same in all three. No `Math.random()` or wall-clock time in either file. Randomness in the page's drawing is fine.
- **Never change a day that's been played.** A change to how dungeons are built or how a run plays is switched on from
  a date (`BOSSES_FROM`, `BATS_FROM` in `src/generate.js`, `TICKET_FROM` in `api/core.js`): use the next day that
  hasn't started, so every earlier day builds and replays exactly as before. Check an earlier day comes out the same
  (`JSON.stringify(G.day(date, {level: 0}))` before and after your change).
- A new field on an item reaches the page and the api only if it's in `KEEP` (`src/generate.js`).
- The solver (`solve()` in `src/generate.js`) has to be able to finish every day without a hit. Run
  `node tools/check.mjs 30 <the date your change starts>` and make sure no day needs a rebuild it didn't need before.
- The server never trusts the page: an escape is replayed on the server and checked against its ticket.
- The kids' dungeon (`src/kids.js`, `/kids/`) is a game of its own: it shares the physics, rules, page and drawing but no
  data. Keep it that way: nothing it does reaches the api, and its localStorage keys start `ddrk`. A change to the
  physics, rules or page must leave both games working: check `/kids/` too, and `node tools/check.mjs 60 --kids`.

## When a change makes the game harder or easier

A change that moves how hard the game is (a new or changed obstacle or size, speed, hearts, a new move, anything in the
physics, the rules or the generator that changes how a run plays) is measured before it's merged: the developer, or Claude
for them, looks at the numbers and charts from `tools/measure_winrate/` on `main` and on the branch, with the same date
(the day the change starts, or one after), and says in the pull request what moved. Details are in that folder's README.

    node tools/measure_winrate/before_after.mjs --date D    # on the branch: measures main and the branch, writes two pages
                                                            # (compare/winrate.html and compare/room.html) with before and after

- Read the printed lines and open the charts; don't just run them. Say which stretches got easier or harder and by how
  much, and whether the change is beyond noise.
- A change that isn't meant to touch the difficulty (a refactor, art, text) should show no change beyond noise. If it
  does, find out why before merging.
- The tools measure the solver's way through and simulated timing, not people: use them to compare a branch with `main`,
  not to say how many players will win. The README lists what they leave out (the demon, troll, lich and dragon sizes are
  not padded by `clearance.mjs`, for one).

## The game's voice and look

- Before any work on looks or UX (effects, lighting, "make it prettier"), read `docs/graphics-notes.md`: it records what was tried
  (a WebGL pass was judged not worth it) and what to do instead.
- A guideline, not a rule (break it with a reason): what hurts has a hit box a few pixels smaller than its picture, so a touch
  that looks like a miss is a miss, and what you pick up has one a little bigger (`FIT` and `REACH` in `src/physics.js`, on
  from `HITBOX_FROM`). A new obstacle or pickup should follow it.

- The theme is souls being devoured: the dungeon eats, souls are lost, champions escape with theirs. Keep new text in
  that voice, short and a bit dramatic.
- No hints or tips on screen while playing (they were taken out on purpose). Callouts like "A DRAGON!" are fine.
- Nobody is tracked: the api keeps day totals with no names, and only a champion's chosen name. Don't add analytics,
  accounts or anything that identifies a player. The one exception, agreed with the owner: the push address of a browser
  that asked to be told of new dungeons (`api/push.js`), kept with no name and never tied to a run.
- Respect `prefers-reduced-motion` (`CALM` in `game.js`) for anything that moves a lot or flashes.
- Plain JavaScript in the page (ES5-style, `var`, no framework, no build step beyond `tools/build.mjs`).

## Writing changes

- Comments say what the code is for, in plain words, like the ones already there.
- Keep `README.md` up to date when you add a file, an api route or a feature.
- Commit messages: a short first line saying what changed for the player, then why.

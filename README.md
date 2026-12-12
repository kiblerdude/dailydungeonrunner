# Daily Dungeon Runner

A daily dungeon crawler: run, jump and double jump through a new dungeon every day (it turns over at 4 AM New York
time), the same for everyone. Three hits and you're down; reach the exit. Past the troll, the demon and the lich are checkpoints: a
run that goes down after one can continue from it (src/rules.js keeps the run as it stood there), and an escape that
continued is etched like any other, with how many continues it took (`/api/runs` replays every try). The first to escape a day's dungeon is etched
among the Escaped Souls (the Hall of Champions) for good, under the name they typed, and every dungeon after that day is a level harder. It never gets easier.

## How a day happens

Everything about the day is decided on the server. At 4 AM New York time EventBridge Scheduler runs the daily Lambda
(`lambda/daily/index.js`), which builds the day's dungeon from the date, proves with the solver that it can be
finished without a hit (rebuilding with another salt until it can), picks the day's colors and the hero's outfit,
renders the page and uploads it as `index.html`, then has CloudFront drop its copy. The dungeon goes into the page
encoded; the browser only gets the physics and the drawing, bundled into one obfuscated script. The generator and
the solver never leave the server.

## What's here

- `src/physics.js`: the fixed-step physics (DT = 1/60; every hazard moves with the clock, so a run is deterministic),
  shared by the page and the server so the solver sees exactly what the player plays. A run is three minutes From 2026-12-09 (`o.fit`), what hurts is 3 px smaller than it looks on each side and on top, and what you pick up 2 px bigger (`FIT`, `REACH`). From then too, feet up to 16 px down a plank's side still break it with a bounce, never a crash as well (`GIVE`). From 2026-12-09 a lance knight's lance (`o.lance`, 83 px past its body, 44 to 55 px up) hurts on a side touch and can't be stomped.
  (`RUN_SECS`). The floor has slopes (`L.slopes`, `[x0, x1, d0, d1]`, only coins on them): downhill the hero slides
  faster, the extra wearing off on the flat and quickly uphill, so where the hero is at each frame is worked out once
  per dungeon (`track`: `L.tx`, the floor `L.tf`, the speed `L.tv`; `xOf`/`tOf`), the same on the server and the page.
  Halfway is a demon (`demon`, `DEMON_H` tall: more than a single jump's reach), double jumped over or bounced off its
  head; a touch takes two hearts. The run ends at a dragon (`boss`): stomp its head (`s.slain`) or double jump over
  it; a touch of it or its fire takes every heart. Land on a flyer, or from 2026-12-09 on a crate or a barrel
  (`o.stomp`, set by the generator from a date), and it's gone; any other touch of it takes a heart.
- `src/rules.js`: the rules of a run (hearts, gold, the power-ups, the demon and the dragon, when it's over), shared
  by the page and the server. A run is nothing but the frames a jump was pressed on, so `replay(L, presses)` plays one
  back and knows what it scored: the server never takes a player's word for a percent.
- `src/generate.js`: server only. `build(date, salt, only, level)`, `solve()`, `course(date, level)`, `palette(date)`,
  `day(date, {level, salt})`. The level (`hardness`): one up for every earlier day somebody escaped; a harder level
  runs faster, gets to the hard stuff sooner, leaves less room between things and has fewer power-ups, each knob
  topping out around level 10 where it can still be finished (checked to level 20). Level 0 is shown as Level 1.
  Zone creatures: a zone can have a creature of its own (`beast` in `src/page/zones.js`), put down only in that zone
  from the day it comes in (`ZONE_BEASTS`): the builder reads the day's zones (`zonePlan`) for it, so the zone list is
  part of how a day is built. The first is the stalker in the Void (from 2026-12-09): it walks and hurts like a skeleton,
  but fades as you close in and is gone from 180 px in front of you (`STALK_NEAR`, `STALK_FAR` in `game.js`: drawing only).
  Gold that lies (from 2026-12-10, `DECOYS_FROM`): from the second tier on, now and then (2 to 9 a day) a chunk's coins
  are swapped for a trail that leads you wrong (`LIES`): along the floor and down into a pit, along the floor into a crate,
  a barrel or a brazier, one jump's arc over a pit that needs two, or a single jump's arc into a spike post or a fire jet.
  Around the troll, the demon, the lich and the dragon the gold is a cloud (`cloud`) with no way through in it: when to
  jump is up to you. Both come from their own random numbers (`lie|DATE`), so the obstacles are where they'd have been,
  and the solver, which never looks at coins, proves the day as before.
  A rope and a crumbling bridge in every dungeon (from 2026-12-13, `SWING_FROM`, `swing()`): the bridge between the troll and
  the demon, the rope between the demon and the lich, each over a pit about two seconds' run wide. The bridge (`crumble`)
  shakes from the first step on it and falls plank by plank out from there (`CR_SHAKE`, `CR_WAVE` in `physics.js`), with a
  goblin walking across it at you (a foe of kind `goblin`, `cb`: gone when its plank falls); a stomp is the easy way over.
  The rope (`rope`) sways from the ceiling; jump into it and the hands catch it (once a run). The hero still runs on, so
  they hang on an arc under the anchor, down and up the far side, and a press lets go, flung up by the swing. A ball of
  spikes crawls down it and reaches the hands as the swing tops out (`ROPE_END`): hold on that long and it's a hit and a
  drop. The hero's `s` keeps both (`rx`, `rr`, `rd0`, `rlast`; `cx`, `ct`, `cf`), and so does each of the solver's ways
  through.
  Each zone draws them its own way (drawing only): the bridge in the zone's planks (`BRIDGES` in `game.js`: web, an iron
  grating, rotten logs, ice, burnt boards, gilt), the rope as the zone's `look.rope` (`ROPES`, `strand`: a chain with an
  ember in the Furnace and the Ashen Keep, a gold chain with a gold ball in the Gilded Vault, a vine with a thorn pod in the
  Mire, a web with a spider in the Crypt, a frozen rope with an ice ball in the Frostvault, kelp with a sea urchin in the
  Sunken Hall, a spine with a skull in the Bone Pit, a briar in the Blood Court; `BALLS`, all the same size), and the
  words for what got you say which. `dungeonScene.zones([i, i, i, i])` and `.quiet()` in a dev build to look at one.
  A zone can also draw its pits, fire jets, planks and spike posts its own way (`look` in `zones.js`: drawing only, each is the same size and acts the same). The Crypt's risen dead lies in its grave until you're 330 px off (`RISE_AT` in `generate.js`), then claws its way out (`rise`, `RISE_T` in `physics.js`: below the floor its box can't touch anyone) and walks; its pits are open graves, its planks old webs, its spike posts iron railings.
  Six more zones from 2026-12-14 (`from` in `zones.js`; `zonePlan` only picks a zone on or after its `from`, and from
  `ZONES_MIX_FROM` mixes its hash so all sixteen come up about as often; every day before picks just as it did), each with
  a creature: the Overgrown Ruins' strangler vine (a beam that drops to just over your head and pulls back up, `low`,
  `vineBottom` in `physics.js`, timed to start down `VINE_LATE` after the hero gets there), the Clockwork Foundry's
  pendulum and the Storm Spire's lightning rod (fire jets that look like a swinging blade and a live copper plate,
  `kind`), the Glowcap Grotto's puffcap (a foe that never dies: landing on it bounces you high, `spring`, `SPRING`), the
  Sand Tomb's sandworm (a hump running under the sand, then it bursts up `BURST_AT` px in front of you, `burrow`) and the
  Crystal Caverns' crystal sentry (the dragon head's floor beam, `kind: 'sentry'`). Each has its own rope swing (`look.rope`: a flowering vine,
  a brass chain, glowing mycelium, a wet iron chain, mummy wrappings, crystal, each with its own thing crawling down) and
  crumbling bridge (`look.bridge`, which comes before `look.planks` for the bridge only: broken columns with ivy, brass
  plates, mushroom caps, wet iron, sandstone, crystal). Both are in the asset review, in every zone side by side.
  To see a zone played: `/demo/zones` on the dev server plays each of the newest zones' whole dungeon in turn with the
  autopilot (`/review/play?zones=N&zone=N`: a dungeon built all in zone N, `generate.day(date, {zones})`, never a real day).
  The Frostvault's frozen thrall stands in a block of ice until you're 290 px off (`THAW_AT`: it starts walking then, not when it comes on screen); its fire jets are icicles that stab down, its pits crevasses, its planks ice slabs, its spike posts ice spikes.
  The Mire's bog lurker wades at you sinking into the bog and coming back up (`sink`, `sunk()` in `physics.js`: under 0 lift, its box is under the floor while it's down); its pits are ooze, its fire jets zombie flowers, its planks rotten logs.
  The Blood Court's vampire comes in long slow leaps (the slimes' `hop` and `high`: at the top of one as it meets you); its pits are pools of blood, its spike posts rose briars.
  The Furnace's ember wyrmling stays in its pool of lava and leaps straight up out of it (`hop` with no speed); its pits are lava, its planks iron grates.
  The Bone Pit's bone roller is a ball of bones bowling at you fast and low; its pits are heaped with skulls, its spike posts the ribs of something huge.
  The Ashen Keep's ash golem is a hulk of burnt stone, taller than you and slow; its pits are ash over embers, its planks charred boards.
  The Sunken Hall's grate eel rears up out of a grate in the floor and drops back on a beat (`sink`, standing still); its pits are flooded shafts, its fire jets steam from broken pipes.
  The Gilded Vault's mimic sits still as a treasure chest until you're close (`thaw`, as the thrall), then comes at you all teeth; its pits hold a spiked hoard, its planks gilded boards.
- `src/kids.js`: server only. The kids' dungeon, served at `/kids/`: a gentler copy for young players, two minutes
  long (`makePhysics(true)`: `RUN_SECS` 120), run at 96% speed (`PACE`), four hearts (`src/rules.js`, from `E.KIDS`),
  roomier gaps, and the obstacles in three stretches: the friendly ones (crates, barrels, planks, small pits, slow
  skeletons and slimes, low fires), from a fifth of the way bats, slow fire jets and pairs of things, and past halfway
  the ones that need a double jump or timing (spike posts, wide pits, a woodpile, a skeleton past a pit, two fire
  jets). The troll halfway and the dragon at the exit as in the main game (a touch of the dragon ends the run), both
  slower to strike; no demon or lich, no archers or knights, no level. Built from its own random numbers
  (`kids|DATE`), so it never touches the main game's days, and proven by the same solver. It's completely apart from
  the main game: its page (made from `index.html` by `tools/build.mjs`, marked `data-kids`) sends nothing to the api
  (no stats, tickets, runs, Hall, Book or replays), keeps its day in localStorage under `ddrk` (`ddrk-sound` and so on,
  never a main game key), and doesn't offer the app or register the service worker. Elements the kids' page leaves
  out are marked `dd-nokids` in `index.html`, and what only it shows `dd-kidsonly`.
- `src/render.js`: server only. Renders a day's page from the built template, the dungeon encoded (`opts.kids`: the
  kids' dungeon, for the kids' template).
- `src/page/`: the page: `zones.js` and `zones_art.js` (the sixteen zones (ten before 2026-12-14): four of them, picked by the date, take a quarter of the dungeon each. Each has its own stone, floor and sky colours, wall decorations, torches, drifting air, and looks for flyers, fire and walkers, and some a creature of their own (`beast`); bundled ahead of `game.js`, and read by the generator for the beasts), `game.js` (drawing, input, the start screen with the day's monsters (each kind once, in the order they come, drawn by the same code as in the run), the end-of-run popup with share, play again and today's stats,
  your bestiary (the button with the claw marks: every monster there is, black until you first meet one in a run of your
  own, each with what it does; kept in this browser only, in localStorage `ddr-beasts`, the kids' own in `ddrk-beasts`),
  a minimap of the whole dungeon at the bottom with fog over what you haven't seen today (`day.seen`),
  your day in localStorage `ddr` (each run's end in `day.runs`, and in step with it `day.lost`: the percent each heart was lost at),
  full screen, sound made with Web Audio and its mute button, volume slider and M key, kept in localStorage
  `ddr-sound`; a result that couldn't be sent waits in `ddr-out` and goes with the next), `game.css`, `index.html` (the template), `favicon.svg`, `art/` (generated pictures: the painted end-of-run box, its stat icons and skulls, and two zones' walls; copied to `dist/site/art/` by the build),
  `sw.js` (the service worker: pages always fetched fresh, the last one and its script kept for no connection; the api
  never touched). It installs as an app: `tools/build.mjs` writes `manifest.webmanifest` and the icons (drawn by
  `tools/icons.mjs`, the favicon's doorway). The popup and the About card offer Install the app where the browser can
  (Chrome, Edge), how to Add to Home Screen on an iPhone, iPad or other phone, and how to bookmark it on a computer.
- `api/push.js` and `lambda/push/index.js`: the new dungeon's notification, only for a player who asks (the bell by
  the countdown, or the button in the About card). The end-of-run box also offers it, after a player's first escape and after
  the first run of a day when they've played on an earlier one: each once ever, and never again after Not now (`ddr-asked`
  in localStorage). The browser's own question only comes once they've tapped yes. It's Web Push: the browser gives an address of its push service, which
  `POST /api/push {sub, hour}` keeps in a table of its own with the hour (UTC) to tell it, and no name; `{endpoint, off}`
  deletes it, and so does a dead address or 90 days without a visit. `GET /api/push` is the key the browser needs (the pair
  is made once and kept in the table's `vapid` row: lose it and everybody has to ask again). A Lambda runs a quarter past
  every hour and tells that hour's browsers: as the dungeon opens if it's between 9 AM and 9 PM where they are, or else at 9 AM. `sw.js`
  shows it. An iPhone can only have it once the game is on its Home Screen. To try it locally: ask for it on
  http://localhost:8080/ in Chrome, then open http://localhost:8080/push, which tells every browser at once.
- `lambda/daily/index.js`: the daily job. Works out the day's level from the days escaped, builds it, and keeps the
  level and salt it built it with (`day#DATE`), so the api replays runs on exactly that dungeon. Then it renders the
  kids' dungeon and uploads it under `kids/index.html`, `kids/` and `kids` (the keys CloudFront asks the bucket for at
  `/kids/` and `/kids`, so no CloudFront function is needed); a failure there never stops the main page.
- `api/`: the api (Node Lambda; `core.js` answers, `store.js` keeps, `names.js` checks names).
  `POST /api/results {date, percent, won, lost, got}` counts every finished run into the day's totals (no name, nobody
  tracked); `GET /api/stats?date=` answers them (plays, escaped, best, worst, average and median: a day's row counts the
  runs at each percent, `h0` to `h100`; the toughest spots from the hearts lost, `l0` to `l100`; and `got`, how many
  runs got each item, `g0` up: an item is its index in the level's loot, `RULES.loot` in `src/rules.js`, the power-ups,
  the chest and the gold bags in the level's order). `POST /api/runs {date, name, presses, ticket}` is a named escape (the page sends
  nothing else with a name): replayed, checked against its ticket, and the day's first escape, only the first, is etched among the Escaped Souls (the Hall of Champions, `GET /api/hall`, also the level) and marks the day
  escaped; later escapes are told who was first (`GET /api/champion?date=`; `/api/board` answers the same with
  an empty board, for pages from before the day's board was taken out). Names: 2 to 16 letters, digits, spaces and `. _ - '`,
  nothing rude (`names.js`). A run's ticket (`POST /api/start {date}`, at its first press) is when it started, signed
  with the table's `secret` row: an escape is etched only if its ticket is at least about as old as the run is long, so a
  run can't be worked out by a program and sent in a second; it has to be played out (dungeons from Dec 7, 2026 on); to take a name out of the Hall, remove its day's `cYYYY-MM-DD` attribute from the `hall#YYYY-MM` row in the table. To etch one by hand (an escape the page never sent), set that attribute to `{"name", "date", "num", "level", "at", "byHand": 1}` (no gold, hits or replay: the Hall shows no gold for it) and add the date to the `meta` row's `beaten` set, which makes every later dungeon a level harder; Dungeon #7 (2026-12-07) was etched that way.
  The page keeps the name in localStorage (`ddr-name`) and the day's first escape (`day.winRun`) to send once it has one.
  An escape with no name saved goes at once as `Unknown Soul` (`names.UNKNOWN`), so it keeps its place as the day's
  first; the end-of-run box says so and puts you in the name box. Typing a name sends the same run again, and the api
  puts the name in Unknown Soul's place if the presses are the ones it kept for the replay (only the browser that played
  it has them): `store.rename`, a write that only goes if the Hall still has what it had. An escape not yet sent, or
  still Unknown Soul's, is also kept apart from the day, in `ddr-escape`, so the next day's dungeon doesn't wipe it: it
  can still be named while the api takes that day (about two days), and the end-of-run box says what came of it.
  Replays: a champion's run is served by `GET /api/replay?date=` once their day is over, and watched at `/?watch=YYYY-MM-DD`
  (Watch in the Hall and the Book); the end-of-run box also replays the run just made. A replay plays the presses back
  through the same rules, with controls at the bottom: pause, back and forward 5 seconds, 0.25x to 4x, and a slider to
  any point (a seek plays the run silently from the start, a few milliseconds). Beside the slider, the time and how far
  through the dungeon the replay is, and at its end the run's length and how far it got.
  Reports: once a day is over, its page in the Book has Read the report (also `/?report=YYYY-MM-DD`), from
  `GET /api/report?date=` (`api/report.js`): the day's numbers, one chart of how many runs were still going at each
  percent with the hearts lost under it and the room for each jump (hover or tap for what's there), the toughest spots
  and what's at them, each boss (reached, got past), each item (how many of the runs that reached it took it) and the
  jumps zone by zone with the five tightest. The room a jump has comes from `RULES.windows` (each press of the solver's
  clean way through moved early and late a frame at a time until a heart is lost; about 15 to 30 seconds a day), so
  the daily job works out that part, with where everything is, once for each day that's over, as many as it has time
  for, newest first, and keeps it in a `report#YYYY-MM-DD` row. A day it hasn't reached yet has a report without it.
  The finished reports are files: each morning the job writes every day that's over to the site bucket as
  `reports/YYYY-MM-DD.json` (the last three days again, since a day takes late runs for a couple of days, and a day whose
  dungeon part was just worked out) and has CloudFront drop its copies of those. CloudFront serves them like the page,
  so reading a report is no api call; the page asks `/api/report` only for a day with no file yet.
- `infra/template.yaml`: CloudFormation (SAM transform): S3 + CloudFront (OAC), ACM certificate, Route 53 alias
  records, the daily Lambda and its schedule, the notifications' Lambda, its hourly schedule and its table, HTTP API (throttled) + Lambda + DynamoDB. The api is served on the same
  domain under `/api/`.
- `tools/`: `build.mjs` (the production build, obfuscated; `--dev` readable with test hooks), `render.mjs` (a day's
  page into `dist/site/index.html`, as the daily job does), `check.mjs` (the solver check over many days, one worker a core: 30 days in about 30 s),
  `dev_server.mjs` (serves `dist/site/` with the api in memory, replaying runs on the day `render.mjs` rendered, and
  the asset review at `/review/`).
- `docs/graphics-notes.md`: what was tried and decided about how the game looks (WebGL, glow). Read it before any work on looks or UX.

## Run it locally

    npm install
    npm run build:dev
    npm run render -- --dev          (or a date and a level: npm run render -- 2026-12-25 --dev --level=3)
    node tools/dev_server.mjs 8080

then open http://localhost:8080/. For the kids' dungeon, `npm run render -- --dev --kids` too, then
http://localhost:8080/kids/. With a dev build, `dungeonScene.autopilot()` plays the solver's way through and
`dungeonScene.fast(8)` runs it eight times as fast. A dev build also has a dev panel (a cog at the top right) that shows the collision boxes and pauses on `P`, steps frames forward and back, slows the game down, and can keep your hearts (local only; the live game has none of this). `npm run build` makes the obfuscated production script.

**Asset review:** http://localhost:8080/review/ (also linked from the dev panel). Every obstacle, fire, pit, pickup,
monster, boss and builder chunk, searchable and sorted by kind, each drawn alone by the game's own code with its boxes
and the hero for scale, in any zone's look or in all of them side by side. "Play a level of only this" opens a dungeon made
of nothing but it (`/review/play?only=<chunks>&zone=<N or none>&god`, built by the dev server with
`generate.day(date, {only})`, never proven by the solver, so it starts you invincible). On any dev page, `?zone=N` puts
the whole run in one zone and `?god` starts invincible. Nothing it does is kept or sent.

## Check the solver

    npm run check -- 365

Builds every day's dungeon, proves it can be finished without a hit, and plays the solver's way through with the
real rules (as the api replays a run): it fails if a day can't be finished or the way through loses a heart.
`npm run check -- 60 --kids` does the same for the kids' dungeon (with the kids' physics and rules); pull requests
check the next 60 days of it.

## Deploy

    DOMAIN=example.com HOSTED_ZONE_ID=Z123... ./deploy.sh

Merging a pull request into `main` deploys it: `.github/workflows/deploy.yml` runs `deploy.sh` on GitHub Actions,
signed in to AWS through OIDC (no stored keys) as the role in `infra/github-deploy-role.yaml` (its own stack,
`daily-dungeon-runner-github`, deployed once by hand; the role only trusts this repository's `main`). The repository's
Actions variables give it `AWS_DEPLOY_ROLE_ARN`, `DOMAIN` and `HOSTED_ZONE_ID`. Every pull request runs
`.github/workflows/checks.yml` first: the next 30 days (and 60 of the kids' dungeon) can all be finished and the production build works.

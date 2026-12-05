# Daily Dungeon

A daily dungeon crawler: run, jump and double jump through a new dungeon every day (it turns over at 4 AM New York
time), the same for everyone. Three hits and you're down; reach the exit.

## What's here

- `site/engine.js`: the game's engine. Fixed-step physics (DT = 1/60), every hazard moves with the clock, so a run is
  deterministic. `build(date, salt)` lays out the day's dungeon from the date; `solve()` searches every way through
  and proves it can be cleared without a hit; `course()` rebuilds with another salt until one can. `palette(date)`
  is the day's colors. Loads in a browser (`window.DD`) or Node.
- `site/game.js`: the page: drawing (canvas filling the window), input, the end-of-run popup (share, play again,
  today's stats), full screen. Test hooks on `window.dungeonScene` (`autopilot()`, `fast(n)`, `warp(t)`).
  `#day=YYYY-MM-DD` shows another day's dungeon without saving anything.
- `site/check.html`: the solver check: builds a year of days and proves each solvable (`#from=`, `#days=`).
- `api/`: the stats api (Python Lambda). `POST /api/results {date, percent, won}` counts a finished run and answers
  the day's totals; `GET /api/stats?date=` answers them. A day is one DynamoDB item of totals; no player is tracked.
- `infra/template.yaml`: CloudFormation (SAM transform): S3 + CloudFront (OAC), ACM certificate, Route 53 alias
  records, HTTP API (throttled) + Lambda + DynamoDB. The api is served on the same domain under `/api/`.

## Run it locally

    python tools/dev_server.py 8080

then open http://localhost:8080/ (the api answers from memory) and http://localhost:8080/check.html for the solver check.

## Deploy

    DOMAIN=example.com HOSTED_ZONE_ID=Z123... ./deploy.sh

Nothing runs on a schedule: the browser builds the day's dungeon from the date, and the page is cached for 5 minutes.

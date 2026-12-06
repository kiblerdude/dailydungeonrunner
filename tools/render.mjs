// Renders a day's page into dist/site/index.html, as the daily Lambda does, for running locally.
//   node tools/render.mjs [YYYY-MM-DD] [--dev] [--level=N] [--kids]   (--dev also puts the solver's way through in, for
//   autopilot; --level builds it that much harder; the dev server's api replays runs at the level it's told,
//   tools/dev_server.mjs; --kids renders the kids' dungeon into dist/site/kids/index.html instead, served at /kids/)
// Run tools/build.mjs first.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { render, gameDate } = require('../src/render.js');
const date = process.argv.find((a) => /^\d{4}-\d\d-\d\d$/.test(a)) || gameDate(Date.now());
const KIDS = process.argv.includes('--kids');
const template = fs.readFileSync(path.join(ROOT, KIDS ? 'dist/daily/kids.html' : 'dist/daily/page.html'), 'utf8');
const t0 = Date.now();
const lv = process.argv.find((a) => a.startsWith('--level='));
const level = lv ? +lv.slice(8) : 0;
const out = render(template, date, { path: process.argv.includes('--dev'), level: level, kids: KIDS });
if (KIDS) {
  fs.mkdirSync(path.join(ROOT, 'dist/site/kids'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'dist/site/kids/index.html'), out.html);
  console.log('dist/site/kids/index.html: the kids\' dungeon #' + out.day.num + ' for ' + date + ' (' + (Date.now() - t0) + ' ms)');
} else {
  fs.writeFileSync(path.join(ROOT, 'dist/day.json'), JSON.stringify({ date: date, level: out.day.level, salt: out.day.salt }));
  fs.writeFileSync(path.join(ROOT, 'dist/site/index.html'), out.html);
  console.log('dist/site/index.html: dungeon #' + out.day.num + ' for ' + date + ' at level ' + out.day.level + ' (' + (Date.now() - t0) + ' ms), next at ' +
    new Date(out.day.next).toISOString());
}

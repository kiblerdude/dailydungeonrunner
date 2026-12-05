// Renders a day's page into dist/site/index.html, as the daily Lambda does, for running locally.
//   node tools/render.mjs [YYYY-MM-DD] [--dev]     (--dev also puts the solver's way through in, for autopilot)
// Run tools/build.mjs first.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { render, gameDate } = require('../src/render.js');
const date = process.argv.find((a) => /^\d{4}-\d\d-\d\d$/.test(a)) || gameDate(Date.now());
const template = fs.readFileSync(path.join(ROOT, 'dist/daily/page.html'), 'utf8');
const t0 = Date.now();
const out = render(template, date, { path: process.argv.includes('--dev') });
fs.writeFileSync(path.join(ROOT, 'dist/site/index.html'), out.html);
console.log('dist/site/index.html: dungeon #' + out.day.num + ' for ' + date + ' (' + (Date.now() - t0) + ' ms), next at ' +
  new Date(out.day.next).toISOString());

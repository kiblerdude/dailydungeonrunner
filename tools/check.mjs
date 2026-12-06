// The solver check: builds every day's dungeon and proves each can be finished without a hit, as the daily job does,
// then plays the solver's way through each one with the real rules (as the api replays a run) and makes sure it escapes
// without losing a heart: the solver and the rules must agree.
//   node tools/check.mjs [days, default 365] [from YYYY-MM-DD, default today] [--kids]
// --kids checks the kids' dungeons (src/kids.js) instead, with the kids' physics and rules (six hearts, a minute long).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const KIDS = process.argv.includes('--kids');
const G = require('../src/generate.js'), K = require('../src/kids.js');
const E = KIDS ? K.physics : require('../src/physics.js'), RULES = require('../src/rules.js')(E);
const build = KIDS ? K.build : G.build, course = KIDS ? K.course : G.course, day = KIDS ? K.day : G.day;
const days = +(process.argv.find((a) => /^\d+$/.test(a)) || 365);
const from = process.argv.find((a) => /^\d{4}-\d\d-\d\d$/.test(a)) || G.gameDate(Date.now());
const d0 = Date.parse(from + 'T12:00:00Z'), t0 = Date.now();
let first = 0;
const rebuilt = [], failed = [], hurt = [];
for (let i = 0; i < days; i++) {
  const date = new Date(d0 + i * 864e5).toISOString().slice(0, 10);
  if (G.solve(build(date, 0)).ok) first++;
  else {
    let L = null;
    try { L = course(date); } catch (e) {}
    if (L && G.solve(L).ok) rebuilt.push(date + ' (salt ' + L.salt + ')'); else { failed.push(date); continue; }
  }
  const D = day(date, { path: true }), r = RULES.replay(RULES.level(JSON.parse(JSON.stringify(D))), D.path);
  if (!r.won || r.hits) hurt.push(date + ' (' + (r.won ? r.hits + ' heart(s) lost' : 'never escapes, ' + r.percent + '%') + ')');
}
console.log((KIDS ? 'Kids days' : 'Days') + ' checked: ' + days + ' from ' + from);
console.log('Solvable on the first build: ' + first);
console.log('Solvable after a rebuild: ' + rebuilt.length + (rebuilt.length ? ': ' + rebuilt.join(', ') : ''));
console.log('Not solvable: ' + failed.length + (failed.length ? ': ' + failed.join(', ') : ''));
console.log('Ways through that lose hearts in the real rules: ' + hurt.length + (hurt.length ? ': ' + hurt.join(', ') : ''));
console.log('Seconds: ' + ((Date.now() - t0) / 1000).toFixed(1));
process.exit(failed.length || hurt.length ? 1 : 0);

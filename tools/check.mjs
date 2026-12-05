// The solver check: builds every day's dungeon and proves each can be finished without a hit, as the daily job does.
//   node tools/check.mjs [days, default 365] [from YYYY-MM-DD, default today]
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../src/generate.js');
const days = +(process.argv.find((a) => /^\d+$/.test(a)) || 365);
const from = process.argv.find((a) => /^\d{4}-\d\d-\d\d$/.test(a)) || G.gameDate(Date.now());
const d0 = Date.parse(from + 'T12:00:00Z'), t0 = Date.now();
let first = 0;
const rebuilt = [], failed = [];
for (let i = 0; i < days; i++) {
  const date = new Date(d0 + i * 864e5).toISOString().slice(0, 10);
  if (G.solve(G.build(date, 0)).ok) { first++; continue; }
  const L = G.course(date);
  if (G.solve(L).ok) rebuilt.push(date + ' (salt ' + L.salt + ')'); else failed.push(date);
}
console.log('Days checked: ' + days + ' from ' + from);
console.log('Solvable on the first build: ' + first);
console.log('Solvable after a rebuild: ' + rebuilt.length + (rebuilt.length ? ': ' + rebuilt.join(', ') : ''));
console.log('Not solvable: ' + failed.length + (failed.length ? ': ' + failed.join(', ') : ''));
console.log('Seconds: ' + ((Date.now() - t0) / 1000).toFixed(1));
process.exit(failed.length ? 1 : 0);

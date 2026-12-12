// Daily Dungeon Runner: the build.
//   node tools/build.mjs          the production build: the page's script obfuscated, no test hooks
//   node tools/build.mjs --dev    readable, with window.dungeonScene for testing
// Writes dist/site/ (the static files, names hashed), dist/daily/ (the daily Lambda: its code, the generator and the
// page template it renders each morning), dist/api/ (the api Lambda, which replays runs) and dist/push/ (the Lambda that
// sends the new dungeon's notifications). The generator and the
// solver never go into dist/site/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { icon } from './icons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV = process.argv.includes('--dev');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);
function write(p, data) {
  const full = path.join(ROOT, p);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
}

fs.rmSync(path.join(ROOT, 'dist'), { recursive: true, force: true });

// the page's script: the physics and the page in one closure
const noExport = (src) => src.replace(/^if \(typeof module[^\n]*\n/m, '');
const physics = noExport(read('src/physics.js')), rules = noExport(read('src/rules.js'));
let game = read('src/page/zones.js') + '\n' + read('src/page/zones_art.js') + '\n' + read('src/page/game.js');   // the zones' looks and art, then the page
if (!DEV) game = game.replace(/\/\*DEV\*\/[\s\S]*?\/\*END DEV\*\//g, '');
let js = '(function () {\n' + physics + '\n' + rules + '\n' + game + '\n})();\n';
if (!DEV) {
  const { default: Obfuscator } = await import('javascript-obfuscator');
  js = Obfuscator.obfuscate(js, {
    compact: true,
    target: 'browser',
    identifierNamesGenerator: 'mangled-shuffled',
    renameGlobals: false,
    stringArray: true,
    stringArrayEncoding: [],                 // encoded (rc4, even base64), decoding them made the page 2 to 3 times slower to start
    stringArrayThreshold: 1,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: 2,
    stringArrayWrappersType: 'function',
    splitStrings: true,
    splitStringsChunkLength: 6,
    transformObjectKeys: true,
    numbersToExpressions: true,
    simplify: true,
    // the drawing runs every frame: flatten a little of it, not all
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.2,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.1,
    selfDefending: true,
    disableConsoleOutput: true,
    unicodeEscapeSequence: false,
    seed: 0
  }).getObfuscatedCode();
}
const css = read('src/page/game.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '').replace(/\s*([{};:,>])\s*/g, '$1');
const jsName = 'g.' + hash(js) + '.js', cssName = 's.' + hash(css) + '.css';
write('dist/site/' + jsName, js);
write('dist/site/' + cssName, css);
write('dist/site/favicon.svg', read('src/page/favicon.svg'));
// generated art (prototype: used only with ?art=1)
for (const f of fs.readdirSync(path.join(ROOT, 'src/page/art'))) write('dist/site/art/' + f, fs.readFileSync(path.join(ROOT, 'src/page/art', f)));
write('dist/site/robots.txt', 'User-agent: *\nAllow: /\nDisallow: /api/\n');
// installing it as an app: the manifest, the icons (drawn here, tools/icons.mjs) and the service worker
write('dist/site/sw.js', read('src/page/sw.js'));
write('dist/site/icon-192.png', icon(192));
write('dist/site/icon-512.png', icon(512));
write('dist/site/icon-maskable-512.png', icon(512, { maskable: true }));
write('dist/site/icon-180.png', icon(180, { maskable: true }));          // the iPhone's home screen rounds its own corners
write('dist/site/manifest.webmanifest', JSON.stringify({
  id: '/', name: 'Daily Dungeon Runner', short_name: 'Dungeon Runner',
  description: 'A daily dungeon crawler: a new dungeon every day, the same for everyone.',
  start_url: '/', scope: '/', display: 'fullscreen', display_override: ['fullscreen', 'standalone'], orientation: 'any',
  background_color: '#0c0a10', theme_color: '#0c0a10', categories: ['games'],
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
}, null, 1));

// the page template for the daily job: the asset names in, the day's {{...}} left for it
const page = read('src/page/index.html').replace('[[JS]]', '/' + jsName).replace('[[CSS]]', '/' + cssName)
  .replace(/>\s+</g, '><').replace(/\n+/g, '');
write('dist/daily/page.html', page);
// the kids' dungeon's page (/kids/): the same page, marked data-kids (the script plays the kids' dungeon, sends nothing and
// hides what's .dd-nokids), its own title and words, and not the app's manifest (the app is the main game). Every
// change must find what it changes, so a change to index.html can't quietly leave the kids' page behind.
function kidsPage(html) {
  const swaps = [
    ['<html lang="en" style=', '<html lang="en" data-kids style='],
    ['<title>Daily Dungeon Runner #', '<title>Daily Dungeon Runner Kids #'],
    [/<meta name="description" content="[^"]*">/, '<meta name="description" content="Daily Dungeon Runner Kids: a two-minute daily dungeon for young players. Run and jump past crates, planks, pits, slimes, skeletons and spikes with four hearts, jump the troll and the dragon, and find the exit. A new dungeon every day.">'],
    ['<meta property="og:title" content="Daily Dungeon Runner #', '<meta property="og:title" content="Daily Dungeon Runner Kids #'],
    [/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="A daily dungeon for kids. New dungeon every day!">'],
    ['<link rel="icon" href="favicon.svg"', '<link rel="icon" href="/favicon.svg"'],
    ['<link rel="manifest" href="/manifest.webmanifest">', ''],
    [/aria-label="A hero running through a dungeon[^"]*"/, 'aria-label="A hero running through a dungeon past crates, barrels, rotten planks, pits, slimes, skeletons, fires, bats and spike posts, up and down hills, past a troll halfway, to the dragon guarding the exit. Tap, click or press the space bar to jump, and again in the air to double jump. M mutes the sound."'],
    ['<h1>Daily Dungeon Runner</h1>', '<h1>Dungeon Runner Kids</h1>'],
    [' &middot; Level {{LEVEL}}</span>', '</span>'],
    ['<p class="dd-noscript">Daily Dungeon Runner needs', '<p class="dd-noscript">Daily Dungeon Runner Kids needs'],
    ['<div class="dd-ldname">Daily Dungeon Runner</div>', '<div class="dd-ldname">Dungeon Runner Kids</div>']
  ];
  for (const [from, to] of swaps) {
    if (!(typeof from === 'string' ? html.includes(from) : from.test(html))) throw new Error('kids page: no ' + from + ' in index.html');
    html = html.replace(from, to);
  }
  return html;
}
write('dist/daily/kids.html', kidsPage(page));
for (const f of ['src/physics.js', 'src/generate.js', 'src/kids.js', 'src/render.js', 'src/page/zones.js', 'src/rules.js', 'api/store.js', 'api/book.js', 'api/report.js']) write('dist/daily/' + f, read(f));
write('dist/daily/index.js', read('lambda/daily/index.js'));
// the api Lambda: its code and what it replays runs with (the physics, the rules, the generator)
for (const f of ['api/index.js', 'api/core.js', 'api/book.js', 'api/report.js', 'api/names.js', 'api/push.js', 'api/store.js', 'src/physics.js', 'src/rules.js', 'src/generate.js', 'src/page/zones.js']) {
  write('dist/api/' + f, read(f));
}
// the notifications' Lambda: the sender, and what works out the day
for (const f of ['api/push.js', 'api/store.js', 'src/physics.js', 'src/generate.js', 'src/page/zones.js']) write('dist/push/' + f, read(f));
write('dist/push/index.js', read('lambda/push/index.js'));
console.log((DEV ? 'dev' : 'production') + ' build: dist/site/' + jsName + ' (' + Math.round(js.length / 1024) + ' KB), dist/site/' + cssName);

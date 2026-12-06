// Daily Dungeon Runner: the build.
//   node tools/build.mjs          the production build: the page's script obfuscated, no test hooks
//   node tools/build.mjs --dev    readable, with window.dungeonScene for testing
// Writes dist/site/ (the static files, names hashed), dist/daily/ (the daily Lambda: its code, the generator and the
// page template it renders each morning) and dist/api/ (the api Lambda, which replays runs). The generator and the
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
let game = read('src/page/game.js');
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
    stringArrayEncoding: ['rc4'],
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
for (const f of ['src/physics.js', 'src/generate.js', 'src/render.js', 'api/store.js', 'api/book.js']) write('dist/daily/' + f, read(f));
write('dist/daily/index.js', read('lambda/daily/index.js'));
// the api Lambda: its code and what it replays runs with (the physics, the rules, the generator)
for (const f of ['api/index.js', 'api/core.js', 'api/book.js', 'api/names.js', 'api/store.js', 'src/physics.js', 'src/rules.js', 'src/generate.js']) {
  write('dist/api/' + f, read(f));
}
console.log((DEV ? 'dev' : 'production') + ' build: dist/site/' + jsName + ' (' + Math.round(js.length / 1024) + ' KB), dist/site/' + cssName);

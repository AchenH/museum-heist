/**
 * Bundles the normal Vite dist output into ONE self-contained HTML file:
 * CSS inlined, JS inlined, all runtime images embedded as data URLs.
 * Run after `npm run build`: npm run build:single
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const release = path.join(root, 'release');
const OUT = path.join(release, 'museum-heist-v0.5-single.html');

const THEMES = ['public', 'ancient', 'clock', 'gallery', 'astro', 'service', 'vent'];
const ATLAS_KEYS = [
  'p01',
  'p02',
  'p03',
  'p04',
  'p05',
  'p06',
  'p07',
  'p08',
  'camera',
  'treasures',
  'p07m2_a',
  'p07m2_b',
  'p07m2_c',
  'g02_a',
  'g02_b',
];
const UI_ICONS = ['skill_hook', 'skill_fold', 'skill_pulse'];

const png = (abs) => {
  if (!fs.existsSync(abs)) throw new Error(`missing asset: ${abs}`);
  return `data:image/png;base64,${fs.readFileSync(abs).toString('base64')}`;
};

let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const scriptMatch = html.match(/<script[^>]*\ssrc="(?:\.\/|\/)?(assets\/[^"]+\.js)"[^>]*><\/script>/);
const cssMatch = html.match(/<link[^>]*rel="stylesheet"[^>]*href="(?:\.\/|\/)?(assets\/[^"]+\.css)"[^>]*>/);
if (!scriptMatch) throw new Error('cannot find built JS <script> in dist/index.html');
if (!cssMatch) throw new Error('cannot find built CSS <link> in dist/index.html');

const assets = {};
let assetCount = 0;
for (const t of THEMES) {
  for (const half of ['floor', 'face']) {
    assets[`mat:${t}:${half}`] = png(path.join(root, 'public', 'assets', 'materials', `${t}_${half}.png`));
    assetCount++;
  }
}
for (const a of ATLAS_KEYS) {
  assets[`atlas:${a}`] = png(path.join(root, 'public', 'assets', 'atlases', `${a}.png`));
  assetCount++;
}

const css = fs.readFileSync(path.join(dist, cssMatch[1]), 'utf8').replace(/<\/style/gi, '<\\/style');
const js = fs.readFileSync(path.join(dist, scriptMatch[1]), 'utf8').replace(/<\/script/gi, '<\\/script');

html = html.replace(cssMatch[0], () => `<style>${css}</style>`);

// Drop Vite modulepreload links (everything is inlined anyway).
html = html.replace(/<link[^>]*rel="modulepreload"[^>]*>/g, '');

const dataScript = `<script>window.__MUSEUM_ASSET_DATA__=${JSON.stringify(assets)};</script>`;
const moduleScript = `<script type="module">${js}</script>`;
// Use function replacers so `$` sequences in bundled code are never interpreted.
html = html.replace(scriptMatch[0], () => `${dataScript}\n${moduleScript}`);

// Inline the three skill icons that live in the static HTML.
let uiCount = 0;
html = html.replace(
  /src="(?:\.\/|\/)?assets\/ui\/(skill_[a-z]+)\.png"/g,
  (all, name) => {
    if (!UI_ICONS.includes(name)) throw new Error(`unexpected UI icon: ${all}`);
    uiCount++;
    return `src="${png(path.join(root, 'public', 'assets', 'ui', `${name}.png`))}"`;
  },
);
if (uiCount !== UI_ICONS.length) throw new Error(`expected ${UI_ICONS.length} UI icons, inlined ${uiCount}`);

// Only the data-URI favicon may remain as an external-looking href/src.
const leftovers = [...html.matchAll(/(?:src|href)="(?!data:)([^"]+)"/g)].map((m) => m[1]);
if (leftovers.length) {
  throw new Error(`single-file build still has external references: ${leftovers.join(', ')}`);
}

fs.mkdirSync(release, { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
const mb = (fs.statSync(OUT).size / (1024 * 1024)).toFixed(2);
console.log(`single file: ${OUT}`);
console.log(`embedded ${assetCount} runtime images + ${uiCount} UI icons, CSS+JS inlined`);
console.log(`size: ${mb} MB (${html.length} chars)`);

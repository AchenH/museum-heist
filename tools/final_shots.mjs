import { chromium } from 'playwright-core';
import path from 'node:path';

const outDir = path.resolve('docs/screenshots');
const EXE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:5173/';
const shots = [
  { name: '00_menu.png', query: '?shot=1&menu=1' },
  { name: '01_1F_overview.png', query: '?shot=1&view=overview&floor=0&overlay=1&peace=1' },
  { name: '02_2F_overview.png', query: '?shot=1&view=overview&floor=1&overlay=1&peace=1' },
  { name: '03_east_antiquities.png', query: '?shot=1&view=follow&floor=0&overlay=0&peace=1&x=10&y=8' },
  { name: '04_clock_hall.png', query: '?shot=1&view=follow&floor=0&overlay=1&peace=1&x=33.2&y=6.4' },
  { name: '05_gallery.png', query: '?shot=1&view=follow&floor=1&overlay=1&peace=1&x=9&y=8' },
  { name: '06_celestial_hall.png', query: '?shot=1&view=follow&floor=1&overlay=1&peace=1&x=36&y=12' },
  { name: '07_gameplay_hud.png', query: '?shot=1&view=follow&floor=0&overlay=1&peace=1' },
  {
    name: '08_stealth_hide.png',
    query: '?shot=1&view=follow&floor=0&overlay=1&peace=1&x=14&y=7',
    action: async (page) => {
      await page.keyboard.press('KeyX');
      await page.waitForTimeout(300);
    },
  },
];

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
for (const shot of shots) {
  await page.goto(BASE + shot.query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__museum && window.__museum.floors, { timeout: 10000 });
  await page.waitForTimeout(600);
  if (shot.action) await shot.action(page);
  await page.screenshot({ path: path.join(outDir, shot.name) });
  console.log('saved', shot.name);
}
await browser.close();

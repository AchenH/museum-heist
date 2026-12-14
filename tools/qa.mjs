import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const OUT = path.resolve('shots');
fs.mkdirSync(OUT, { recursive: true });
const EXE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://127.0.0.1:5173/';

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 820 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE ' + m.text());
});

async function open(query) {
  await page.goto(BASE + '?' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__museum && window.__museum.floors, { timeout: 10000 });
  await page.waitForTimeout(450);
}
async function shot(name) {
  const p = path.join(OUT, name + '.png');
  await page.screenshot({ path: p });
  console.log('shot', p);
}
const state = () => page.evaluate(() => window.__museum.state);
const summary = (s) => ({
  game: s.gameState,
  floor: s.floorIndex,
  overlay: s.overlay,
  camMode: s.camMode,
  alarm: +s.alarm.toFixed(1),
  ceiling: s.alarmPeak,
  anim: s.anim,
  player: `${Math.round(s.player.x)},${Math.round(s.player.y)} folded=${s.player.folded}`,
  carry: s.carry.map((c) => c.name),
  taken: s.taken,
  key: s.hasKeycard,
  cast: s.cast && s.cast.kind,
  guards: s.guards.map((g) => `${g.floor}:${g.state}`),
});

/* 1. menu -> start -> pause -> resume */
await open('shot=1&menu=1');
let st = await state();
console.log('menu state:', st.gameState, 'modalHidden=', await page.locator('#modal').getAttribute('class'));
await shot('qa_menu');
await page.click('#modalStart');
await page.waitForTimeout(300);
st = await state();
console.log('after Start:', summary(st), 'music=', st.musicPlaying);
await shot('qa_game_start');
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
st = await state();
console.log('after Esc (pause):', st.gameState, 'music=', st.musicPlaying, 'modal=', await page.locator('#modal').getAttribute('class'));
await shot('qa_pause');
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
st = await state();
console.log('after Esc (resume):', st.gameState, 'music=', st.musicPlaying);
await page.keyboard.press('KeyH');
await page.waitForTimeout(100);
console.log('overlay after H:', (await state()).overlay);
await page.keyboard.press('Space');
await page.waitForTimeout(200);
console.log('after Space camMode:', (await state()).camMode);

/* 2. skills under peace mode */
await open('shot=1&view=follow&floor=0&overlay=1&peace=1&x=13&y=7');
await page.keyboard.press('KeyR');
await page.waitForTimeout(700);
st = await state();
console.log('after R hook:', summary(st), 'cd=', await page.locator('[data-cd="hook"]').textContent());
await shot('qa_hook_after');

await open('shot=1&view=follow&floor=0&overlay=1&peace=1&x=12.5&y=21.5');
await page.keyboard.down('KeyD');
await page.waitForTimeout(420);
await page.keyboard.up('KeyD');
const normalBlocked = await state();
await page.keyboard.press('KeyC');
await page.waitForTimeout(120);
await shot('qa_fold_idle');
await page.keyboard.down('KeyD');
await page.waitForTimeout(260);
await page.keyboard.up('KeyD');
const foldedInDuct = await state();
await shot('qa_fold_vent');
console.log('duct entry:', summary(normalBlocked).player, '->', summary(foldedInDuct).player);
await page.keyboard.press('KeyC');
await page.waitForTimeout(100);
const unfoldBlocked = await state();
console.log('unfold in duct blocked:', unfoldBlocked.player.folded, 'toast=', await page.locator('#toast').textContent());
await page.keyboard.down('KeyD');
await page.waitForTimeout(500);
await page.keyboard.up('KeyD');
const throughDuct = await state();
console.log('through duct:', summary(throughDuct).player, 'zone=', await page.locator('#zoneName').textContent());
await page.keyboard.press('KeyC');
await page.waitForTimeout(100);
console.log('unfold in security:', (await state()).player.folded);

await open('shot=1&view=follow&floor=0&overlay=1&peace=1&x=38&y=7');
await page.keyboard.press('KeyF');
await page.waitForTimeout(730);
st = await state();
console.log('after F pulse:', summary(st), 'cooldown=', await page.locator('[data-cd="pulse"]').textContent(), 'toast=', await page.locator('#toast').textContent());
await shot('qa_pulse_after');

/* 3. E pickup + keycard + key door + lockpick */
await open('shot=1&view=follow&floor=0&overlay=0&peace=1&x=10.5&y=7.4');
await page.keyboard.press('KeyE');
await page.waitForTimeout(500);
console.log('E pick artifact:', summary(await state()).carry, 'taken=', (await state()).taken);
await shot('qa_pickup_e');

await open('shot=1&view=follow&floor=0&overlay=1&peace=1&x=22.5&y=22.5');
console.log('security door closed sight:', await page.evaluate(() => window.__museum.visionTest(22.5, 22.6, 19.5, 22.6)));
await page.keyboard.press('KeyE');
await page.waitForTimeout(150);
console.log('security door without card:', (await state()).doorOpen?.['0:security-door'], 'toast=', await page.locator('#toast').textContent());
await page.evaluate(() => window.__museum.teleport(10.5, 23.9));
await page.waitForTimeout(120);
console.log('hint near keycard (lobby desk):', await page.locator('#interactHint').textContent());
await page.keyboard.press('KeyE');
await page.waitForTimeout(150);
console.log('after keycard E: key=', (await state()).hasKeycard);
await page.evaluate(() => window.__museum.teleport(22.5, 22.5));
await page.waitForTimeout(120);
await page.keyboard.press('KeyE');
await page.waitForTimeout(150);
console.log('security door with card:', (await state()).doorOpen?.['0:security-door'], 'toast=', await page.locator('#toast').textContent());
console.log('security door opened sight:', await page.evaluate(() => window.__museum.visionTest(22.5, 22.6, 19.5, 22.6)));

await page.evaluate(() => window.__museum.teleport(39.4, 21.5));
await page.waitForTimeout(120);
console.log('hint near clean door:', await page.locator('#interactHint').textContent());
await page.keyboard.press('KeyE');
await page.waitForTimeout(1300);
console.log('clean door after lockpick:', (await state()).doorOpen?.['0:clean-door'], 'toast=', await page.locator('#toast').textContent());

/* 3b. switches: camera power & IR master switch */
await open('shot=1&view=follow&floor=0&overlay=1&peace=1&x=19.4&y=20.0');
console.log('hint near cam switch:', await page.locator('#interactHint').textContent());
await page.keyboard.press('KeyE');
await page.waitForTimeout(120);
console.log('cam switch:', (await state()).camOffUntil > (await state()).time, 'toast=', await page.locator('#toast').textContent());

await open('shot=1&view=follow&floor=1&overlay=1&peace=1&x=43.4&y=3.4');
console.log('hint near IR switch:', await page.locator('#interactHint').textContent());
await page.keyboard.press('KeyE');
await page.waitForTimeout(120);
console.log('IR switch:', (await state()).irOffUntil > (await state()).time, 'toast=', await page.locator('#toast').textContent());

/* 4. stairs */
await open('shot=1&view=follow&floor=1&overlay=1&peace=1&x=24.5&y=20.5');
console.log('stairs hint:', await page.locator('#interactHint').textContent());
await page.keyboard.press('KeyE');
await page.waitForTimeout(250);
console.log('after stairs E floor=', (await state()).floorIndex);

/* 5. camera detection + alarm (real AI) */
await open('shot=1&view=follow&floor=0&overlay=1&peace=0&x=23.5&y=14.7');
await page.waitForTimeout(1500);
st = await state();
console.log('camera exposure: alarm=', st.alarm.toFixed(1), 'guards=', st.guards.map((g) => g.state), 'game=', st.gameState);
await shot('qa_camera_alarm');

/* 6. guard sight -> call -> chase -> caught */
await open('shot=1&view=follow&floor=0&overlay=0&peace=0');
const g0 = (await state()).guards.find((g) => g.floor === 0 && g.state === 'patrol');
if (g0) {
  await page.evaluate(([x, y]) => window.__museum.teleport(x / 32, y / 32), [g0.x, g0.y]);
  await page.waitForTimeout(300);
  console.log('guard adjacent state:', (await state()).guards[0].state, 'game=', (await state()).gameState);
  await page.waitForTimeout(1400);
  st = await state();
  console.log('after guard catch: game=', st.gameState, 'detections=', st.detections, 'title=', await page.locator('.modal-title').textContent().catch(() => 'none'));
  await shot('qa_caught');
  const retry = await page.locator('#modalRetry').count();
  if (retry) {
    await page.click('#modalRetry');
    await page.waitForTimeout(200);
    console.log('after retry game=', (await state()).gameState, 'carry=', (await state()).carry.length, 'alarm=', (await state()).alarm);
  }
} else {
  console.log('NO guard found for catch test');
}

/* 7. objective + extraction win */
await open('shot=1&view=follow&floor=0&overlay=0&peace=1');
for (const [tx, ty] of [
  [10.5, 7.4],
  [16.9, 9.4],
  [36.0, 8.0],
]) {
  await page.evaluate(([x, y]) => window.__museum.teleport(x, y), [tx, ty]);
  await page.waitForTimeout(100);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(180);
}
st = await state();
console.log('goal pickup:', summary(st).carry, 'value=', st.carry.reduce((s, c) => s + c.value, 0));
await page.evaluate(() => window.__museum.teleport(38.0, 29.4));
await page.waitForTimeout(3500);
st = await state();
console.log('after extraction: game=', st.gameState, 'title=', await page.locator('.modal-title').textContent().catch(() => 'none'));
await shot('qa_win');
await page.click('#modalTitle');
await page.waitForTimeout(180);
console.log('menu best record line:', await page.locator('.best-line').textContent());
const beforeMute = (await state()).soundMuted;
await page.keyboard.press('KeyM');
await page.waitForTimeout(100);
console.log('sound mute toggle:', beforeMute, '->', (await state()).soundMuted, 'toast=', await page.locator('#toast').textContent());
await page.keyboard.press('KeyM');
await page.waitForTimeout(80);

/* 8. walkability: start -> public corridor, and clean room after lockpick */
await open('shot=1&view=follow&floor=0&overlay=0&peace=1');
const y0 = (await state()).player.y;
await page.keyboard.down('KeyW');
await page.waitForTimeout(2700);
await page.keyboard.up('KeyW');
st = await state();
console.log('walk north from start:', Math.round(y0), '->', Math.round(st.player.y), 'zone=', await page.locator('#zoneName').textContent());

await open('shot=1&view=follow&floor=0&overlay=0&peace=1&x=39.4&y=21.5');
await page.keyboard.press('KeyE');
await page.waitForTimeout(1300);
await page.keyboard.down('KeyD');
await page.waitForTimeout(650);
await page.keyboard.up('KeyD');
st = await state();
console.log('enter clean room after unlock:', Math.round(st.player.x), 'zone=', await page.locator('#zoneName').textContent());

/* 9. prop occlusion & active hiding */
await open('shot=1&view=follow&floor=0&overlay=1&peace=1');
console.log(
  'vision occluder (camera 18.4,3.3): behind screen ->',
  await page.evaluate(() => window.__museum.visionTest(18.4, 3.3, 11.8, 6.0)),
  '| clear point ->',
  await page.evaluate(() => window.__museum.visionTest(18.4, 3.3, 12.5, 4.2)),
);

await open('shot=1&view=follow&floor=0&overlay=0&peace=1&x=14&y=7');
console.log('hint near folding screen:', await page.locator('#interactHint').textContent());
await page.keyboard.press('KeyX');
await page.waitForTimeout(180);
st = await state();
console.log('hide in screen:', 'hidden=', st.player.hidden, 'hint=', await page.locator('#interactHint').textContent(), 'toast=', await page.locator('#toast').textContent());
await shot('qa_hidden');
await page.waitForTimeout(350);
await page.keyboard.press('KeyX');
await page.waitForTimeout(120);
console.log('leave hide by X:', 'hidden=', (await state()).player.hidden);
await page.keyboard.press('KeyX');
await page.waitForTimeout(350);
await page.keyboard.down('KeyD');
await page.waitForTimeout(180);
await page.keyboard.up('KeyD');
console.log('leave hide by moving:', 'hidden=', (await state()).player.hidden);

/* 10. guard gives up after losing sight (leave the scene) */
await open('shot=1&view=follow&floor=0&overlay=0&peace=0');
const guardA = (await state()).guards.find((g) => g.floor === 0);
if (guardA) {
  await page.evaluate(([x, y]) => window.__museum.teleport(x / 32, y / 32), [guardA.x, guardA.y]);
  const t0 = Date.now();
  let called = false;
  let maxNotice = 0;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(100);
    const s = await state();
    maxNotice = Math.max(maxNotice, s.guards[0].notice);
    if (s.guards[0].state === 'call') {
      called = true;
      break;
    }
  }
  console.log('guard notice threshold -> call:', called, 'ms=', Date.now() - t0, 'maxNotice=', maxNotice.toFixed(2));
  await page.evaluate(() => window.__museum.teleport(24.5, 20.5));
  let finalStates = [];
  let returnedAt = -1;
  const t1 = Date.now();
  for (let i = 0; i < 160; i++) {
    await page.waitForTimeout(100);
    const s = await state();
    finalStates = s.guards.filter((g) => g.floor === 0).map((g) => g.state);
    if (s.guards[0].state === 'patrol' && s.gameState === 'playing') {
      returnedAt = Date.now() - t1;
      break;
    }
    if (s.gameState !== 'playing') break;
  }
  console.log('guard returns after losing sight:', returnedAt >= 0, 'ms=', returnedAt, 'states=', finalStates.join(','));
}

/* 11. Q: drop and pick back up (peace mode) */
await open('shot=1&view=follow&floor=0&overlay=0&peace=1&x=10.5&y=7.4');
await page.keyboard.press('KeyE');
await page.waitForTimeout(300);
console.log('Q setup carry:', (await state()).carry.map((c) => c.name), 'taken=', (await state()).taken);
await page.keyboard.press('KeyQ');
await page.waitForTimeout(200);
st = await state();
console.log('after Q drop: carry=', st.carry.map((c) => c.name), 'dropped=', st.dropped.map((d) => `${d.item}:${d.state}`), 'taken=', st.taken);
await shot('qa_dropped');
await page.keyboard.press('KeyE');
await page.waitForTimeout(300);
st = await state();
console.log('after E repick: carry=', st.carry.map((c) => c.name), 'dropped=', st.dropped.length, 'taken=', st.taken);

/* 12. Q drop near a guard -> guard carries it back to the pedestal and posts there */
await open('shot=1&view=follow&floor=0&overlay=0&peace=0&x=10.5&y=7.4');
await page.keyboard.press('KeyE');
await page.waitForTimeout(180);
let gs = (await state()).guards.filter((g) => g.floor === 0 && g.state === 'patrol');
if (gs.length) {
  const target = gs[0];
  await page.evaluate(([x, y]) => window.__museum.teleport(x / 32, y / 32), [target.x, target.y]);
  await page.waitForTimeout(60);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(60);
  await page.evaluate(() => window.__museum.teleport(24.5, 20.5));
  let sawCarry = false;
  let sawPost = false;
  let delivered = false;
  let states = '';
  const t0 = Date.now();
  for (let i = 0; i < 320; i++) {
    await page.waitForTimeout(80);
    const s = await state();
    if (s.guards.some((g) => g.state === 'carry')) sawCarry = true;
    if (s.guards.some((g) => g.state === 'post')) sawPost = true;
    states = s.guards.map((g) => g.state).join(',');
    if (s.dropped.length === 0 && !s.taken.includes('0:mask')) {
      delivered = true;
      break;
    }
    if (s.gameState !== 'playing') break;
  }
  st = await state();
  console.log(
    'guard carry-back:',
    `sawCarry=${sawCarry} sawPost=${sawPost} delivered=${delivered} ms=${Date.now() - t0}`,
    'dropped=', st.dropped.length,
    'taken=', st.taken,
    'game=', st.gameState,
    'states=', states,
  );
  await shot('qa_guard_post');
} else {
  console.log('NO patrol guard found for carry test');
}

console.log('errors:', errors.length ? errors : 'none');
await browser.close();

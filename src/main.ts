import './style.css';
import { WORLD, COLS, ROWS, TILE } from './data/museum';
import { buildFloors, buildPatrolRoute, routePoint, type PatrolRoute } from './core/grid';
import { pointBlocked } from './core/collision';
import { buildNavFloors, findGuardPath, type NavFloor } from './core/nav';
import { buildVisionFloors, closedDoorRects, visionClear } from './core/vision';
import { loadBestRecord, saveBestRecord, type BestRecord } from './core/records';
import { sfx } from './audio/sfx';
import {
  GUARD_FOV,
  GUARD_SIGHT_RANGE,
  GUARD_CALL_ALERT_RANGE,
  GUARD_CHASE_SPEED,
  GUARD_INVESTIGATE_SPEED,
  GUARD_CALL_TIME,
  GUARD_LOSE_SIGHT,
  GUARD_SEARCH_WAIT,
  GUARD_CATCH_DIST,
  GUARD_CARRY_SPEED,
  GUARD_POST_TIME,
  GUARD_PICKUP_DIST,
  GUARD_NOTICE_THRESHOLD,
  GUARD_SUSPICIOUS_THRESHOLD,
  GUARD_NOTICE_RATE_FAR,
  GUARD_NOTICE_RATE_NEAR,
  GUARD_NOTICE_DECAY,
  GUARD_ALARM_RATE,
  CAMERA_ALARM_RATE,
  CAMERA_NOTICE_TIME,
  CAMERA_CALL_TIME,
  CAMERA_CALL_INTERVAL,
  LASER_HIT_ALARM,
  LASER_HIT_COOLDOWN,
  ALARM_DECAY,
  ALARM_MAX,
} from './core/gameplay';
import type { ArtifactItem, ArtifactSpec, DoorSpec, FloorIndex, PickupSpec } from './core/types';
import { loadAssets } from './render/assets';
import {
  SceneRenderer,
  VIEW_W,
  VIEW_H,
  type GuardAnimState,
  type GuardView,
  type NoiseFx,
  type PlayerAnim,
  type PlayerView,
  type PulseFx,
} from './render/scene';

const WORLD_W = COLS * TILE;
const WORLD_H = ROWS * TILE;
const OVERVIEW_ZOOM = 0.5;
const OVERVIEW_CX = WORLD_W / 2;
const OVERVIEW_CY = WORLD_H / 2 - 36;
const STAIR_LANDING = { x: 24.5, y: 20.5 };

const BASE_SPEED = 182;
const SPRINT_MUL = 1.45;
const WEIGHT_PENALTY = 0.14;
const CARRY_MAX = 4;
const PLAYER_RADIUS_NORMAL = 10.5;
const PLAYER_RADIUS_FOLDED = 6.5;
const HOOK_RANGE = 4.2 * TILE;
const HOOK_CAST = 0.56;
const HOOK_CD = 8;
const HOOK_NOISE = 130;
const PULSE_CAST = 0.52;
const PULSE_CD = 20;
const PULSE_RADIUS = 4 * TILE;
const PULSE_OFF_TIME = 6;
const PULSE_NOISE = 220;
const MANUAL_STEAL_NOISE = 120;
const SPRINT_NOISE_INTERVAL = 0.45;
const SPRINT_NOISE_RADIUS = 105;
const PICK_TIME = 1.1;
const PICK_NOISE = 85;
const DROP_NOISE = 130;

const GOAL_ITEMS = 3;
const GOAL_VALUE = 1200;
const EXIT_X0 = 36.2 * TILE;
const EXIT_X1 = 39.8 * TILE;
const EXIT_Y0 = 29.0 * TILE;
const EXIT_Y1 = 30.0 * TILE;
const EXTRACT_BASE = 2.0;
const EXTRACT_PER_ITEM = 0.35;

const CAM_SWITCH_OFF = 25;
const CAM_SWITCH_CD = 45;
const IR_SWITCH_OFF = 18;
const IR_SWITCH_CD = 35;

const NOISE_HOOK = 'rgba(255,196,110,0.62)';
const NOISE_PULSE = 'rgba(170,255,244,0.72)';

const DOOR_NAMES: Record<string, string> = {
  'security-door': '监控室门',
  'storage-door': '库房门',
  'clean-door': '清洁间门',
  'locker-door': '更衣室门',
  'archive-door': '档案室门',
  'east-door': '修复间门',
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const stage = $<HTMLDivElement>('stage');
const canvas = $<HTMLCanvasElement>('scene');
const ctx = canvas.getContext('2d', { alpha: false })!;
const loading = $<HTMLDivElement>('loading');
const loadingText = $<HTMLDivElement>('loadingText');
const loadingBar = $<HTMLDivElement>('loadingBar');
const btnOverlay = $<HTMLButtonElement>('btnOverlay');
const btnView = $<HTMLButtonElement>('btnView');
const viewLabel = $<HTMLSpanElement>('viewLabel');
const legend = $<HTMLElement>('legend');
const zoneFloor = $<HTMLSpanElement>('zoneFloor');
const zoneName = $<HTMLDivElement>('zoneName');
const zoneDesc = $<HTMLDivElement>('zoneDesc');
const zoneArtifacts = $<HTMLDivElement>('zoneArtifacts');
const interactHint = $<HTMLDivElement>('interactHint');
const toast = $<HTMLDivElement>('toast');
const carryBar = $<HTMLDivElement>('carryBar');
const runHud = $<HTMLDivElement>('runHud');
const hudAlarmFill = $<HTMLElement>('hudAlarmFill');
const hudAlarmVal = $<HTMLElement>('hudAlarmVal');
const hudTime = $<HTMLElement>('hudTime');
const hudGoal = $<HTMLElement>('hudGoal');
const hudKeycard = $<HTMLElement>('hudKeycard');
const modal = $<HTMLDivElement>('modal');
const modalInner = $<HTMLDivElement>('modalInner');

type CamMode = 'follow' | 'overview' | 'free';
type GameState = 'menu' | 'playing' | 'paused' | 'won' | 'lost';
type GuardAI = 'patrol' | 'investigate' | 'chase' | 'call' | 'carry' | 'post';

interface GuardRuntime {
  floor: FloorIndex;
  route: PatrolRoute;
  dist: number;
  speed: number;
  phase: number;
  x: number;
  y: number;
  face: number;
  ai: GuardAI;
  aiT: number;
  path: { x: number; y: number }[];
  pathTimer: number;
  targetX: number;
  targetY: number;
  waitT: number;
  searching: boolean;
  returning: boolean;
  lastSeenX: number;
  lastSeenY: number;
  lostT: number;
  routeIdx: number;
  /** 0..1 sight meter: builds while the guard can see the thief, decays when hidden */
  notice: number;
  /** dropped exhibit being carried back to its pedestal */
  carryEntry: DroppedArtifact | null;
  postT: number;
}

interface DroppedArtifact {
  key: string;
  floor: FloorIndex;
  item: ArtifactItem;
  name: string;
  value: number;
  /** current world position of the dropped exhibit */
  x: number;
  y: number;
  /** pedestal anchor in world pixels */
  homeX: number;
  homeY: number;
  state: 'ground' | 'carried';
  carrier?: GuardRuntime;
}

interface CarryItem {
  floor: FloorIndex;
  item: ArtifactItem;
  name: string;
  value: number;
}

interface CastRuntime {
  kind: 'hook' | 'pulse';
  t: number;
  dur: number;
  tx?: number;
  ty?: number;
  targetKey?: string;
  targetItem?: ArtifactItem;
  targetName?: string;
  targetValue?: number;
}

interface PickRuntime {
  door: DoorSpec;
  t: number;
  dur: number;
}

interface NoiseRuntime extends NoiseFx {
  floor: FloorIndex;
}

interface InteractOption {
  type: 'stairs' | 'door' | 'artifact' | 'pickup' | 'drop';
  label: string;
  dist: number;
  door?: DoorSpec;
  artifact?: ArtifactSpec;
  pickup?: PickupSpec;
  drop?: DroppedArtifact;
}

interface ResetOptions {
  overlay?: boolean;
  view?: 'overview' | 'follow';
  floor?: FloorIndex;
  x?: number;
  y?: number;
}

interface RunSummary {
  items: number;
  value: number;
  timeUsed: number;
  alarmPeak: number;
  detections: number;
  score: number;
  grade: string;
}

/* ------------------------------------------------------------------ */
/* static world data                                                   */
/* ------------------------------------------------------------------ */

const floors = buildFloors();
const navFloors: NavFloor[] = buildNavFloors(floors);
const visionFloors = buildVisionFloors(floors);
const routesByFloor = WORLD.floors.map((spec, fi) =>
  spec.patrols.map((p) => buildPatrolRoute(floors[fi], p)),
);

function createGuards(): GuardRuntime[] {
  const out: GuardRuntime[] = [];
  WORLD.floors.forEach((spec, fi) => {
    spec.patrols.forEach((p, i) => {
      const route = routesByFloor[fi][i];
      if (!route) return;
      const startDist = (i * 211 + fi * 97) % route.length;
      const rp = routePoint(route, startDist);
      out.push({
        floor: fi as FloorIndex,
        route,
        dist: startDist,
        speed: p.speed ?? 60,
        phase: i * 1.37,
        x: rp.x,
        y: rp.y,
        face: rp.angle,
        ai: 'patrol',
        aiT: 0,
        path: [],
        pathTimer: 0,
        targetX: rp.x,
        targetY: rp.y,
        waitT: GUARD_SEARCH_WAIT,
        searching: false,
        returning: false,
        lastSeenX: rp.x,
        lastSeenY: rp.y,
        lostT: 0,
        routeIdx: 0,
        notice: 0,
        carryEntry: null,
        postT: 0,
      });
    });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* state                                                               */
/* ------------------------------------------------------------------ */

const params = new URLSearchParams(location.search);
let peaceMode = params.get('peace') === '1';

let gameState: GameState = 'menu';
let floorIndex: FloorIndex = 0;
let overlay = true;
let camMode: CamMode = 'overview';
let cam = { x: OVERVIEW_CX, y: OVERVIEW_CY, zoom: OVERVIEW_ZOOM };
let dpr = Math.min(window.devicePixelRatio || 1, 2);
let stageScale = 1;
let renderer: SceneRenderer | null = null;
let ready = false;
let time = 0;
let lastTs = 0;
let lastZoneKey = '';
let lastHintKey = '';
let lastHudSig = '';
let toastTimer: number | undefined;

const keys = new Set<string>();
const doorOpen: Record<string, boolean> = {};
for (const [fi, f] of WORLD.floors.entries()) {
  for (const d of f.doors) doorOpen[`${fi}:${d.id}`] = d.open;
}

const player = {
  x: WORLD.floors[0].start.x * TILE,
  y: WORLD.floors[0].start.y * TILE,
  facing: -Math.PI / 2,
  moving: false,
  sprinting: false,
  folded: false,
  hidden: false,
};

const carry: CarryItem[] = [];
const takenArtifacts = new Set<string>();
const usedPickups = new Set<string>();
let dropped: DroppedArtifact[] = [];
const disabledUntil = new Map<string, number>();
let noises: NoiseRuntime[] = [];
let pulseFx: PulseFx | null = null;
let cast: CastRuntime | null = null;
let pick: PickRuntime | null = null;
let interactT = 0;
let hookReadyAt = 0;
let pulseReadyAt = 0;
let anim: PlayerAnim = 'idle';
let animT = 0;
let sprintNoiseT = 0;
let hideGraceUntil = 0;

let hasKeycard = false;
let camOffUntil = 0;
let camReadyAt = 0;
let irOffUntil = 0;
let irReadyAt = 0;

let alarm = 0;
let alarmPeak = 0;
let detections = 0;
let detectedNow = false;
let extraction = 0;
let wasInExit = false;

let camSeeT: number[][] = [];
let camCallCd: number[][] = [];
let camAlertsNow: boolean[][] = [];
let laserHitAt = new Map<string, number>();
let guards: GuardRuntime[] = createGuards();
let bestRecord: BestRecord | null = loadBestRecord();
let nextAlarmBeepAt = 0;

function resetDetectionState(): void {
  camSeeT = WORLD.floors.map((f) => f.cameras.map(() => 0));
  camCallCd = WORLD.floors.map((f) => f.cameras.map(() => 0));
  camAlertsNow = WORLD.floors.map((f) => f.cameras.map(() => false));
  laserHitAt = new Map();
}

resetDetectionState();

/* ------------------------------------------------------------------ */
/* canvas & stage                                                      */
/* ------------------------------------------------------------------ */

function fitCanvas(): void {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(VIEW_W * dpr);
  const h = Math.round(VIEW_H * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function fitStage(): void {
  const s = Math.min((window.innerWidth - 18) / VIEW_W, (window.innerHeight - 18) / VIEW_H);
  stageScale = Math.max(0.34, Math.min(1.7, s));
  stage.style.transform = `scale(${stageScale})`;
}

window.addEventListener('resize', () => {
  fitCanvas();
  fitStage();
});

/* ------------------------------------------------------------------ */
/* generic UI helpers                                                  */
/* ------------------------------------------------------------------ */

function showToast(text: string, ms = 1500): void {
  toast.textContent = text;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), ms);
}

function toggleSound(): void {
  const muted = sfx.toggle();
  showToast(`声音已${muted ? '关闭' : '开启'} · 按 M 切换`, 1100);
}

function updateOverlayButton(): void {
  btnOverlay.classList.toggle('active', overlay);
  legend.classList.toggle('off', !overlay);
}

function updateViewButton(): void {
  btnView.classList.toggle('active', camMode === 'overview');
  viewLabel.textContent = camMode === 'overview' ? '跟随定位' : '全馆总览';
}

function setOverlay(v: boolean): void {
  overlay = v;
  updateOverlayButton();
}

function updateTabs(): void {
  document.querySelectorAll<HTMLButtonElement>('.floor-tab').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.floor) === floorIndex);
  });
}

function totalValue(): number {
  return carry.reduce((s, c) => s + c.value, 0);
}

function goalMet(): boolean {
  return carry.length >= GOAL_ITEMS && totalValue() >= GOAL_VALUE;
}

function updateZone(force = false): void {
  if (!ready) return;
  const f = floors[floorIndex];
  const tx = Math.floor(player.x / TILE);
  const ty = Math.floor(player.y / TILE);
  const cell = tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS ? f.cells[ty][tx] : null;
  const roomId = cell?.roomId ?? 'corridor';
  const key = `${floorIndex}:${roomId}`;
  if (!force && key === lastZoneKey) return;
  lastZoneKey = key;

  const z = WORLD.zones[roomId] ?? WORLD.zones.corridor;
  zoneFloor.textContent = WORLD.floors[floorIndex].shortName;
  zoneName.textContent = z.name;
  zoneDesc.textContent = z.desc;
  zoneArtifacts.innerHTML = '';

  const roomArtifacts = WORLD.floors[floorIndex].artifacts.filter((a) => {
    if (takenArtifacts.has(`${floorIndex}:${a.item}`)) return false;
    const ax = Math.floor(a.x);
    const ay = Math.floor(a.y);
    return floors[floorIndex].cells[ay]?.[ax]?.roomId === roomId;
  });
  for (const a of roomArtifacts) {
    const chip = document.createElement('span');
    chip.className = 'relic-chip';
    chip.textContent = `${a.name} · ${a.value}`;
    zoneArtifacts.appendChild(chip);
  }
}

function updateCarryHud(): void {
  if (!carry.length) {
    carryBar.innerHTML = '';
    carryBar.classList.remove('show');
    return;
  }
  const total = totalValue();
  carryBar.innerHTML =
    carry.map((c) => `<span class="carry-chip">${c.name} <b>${c.value}</b></span>`).join('') +
    `<span class="carry-total">${carry.length} / ${CARRY_MAX} 件 · 价值 ${total}</span>`;
  carryBar.classList.add('show');
}

function updateRunHud(force = false): void {
  const items = carry.length;
  const value = totalValue();
  const met = goalMet();
  const alarmRounded = Math.round(alarm);
  const alarmWidth = Math.round(Math.max(0, Math.min(100, alarm)) * 10) / 10;
  const secs = Math.floor(time);
  const diff = Math.max(0, 240 - secs);
  const sig = `${alarmRounded}|${alarmWidth}|${secs}|${items}|${value}|${met}|${hasKeycard}`;
  if (!force && sig === lastHudSig) return;
  lastHudSig = sig;
  hudAlarmFill.style.width = `${alarmWidth}%`;
  hudAlarmVal.textContent = String(alarmRounded);
  hudTime.textContent = `${Math.floor(secs / 60)
    .toString()
    .padStart(2, '0')}:${(secs % 60).toString().padStart(2, '0')}`;
  hudGoal.textContent = `${items} / ${GOAL_ITEMS} 件 · ${value} / ${GOAL_VALUE}`;
  hudGoal.classList.toggle('ok', met);
  hudKeycard.textContent = hasKeycard ? '钥匙卡 ✓' : '无钥匙卡';
  hudKeycard.classList.toggle('have', hasKeycard);
  void diff;
}

/* skill buttons */
const skillUi = new Map<string, { btn: HTMLButtonElement; cd: HTMLElement; name: HTMLElement }>();
document.querySelectorAll<HTMLButtonElement>('.skill-btn').forEach((btn) => {
  const key = btn.dataset.skill ?? '';
  const cd = btn.querySelector<HTMLElement>('.skill-cd');
  const name = btn.querySelector<HTMLElement>('.skill-name');
  if (!key || !cd || !name) return;
  skillUi.set(key, { btn, cd, name });
});
const lastSkillHud: Record<string, string> = {};
function updateSkillHud(): void {
  const set = (key: string, sig: string, apply: () => void): void => {
    if (lastSkillHud[key] === sig) return;
    lastSkillHud[key] = sig;
    apply();
  };
  const remHook = Math.max(0, hookReadyAt - time);
  const remPulse = Math.max(0, pulseReadyAt - time);
  set('hook', `${remHook > 0 ? Math.ceil(remHook) : 0}`, () => {
    const u = skillUi.get('hook');
    if (!u) return;
    u.btn.classList.toggle('cooling', remHook > 0);
    u.cd.textContent = remHook > 0 ? String(Math.ceil(remHook)) : '';
  });
  set('pulse', `${remPulse > 0 ? Math.ceil(remPulse) : 0}`, () => {
    const u = skillUi.get('pulse');
    if (!u) return;
    u.btn.classList.toggle('cooling', remPulse > 0);
    u.cd.textContent = remPulse > 0 ? String(Math.ceil(remPulse)) : '';
  });
  set('fold', player.folded ? '1' : '0', () => {
    const u = skillUi.get('fold');
    if (!u) return;
    u.btn.classList.toggle('active', player.folded);
    u.name.textContent = player.folded ? '展开形态' : '收纳形态';
  });
}

/* modal screens */
function hideModal(): void {
  modal.classList.add('hidden');
  modalInner.innerHTML = '';
}

function bindModal(id: string, fn: () => void): void {
  const el = document.getElementById(id) as HTMLButtonElement | null;
  if (el) el.addEventListener('click', fn);
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
}

function showMenu(): void {
  const b = bestRecord;
  const bestLine = b
    ? `最佳记录：${b.grade} · ${b.score} 分 · 价值 ${b.value} · ${fmtTime(b.timeUsed)}`
    : '最佳记录：尚无 · 完成一次撤离后会记在这里';
  modalInner.innerHTML = `
    <div class="modal-card">
      <div class="modal-kicker">MUSEUM HEIST · SINGLE PLAYER</div>
      <div class="modal-title">博物馆小偷：搜打撤</div>
      <p class="modal-lead">午夜闭馆后，从 1F 后勤通道潜入两层博物馆。带上至少 <b>3 件展品</b>、总价值 <b>≥1200</b>，回到 <b>1F 卷帘门</b> 原地站定撤离。</p>
      <div class="modal-section">
        <div class="modal-sub">行动要点</div>
        <div class="mission-list">
          <span><b>窃光钩 R</b> 钩取 4 格内展品</span>
          <span><b>收纳形态 C</b> 钻进通风管</span>
          <span><b>过载脉冲 F</b> 停摆设备 6 秒</span>
          <span><b>E</b> 取物 / 开关门 / 上下楼</span>
          <span>被警卫盯上会停滞；断开视线或躲进掩体后，他会搜索并离开</span>
          <span>警报满 100 或被抓住即失败</span>
        </div>
        <div class="keys-mini"><kbd>WASD</kbd>移动 <kbd>Shift</kbd>冲刺 <kbd>E</kbd>交互 <kbd>X</kbd>躲藏 <kbd>R</kbd>窃光钩 <kbd>C</kbd>折叠 <kbd>F</kbd>过载脉冲 <kbd>Q</kbd>丢下 <kbd>V</kbd>跟随 <kbd>Space</kbd>总览 <kbd>H</kbd>标注 <kbd>M</kbd>声音 <kbd>Esc</kbd>暂停</div>
      </div>
      <div class="modal-actions"><button class="btn primary" id="modalStart">开始潜入</button></div>
      <div class="modal-foot best-line">${bestLine}</div>
      <div class="modal-foot">P-07「拾光」Mk-II × G-02「夜巡」 · 潜入原型 v0.5</div>
    </div>`;
  modal.classList.remove('hidden');
  bindModal('modalStart', () => startRun(false));
}

function showPause(): void {
  modalInner.innerHTML = `
    <div class="modal-card">
      <div class="modal-kicker">PAUSED</div>
      <div class="modal-title">行动暂停</div>
      <p class="modal-lead">警报 ${Math.round(alarm)} / ${ALARM_MAX} · 已用 ${Math.floor(time / 60)
        .toString()
        .padStart(2, '0')}:${(Math.floor(time) % 60).toString().padStart(2, '0')} · 携带 ${carry.length} 件（价值 ${totalValue()}）</p>
      <div class="modal-actions">
        <button class="btn primary" id="modalResume">继续潜入</button>
        <button class="btn ghost" id="modalRestart">重新开始</button>
        <button class="btn ghost" id="modalTitle">返回标题</button>
      </div>
      <div class="modal-foot">暂停时警卫、警报和技能冷却都会静止。</div>
    </div>`;
  modal.classList.remove('hidden');
  bindModal('modalResume', () => resumeRun());
  bindModal('modalRestart', () => startRun(false));
  bindModal('modalTitle', () => returnToTitle());
}

function summary(): RunSummary {
  const s = { timeRef: 240, timeWeight: 6, alarmWeight: 2 };
  const value = totalValue();
  const score = Math.round(value + Math.max(0, s.timeRef - time) * s.timeWeight - alarmPeak * s.alarmWeight);
  let grade = 'B';
  if (value >= 2500 && time <= 200 && alarmPeak < 45) grade = 'S';
  else if (value >= 1800 && time <= 260) grade = 'A';
  return {
    items: carry.length,
    value,
    timeUsed: time,
    alarmPeak,
    detections,
    score,
    grade,
  };
}

function showResult(success: boolean, reason: string, newRecord = false): void {
  const sum = summary();
  const mm = Math.floor(sum.timeUsed / 60);
  const ss = Math.floor(sum.timeUsed % 60)
    .toString()
    .padStart(2, '0');
  modalInner.innerHTML = `
    <div class="modal-card">
      <div class="modal-kicker">${success ? 'EXTRACTION COMPLETE' : 'MISSION FAILED'}${newRecord ? ' · NEW RECORD' : ''}</div>
      <div class="modal-title ${success ? 'win' : 'lose'}">${success ? '撤离成功' : '行动失败'}</div>
      <div class="result-reason">${reason}</div>
      <div class="result-stats">
        <div><span>带出价值</span><b>${sum.value}</b></div>
        <div><span>展品件数</span><b>${sum.items} / ${CARRY_MAX}</b></div>
        <div><span>用时</span><b>${mm}:${ss}</b></div>
        <div><span>警报峰值</span><b>${Math.round(sum.alarmPeak)}</b></div>
        <div><span>被发现次数</span><b>${sum.detections}</b></div>
        <div><span>${success ? '评分' : '评级'}</span><b class="grade">${success ? sum.grade : '—'}</b></div>
        <div><span>得分</span><b>${success ? sum.score : '—'}</b></div>
        <div><span>目标</span><b>≥${GOAL_ITEMS} 件 · ≥${GOAL_VALUE}</b></div>
      </div>
      <div class="modal-actions">
        <button class="btn primary" id="modalRetry">再来一局</button>
        <button class="btn ghost" id="modalTitle">返回标题</button>
      </div>
      <div class="modal-foot">${success ? 'S：价值 ≥2500、用时 ≤200 秒且警报峰值 <45 · A：价值 ≥1800、用时 ≤260 秒' : '降低警报峰值、避开摄像头与激光，下一局会更好。'}</div>
    </div>`;
  modal.classList.remove('hidden');
  bindModal('modalRetry', () => startRun(false));
  bindModal('modalTitle', () => returnToTitle());
}

/* ------------------------------------------------------------------ */
/* collision helpers                                                   */
/* ------------------------------------------------------------------ */

function playerRadius(): number {
  return player.folded ? PLAYER_RADIUS_FOLDED : PLAYER_RADIUS_NORMAL;
}

function currentBlockers(): { x: number; y: number; w: number; h: number }[] {
  if (!renderer) return [];
  return [...renderer.getColliders(floorIndex), ...renderer.getDoorColliders(floorIndex, doorOpen)];
}

function ventBlockedAt(x: number, y: number, r: number): boolean {
  const f = floors[floorIndex];
  const minTx = Math.floor((x - r) / TILE);
  const maxTx = Math.floor((x + r) / TILE);
  const minTy = Math.floor((y - r) / TILE);
  const maxTy = Math.floor((y + r) / TILE);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) continue;
      const c = f.cells[ty][tx];
      if (c.solid) continue;
      if (!(c.kind === 'duct' || c.theme === 'vent')) continue;
      const px = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE));
      const py = Math.max(ty * TILE, Math.min(y, (ty + 1) * TILE));
      const dx = x - px;
      const dy = y - py;
      if (dx * dx + dy * dy < r * r - 0.01) return true;
    }
  }
  return false;
}

function currentCellIsVent(): boolean {
  const c = floors[floorIndex].cells[Math.floor(player.y / TILE)]?.[Math.floor(player.x / TILE)];
  return !!c && (c.kind === 'duct' || c.theme === 'vent');
}

function tryMove(dx: number, dy: number): number {
  const f = floors[floorIndex];
  const rects = currentBlockers();
  const r = playerRadius();
  let moved = 0;
  const nx = player.x + dx;
  const xOk =
    !pointBlocked(f, nx, player.y, r, rects, COLS, ROWS) && (player.folded || !ventBlockedAt(nx, player.y, r));
  if (xOk) {
    player.x = nx;
    moved += Math.abs(dx);
  }
  const ny = player.y + dy;
  const yOk =
    !pointBlocked(f, player.x, ny, r, rects, COLS, ROWS) && (player.folded || !ventBlockedAt(player.x, ny, r));
  if (yOk) {
    player.y = ny;
    moved += Math.abs(dy);
  }
  return moved;
}

function lineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
  const f = floors[floorIndex];
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor((x1 + (x2 - x1) * t) / TILE);
    const ty = Math.floor((y1 + (y2 - y1) * t) / TILE);
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return false;
    if (f.cells[ty][tx].solid) return false;
  }
  return true;
}

function distPointSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const l2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / l2));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

/* ------------------------------------------------------------------ */
/* camera                                                              */
/* ------------------------------------------------------------------ */

function setOverview(): void {
  camMode = 'overview';
  cam.x = OVERVIEW_CX;
  cam.y = OVERVIEW_CY;
  cam.zoom = OVERVIEW_ZOOM;
  updateViewButton();
}

function setFollow(): void {
  camMode = 'follow';
  cam.zoom = 1;
  cam.x = player.x;
  cam.y = player.y;
  clampCam();
  updateViewButton();
}

function toggleOverview(): void {
  if (camMode === 'overview') setFollow();
  else setOverview();
}

function clampCam(): void {
  cam.zoom = Math.max(0.4, Math.min(2.4, cam.zoom));
  const hw = VIEW_W / 2 / cam.zoom;
  const hh = VIEW_H / 2 / cam.zoom;
  cam.x = hw * 2 >= WORLD_W ? WORLD_W / 2 : Math.max(hw, Math.min(WORLD_W - hw, cam.x));
  cam.y = hh * 2 >= WORLD_H ? WORLD_H / 2 : Math.max(hh, Math.min(WORLD_H - hh, cam.y));
}

/* ------------------------------------------------------------------ */
/* game state & reset                                                  */
/* ------------------------------------------------------------------ */

function resetGame(opts: ResetOptions = {}): void {
  keys.clear();
  cast = null;
  pick = null;
  interactT = 0;
  hookReadyAt = 0;
  pulseReadyAt = 0;
  anim = 'idle';
  animT = 0;
  sprintNoiseT = 0;
  hideGraceUntil = 0;

  floorIndex = opts.floor ?? 0;
  const st = WORLD.floors[floorIndex].start;
  player.x = st.x * TILE;
  player.y = st.y * TILE;
  if (opts.x != null) player.x = opts.x * TILE;
  if (opts.y != null) player.y = opts.y * TILE;
  player.facing = -Math.PI / 2;
  player.moving = false;
  player.sprinting = false;
  player.folded = false;
  player.hidden = false;

  time = 0;
  lastTs = 0;
  nextAlarmBeepAt = 0;
  alarm = 0;
  alarmPeak = 0;
  detections = 0;
  detectedNow = false;
  extraction = 0;
  wasInExit = false;
  hasKeycard = false;
  camOffUntil = 0;
  camReadyAt = 0;
  irOffUntil = 0;
  irReadyAt = 0;

  carry.length = 0;
  takenArtifacts.clear();
  usedPickups.clear();
  dropped = [];
  disabledUntil.clear();
  noises = [];
  pulseFx = null;

  for (const [fi, f] of WORLD.floors.entries()) {
    for (const d of f.doors) doorOpen[`${fi}:${d.id}`] = d.open;
  }
  guards = createGuards();
  resetDetectionState();

  overlay = opts.overlay ?? false;
  camMode = opts.view === 'overview' ? 'overview' : 'follow';
  if (camMode === 'overview') {
    cam.x = OVERVIEW_CX;
    cam.y = OVERVIEW_CY;
    cam.zoom = OVERVIEW_ZOOM;
  } else {
    cam.x = player.x;
    cam.y = player.y;
    cam.zoom = 1;
    clampCam();
  }

  lastZoneKey = '';
  lastHintKey = '';
  lastHudSig = '';
  interactHint.classList.remove('show');
  updateOverlayButton();
  updateViewButton();
  updateTabs();
  updateZone(true);
  updateCarryHud();
  updateSkillHud();
  updateRunHud(true);
  updateInteractHint();
}

function startRun(useParams: boolean): void {
  let opts: ResetOptions = { overlay: false, view: 'follow', floor: 0 };
  if (useParams) {
    const px = Number(params.get('x'));
    const py = Number(params.get('y'));
    opts = {
      overlay: params.has('overlay') ? params.get('overlay') !== '0' : false,
      view: params.get('view') === 'overview' ? 'overview' : 'follow',
      floor: params.get('floor') === '1' ? 1 : 0,
      x: params.has('x') && Number.isFinite(px) ? px : undefined,
      y: params.has('y') && Number.isFinite(py) ? py : undefined,
    };
  }
  resetGame(opts);
  gameState = 'playing';
  hideModal();
  runHud.classList.remove('hidden');
  lastTs = 0;
  updateOverlayButton();
  updateViewButton();
  updateTabs();
  showToast(`行动开始：带出 ≥${GOAL_ITEMS} 件、价值 ≥${GOAL_VALUE}，从 1F 卷帘门撤离`, 2200);
  sfx.play('start');
  sfx.startMusic();
}

function returnToTitle(): void {
  hideModal();
  sfx.stopMusic();
  gameState = 'menu';
  resetGame({ overlay: true, view: 'overview', floor: 0 });
  runHud.classList.add('hidden');
  showMenu();
}

function pauseRun(): void {
  if (gameState !== 'playing') return;
  gameState = 'paused';
  keys.clear();
  player.moving = false;
  player.sprinting = false;
  sfx.stopMusic();
  showPause();
}

function resumeRun(): void {
  if (gameState !== 'paused') return;
  gameState = 'playing';
  hideModal();
  lastTs = 0;
  sfx.startMusic();
}

function endRun(success: boolean, reason: string): void {
  if (gameState !== 'playing') return;
  gameState = success ? 'won' : 'lost';
  keys.clear();
  player.moving = false;
  player.sprinting = false;
  cast = null;
  pick = null;
  interactHint.classList.remove('show');
  let newRecord = false;
  if (success) {
    const sum = summary();
    const saved = saveBestRecord({
      score: sum.score,
      grade: sum.grade,
      value: sum.value,
      items: sum.items,
      timeUsed: sum.timeUsed,
      alarmPeak: sum.alarmPeak,
    });
    newRecord = saved.isNew;
    bestRecord = saved.best;
  }
  sfx.stopMusic();
  sfx.play(success ? 'win' : 'lose');
  showResult(success, reason, newRecord);
  updateSkillHud();
}

function finishExtraction(): void {
  const sum = summary();
  endRun(true, `带出 ${sum.items} 件展品（价值 ${sum.value}），安全撤离`);
}

/* ------------------------------------------------------------------ */
/* floor / doors / interaction                                         */
/* ------------------------------------------------------------------ */

function switchFloor(target: FloorIndex, viaStairs: boolean): void {
  if (target === floorIndex) return;
  floorIndex = target;
  cast = null;
  pick = null;
  interactT = 0;
  player.folded = false;
  player.hidden = false;
  player.sprinting = false;
  player.moving = false;
  extraction = 0;
  wasInExit = false;
  const p = viaStairs ? STAIR_LANDING : WORLD.floors[target].start;
  player.x = p.x * TILE;
  player.y = p.y * TILE;
  player.facing = -Math.PI / 2;
  lastZoneKey = '';
  lastHintKey = '';
  noises = noises.filter((n) => n.floor === target);
  pulseFx = null;
  updateTabs();
  updateZone(true);
  if (camMode === 'overview') {
    cam.x = OVERVIEW_CX;
    cam.y = OVERVIEW_CY;
    cam.zoom = OVERVIEW_ZOOM;
  } else {
    camMode = 'follow';
    cam.zoom = 1;
    cam.x = player.x;
    cam.y = player.y;
    clampCam();
    updateViewButton();
  }
  showToast(`已到 ${WORLD.floors[target].shortName} · ${WORLD.floors[target].tabName}`, 1300);
}

function doorKey(d: DoorSpec): string {
  return `${floorIndex}:${d.id}`;
}

function doorActionLabel(d: DoorSpec): string {
  const nm = DOOR_NAMES[d.id] ?? '门';
  if (doorOpen[doorKey(d)]) return `关门 · ${nm}`;
  if (d.kind === 'key') return hasKeycard ? `刷卡开门 · ${nm}` : `开门 · ${nm}（需钥匙卡）`;
  return `撬锁开门 · ${nm}`;
}

function pickupActionLabel(pk: PickupSpec): string {
  if (pk.kind === 'keycard') return '拿取钥匙卡';
  if (pk.kind === 'camSwitch') {
    return time < camReadyAt ? `监控电闸冷却 ${Math.ceil(camReadyAt - time)}s` : '拉下监控电闸';
  }
  return time < irReadyAt ? `红外总闸冷却 ${Math.ceil(irReadyAt - time)}s` : '关闭红外总闸';
}

function nearestInteract(): InteractOption | null {
  if (!ready) return null;
  const spec = WORLD.floors[floorIndex];
  let best: InteractOption | null = null;

  const st = spec.stairs;
  const sd = Math.hypot(player.x - st.x * TILE, player.y - (st.y * TILE - 24));
  if (sd < 70) {
    best = {
      type: 'stairs',
      dist: sd,
      label: floorIndex === 0 ? '上楼 · 前往 2F' : '下楼 · 前往 1F',
    };
  }
  for (const d of spec.doors) {
    const dist = Math.hypot(player.x - d.x * TILE, player.y - (d.y * TILE - 14));
    if (dist > 60) continue;
    if (!best || dist < best.dist) {
      best = { type: 'door', door: d, dist, label: doorActionLabel(d) };
    }
  }
  for (const a of spec.artifacts) {
    if (takenArtifacts.has(`${floorIndex}:${a.item}`)) continue;
    const dist = Math.hypot(player.x - a.x * TILE, player.y - (a.y * TILE - 14));
    if (dist > 64) continue;
    if (!best || dist < best.dist) {
      best = { type: 'artifact', artifact: a, dist, label: `取走「${a.name}」` };
    }
  }
  for (const pk of spec.pickups) {
    if (pk.kind === 'keycard' && usedPickups.has(`${floorIndex}:keycard`)) continue;
    const dist = Math.hypot(player.x - pk.x * TILE, player.y - (pk.y * TILE - 14));
    if (dist > 58) continue;
    if (!best || dist < best.dist) {
      best = { type: 'pickup', pickup: pk, dist, label: pickupActionLabel(pk) };
    }
  }
  for (const d of dropped) {
    if (d.floor !== floorIndex || d.state !== 'ground') continue;
    const dist = Math.hypot(player.x - d.x, player.y - (d.y - 10));
    if (dist > 58) continue;
    if (!lineOfSight(player.x, player.y - 12, d.x, d.y - 10)) continue;
    if (!best || dist < best.dist) {
      best = { type: 'drop', drop: d, dist, label: `拾起 ${d.name}` };
    }
  }
  return best;
}

const HIDE_KINDS = new Set(['locker', 'curtain', 'crate', 'screen', 'globe', 'clock']);
const HIDE_RANGE = 56;

function nearestHideSpot(): { x: number; y: number; label: string } | null {
  if (!ready || player.hidden || player.folded || cast || pick) return null;
  let best: { x: number; y: number; label: string } | null = null;
  let bestD = HIDE_RANGE;
  for (const h of WORLD.floors[floorIndex].hideSpots) {
    if (!HIDE_KINDS.has(h.kind)) continue;
    const hx = h.x * TILE;
    const hy = h.y * TILE;
    const d = Math.hypot(player.x - hx, player.y - hy);
    if (d >= bestD) continue;
    if (!lineOfSight(player.x, player.y - 12, hx, hy - 12)) continue;
    bestD = d;
    best = { x: hx, y: hy, label: h.label };
  }
  return best;
}

function anyGuardSeesPlayer(): boolean {
  if (peaceMode) return false;
  for (const g of guards) {
    if (g.floor === floorIndex && guardCanSee(g)) return true;
  }
  return false;
}

function toggleHide(): void {
  if (!ready || cast || pick) return;
  if (player.hidden) {
    player.hidden = false;
    sfx.play('unhide');
    showToast('离开藏身处', 800);
    return;
  }
  if (gameState !== 'playing') return;
  if (player.folded) {
    showToast('折叠状态无法躲藏 · 按 C 展开', 1200);
    return;
  }
  const spot = nearestHideSpot();
  if (!spot) {
    showToast('附近没有可用的藏身点', 1000);
    return;
  }
  if (anyGuardSeesPlayer()) {
    showToast('警卫正看着你 · 先遮挡视线再躲', 1300);
    return;
  }
  player.hidden = true;
  player.moving = false;
  player.sprinting = false;
  player.facing = Math.atan2(spot.y - player.y, spot.x - player.x);
  interactT = 0;
  hideGraceUntil = time + 0.28;
  sfx.play('hide');
  showToast(`已躲入${spot.label.replace('藏身·', '')} · 按 X 或移动离开`, 1500);
}

/** Q: put the most recently carried exhibit on the floor. Guards can carry it back home. */
function dropCarried(): void {
  if (!ready || gameState !== 'playing' || cast || pick) return;
  if (player.hidden) {
    showToast('躲藏中 · 先按 X 离开', 900);
    return;
  }
  if (player.folded) {
    showToast('管道里不能丢下展品 · 先按 C 展开', 1100);
    return;
  }
  if (!carry.length) {
    showToast('身上没有可丢下的展品', 900);
    return;
  }
  const last = carry.pop()!;
  const spec = WORLD.floors[floorIndex].artifacts.find((a) => a.item === last.item);
  if (!spec) {
    carry.push(last);
    return;
  }
  let dx = player.x + Math.cos(player.facing) * 16;
  let dy = player.y + Math.sin(player.facing) * 16;
  if (pointBlocked(floors[floorIndex], dx, dy, 5, currentBlockers(), COLS, ROWS)) {
    dx = player.x;
    dy = player.y;
  }
  dropped.push({
    key: `${floorIndex}:${last.item}`,
    floor: floorIndex,
    item: last.item,
    name: last.name,
    value: last.value,
    x: dx,
    y: dy,
    homeX: spec.x * TILE,
    homeY: spec.y * TILE,
    state: 'ground',
  });
  player.facing = Math.atan2(dy - player.y, dx - player.x);
  interactT = 0.3;
  sfx.play('drop');
  const alerted = emitNoise(dx, dy, DROP_NOISE, NOISE_HOOK);
  showToast(
    `丢下 ${last.name}（-${last.value}）${alerted ? ' · 附近警卫会把它搬回展台' : ''}`,
    1800,
  );
  updateCarryHud();
  updateRunHud(true);
  updateInteractHint();
}

function doInteract(): void {
  if (!ready || cast || pick) return;
  if (player.hidden) {
    showToast('躲藏中 · 按 X 或移动离开', 1000);
    return;
  }
  const opt = nearestInteract();
  if (!opt) return;
  if (player.folded) {
    showToast('折叠状态下无法交互 · 按 C 展开', 1100);
    return;
  }
  if (opt.type === 'stairs') {
    switchFloor((floorIndex === 0 ? 1 : 0) as FloorIndex, true);
    return;
  }
  if (opt.type === 'door') {
    const d = opt.door!;
    const key = doorKey(d);
    const nm = DOOR_NAMES[d.id] ?? '门';
    if (doorOpen[key]) {
      doorOpen[key] = false;
      player.facing = Math.atan2(d.y * TILE - player.y, d.x * TILE - player.x);
      interactT = 0.36;
      sfx.play('door');
      showToast(`${nm} · 已关上`, 1000);
      return;
    }
    if (d.kind === 'key') {
      if (!hasKeycard) {
        sfx.play('locked');
        showToast('需要钥匙卡 · 去 1F 入口大厅前台拿', 1500);
        return;
      }
      doorOpen[key] = true;
      player.facing = Math.atan2(d.y * TILE - player.y, d.x * TILE - player.x);
      interactT = 0.4;
      sfx.play('card');
      emitNoise(player.x, player.y, 70, NOISE_HOOK);
      showToast(`${nm} · 已刷卡打开`, 1100);
      return;
    }
    // lockpicking door
    pick = { door: d, t: 0, dur: PICK_TIME };
    player.facing = Math.atan2(d.y * TILE - player.y, d.x * TILE - player.x);
    player.moving = false;
    player.sprinting = false;
    sfx.play('click');
    showToast('撬锁中…保持位置不动', 1100);
    return;
  }
  if (opt.type === 'pickup') {
    const pk = opt.pickup!;
    if (pk.kind === 'keycard') {
      if (usedPickups.has(`${floorIndex}:keycard`)) return;
      usedPickups.add(`${floorIndex}:keycard`);
      hasKeycard = true;
      interactT = 0.4;
      sfx.play('card');
      showToast('取得钥匙卡 · 可开启 1F 监控室与库房', 1600);
      updateCarryHud();
      updateZone(true);
      updateRunHud(true);
      return;
    }
    if (pk.kind === 'camSwitch') {
      if (time < camReadyAt) {
        showToast(`监控电闸冷却中 · ${Math.ceil(camReadyAt - time)} 秒`, 1000);
        return;
      }
      camOffUntil = time + CAM_SWITCH_OFF;
      camReadyAt = time + CAM_SWITCH_CD;
      interactT = 0.4;
      sfx.play('switch');
      showToast(`监控已断电 ${CAM_SWITCH_OFF} 秒 · 所有摄像头暂时失明`, 1500);
      return;
    }
    if (time < irReadyAt) {
      showToast(`红外总闸冷却中 · ${Math.ceil(irReadyAt - time)} 秒`, 1000);
      return;
    }
    irOffUntil = time + IR_SWITCH_OFF;
    irReadyAt = time + IR_SWITCH_CD;
    interactT = 0.4;
    sfx.play('switch');
    showToast(`红外光栅已关闭 ${IR_SWITCH_OFF} 秒`, 1500);
    return;
  }
  if (opt.type === 'drop') {
    const d = opt.drop!;
    if (carry.length >= CARRY_MAX) {
      showToast(`双手已满（${CARRY_MAX} 件）`, 1100);
      return;
    }
    dropped = dropped.filter((x) => x !== d);
    carry.push({ floor: d.floor, item: d.item, name: d.name, value: d.value });
    takenArtifacts.add(d.key);
    interactT = 0.4;
    sfx.play('pickup');
    emitNoise(player.x, player.y, 75, NOISE_HOOK);
    showToast(`拾起 ${d.name}（+${d.value}）`, 1300);
    updateCarryHud();
    updateZone(true);
    updateRunHud(true);
    return;
  }
  const a = opt.artifact!;
  if (carry.length >= CARRY_MAX) {
    showToast(`双手已满（${CARRY_MAX} 件）`, 1100);
    return;
  }
  takenArtifacts.add(`${floorIndex}:${a.item}`);
  carry.push({ floor: floorIndex, item: a.item, name: a.name, value: a.value });
  player.facing = Math.atan2(a.y * TILE - 14 - player.y, a.x * TILE - player.x);
  interactT = 0.46;
  sfx.play('pickup');
  const alerted = emitNoise(player.x, player.y, MANUAL_STEAL_NOISE, NOISE_HOOK);
  showToast(`取走 ${a.name}（+${a.value}）${alerted ? ' · 附近警卫被惊动' : ''}`, 1700);
  updateCarryHud();
  updateZone(true);
}

function updatePick(dt: number): void {
  if (!pick) return;
  pick.t += dt;
  if (pick.t < pick.dur) return;
  const d = pick.door;
  const key = doorKey(d);
  pick = null;
  doorOpen[key] = true;
  interactT = 0.36;
  sfx.play('unlock');
  emitNoise(player.x, player.y, PICK_NOISE, NOISE_HOOK);
  showToast(`${DOOR_NAMES[d.id] ?? '门'} · 撬锁成功`, 1200);
}

/* ------------------------------------------------------------------ */
/* noise & guard AI                                                    */
/* ------------------------------------------------------------------ */

function advancePatrol(g: GuardRuntime, dt: number): void {
  g.dist = (g.dist + g.speed * dt) % g.route.length;
  const rp = routePoint(g.route, g.dist);
  g.x = rp.x;
  g.y = rp.y;
  g.face = rp.angle;
}

function moveGuardAlongPath(g: GuardRuntime, dt: number, speed: number): void {
  let remain = speed * dt;
  let guard = 0;
  while (remain > 0.001 && g.path.length && guard++ < 64) {
    const p = g.path[0];
    const dx = p.x - g.x;
    const dy = p.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d < 2.5) {
      g.path.shift();
      continue;
    }
    const step = Math.min(remain, d);
    g.x += (dx / d) * step;
    g.y += (dy / d) * step;
    g.face = Math.atan2(dy, dx);
    remain -= step;
    if (step >= d - 0.001) g.path.shift();
  }
}

function guardCanSee(g: GuardRuntime): boolean {
  if (g.floor !== floorIndex || player.hidden) return false;
  const dx = player.x - g.x;
  const dy = player.y - g.y;
  const d = Math.hypot(dx, dy);
  if (d > GUARD_SIGHT_RANGE) return false;
  if (d > 28) {
    const a = Math.atan2(dy, dx);
    const diff = Math.atan2(Math.sin(a - g.face), Math.cos(a - g.face));
    if (Math.abs(diff) > GUARD_FOV / 2) return false;
  }
  return visionClear(
    floorIndex,
    floors,
    visionFloors[floorIndex],
    closedDoorRects(floorIndex, doorOpen),
    g.x,
    g.y - 16,
    player.x,
    player.y - 16,
  );
}

function nearestGuardOnFloor(fi: FloorIndex, x: number, y: number): GuardRuntime | null {
  let best: GuardRuntime | null = null;
  let bestD = Infinity;
  for (const g of guards) {
    if (g.floor !== fi) continue;
    const d = Math.hypot(g.x - x, g.y - y);
    if (d < bestD) {
      bestD = d;
      best = g;
    }
  }
  return best;
}

/**
 * Send a guard to check a position. fromAlert lets a guard that is currently
 * calling/chasing give up on its own (otherwise external noise/camera calls
 * never interrupt an active pursuit).
 */
function sendInvestigate(g: GuardRuntime, x: number, y: number, fromAlert = false): void {
  if (!fromAlert && (g.ai === 'chase' || g.ai === 'call' || g.ai === 'carry')) return;
  g.ai = 'investigate';
  g.aiT = 0;
  g.returning = false;
  g.searching = false;
  g.waitT = GUARD_SEARCH_WAIT;
  g.targetX = x;
  g.targetY = y;
  g.lostT = 0;
  if (fromAlert) g.notice = Math.min(g.notice, 0.6);
  g.path = findGuardPath(g.floor, floors, navFloors, g.x, g.y, x, y, doorOpen);
  if (g.path.length === 0) {
    g.searching = true;
    g.waitT = GUARD_SEARCH_WAIT;
  }
}

function startGuardCall(g: GuardRuntime): void {
  if (g.ai === 'call' || g.ai === 'chase') return;
  g.ai = 'call';
  g.aiT = 0;
  g.path = [];
  g.pathTimer = 0;
  g.searching = false;
  g.returning = false;
  g.notice = 1;
  g.lastSeenX = player.x;
  g.lastSeenY = player.y;
  g.face = Math.atan2(player.y - g.y, player.x - g.x);
  detections++;
  sfx.play('guardAlert');
  // nearby guards hear the radio call and head toward the last seen spot
  for (const other of guards) {
    if (other === g || other.floor !== g.floor) continue;
    if (other.ai === 'chase' || other.ai === 'call' || other.ai === 'carry') continue;
    if (Math.hypot(other.x - player.x, other.y - player.y) <= GUARD_CALL_ALERT_RANGE) {
      sendInvestigate(other, player.x, player.y);
    }
  }
}

function startGuardReturn(g: GuardRuntime): void {
  g.returning = true;
  g.searching = false;
  // rejoin the patrol route at the closest point on its polyline
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < g.route.points.length; i++) {
    const p = g.route.points[i];
    const d = Math.hypot(p.x - g.x, p.y - g.y);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  g.routeIdx = bestIdx;
  const rp = g.route.points[bestIdx];
  g.path = findGuardPath(g.floor, floors, navFloors, g.x, g.y, rp.x, rp.y, doorOpen);
  if (g.path.length === 0) {
    g.dist = g.route.cumulative[bestIdx] ?? 0;
    const r = routePoint(g.route, g.dist);
    g.x = r.x;
    g.y = r.y;
    g.face = r.angle;
    g.ai = 'patrol';
    g.aiT = 0;
    g.returning = false;
    g.notice = 0;
  }
}

function nearestDroppedForGuard(g: GuardRuntime): DroppedArtifact | null {
  let best: DroppedArtifact | null = null;
  let bestD = GUARD_PICKUP_DIST;
  for (const d of dropped) {
    if (d.floor !== g.floor || d.state !== 'ground') continue;
    const dist = Math.hypot(g.x - d.x, g.y - d.y);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

function beginGuardCarry(g: GuardRuntime, entry: DroppedArtifact): void {
  entry.state = 'carried';
  entry.carrier = g;
  g.carryEntry = entry;
  g.ai = 'carry';
  g.aiT = 0;
  g.notice = 0;
  g.returning = false;
  g.searching = false;
  g.waitT = 0;
  g.lostT = 0;
  g.postT = 0;
  g.path = findGuardPath(g.floor, floors, navFloors, g.x, g.y, entry.homeX, entry.homeY, doorOpen);
}

function updateGuards(dt: number): void {
  for (const g of guards) {
    g.aiT += dt;

    // A guard carrying a dropped exhibit ignores the player and walks it home.
    if (g.ai === 'carry' && g.carryEntry) {
      const entry = g.carryEntry;
      g.notice = Math.max(0, g.notice - GUARD_NOTICE_DECAY * dt);
      moveGuardAlongPath(g, dt, GUARD_CARRY_SPEED);
      if (g.path.length === 0) {
        takenArtifacts.delete(entry.key);
        dropped = dropped.filter((d) => d !== entry);
        g.carryEntry = null;
        g.ai = 'post';
        g.aiT = 0;
        g.postT = GUARD_POST_TIME;
        g.path = [];
        g.face = Math.atan2(entry.homeY - g.y, entry.homeX - g.x);
        if (entry.floor === floorIndex) updateZone(true);
      }
      continue;
    }

    const onFloor = g.floor === floorIndex;
    const sees = !peaceMode && onFloor && !player.hidden && guardCanSee(g);
    g.notice = Math.max(0, g.notice - GUARD_NOTICE_DECAY * dt);

    if (sees) {
      const d = Math.hypot(player.x - g.x, player.y - g.y);
      const rate =
        GUARD_NOTICE_RATE_FAR +
        (1 - Math.min(1, d / GUARD_SIGHT_RANGE)) * (GUARD_NOTICE_RATE_NEAR - GUARD_NOTICE_RATE_FAR);
      g.lastSeenX = player.x;
      g.lastSeenY = player.y;
      if (g.ai === 'patrol' || g.ai === 'investigate' || g.ai === 'post') {
        g.notice = Math.min(1, g.notice + rate * dt);
        if (g.notice >= GUARD_NOTICE_THRESHOLD) startGuardCall(g);
      } else {
        g.notice = 1;
      }
    }
    if (peaceMode) {
      if (g.ai === 'patrol') advancePatrol(g, dt);
      continue;
    }

    // Guards on routine duty pick up an exhibit lying right next to them.
    if (
      !sees &&
      (g.ai === 'patrol' || g.ai === 'investigate' || g.ai === 'post') &&
      !g.returning
    ) {
      const item = nearestDroppedForGuard(g);
      if (item) {
        beginGuardCarry(g, item);
        continue;
      }
    }

    const alerted = g.ai === 'call' || g.ai === 'chase';
    if (sees && alerted) {
      detectedNow = true;
      alarm = Math.min(ALARM_MAX, alarm + GUARD_ALARM_RATE * dt);
    }

    if (g.ai === 'patrol') {
      if (g.notice >= GUARD_SUSPICIOUS_THRESHOLD) {
        // freeze and stare toward the last seen spot while the meter is elevated
        g.face = Math.atan2(g.lastSeenY - g.y, g.lastSeenX - g.x);
      } else {
        advancePatrol(g, dt);
      }
    } else if (g.ai === 'call') {
      g.face = Math.atan2(g.lastSeenY - g.y, g.lastSeenX - g.x);
      if (g.aiT >= GUARD_CALL_TIME) {
        if (sees && !player.hidden) {
          g.ai = 'chase';
          g.aiT = 0;
          g.lostT = 0;
          g.pathTimer = 0;
          g.path = [];
          g.notice = 1;
        } else {
          sendInvestigate(g, g.lastSeenX, g.lastSeenY, true);
        }
      }
    } else if (g.ai === 'chase') {
      if (sees) {
        g.lostT = 0;
        g.lastSeenX = player.x;
        g.lastSeenY = player.y;
        g.notice = 1;
      } else {
        g.lostT += dt;
      }
      g.pathTimer -= dt;
      if (g.pathTimer <= 0) {
        const tx = sees ? player.x : g.lastSeenX;
        const ty = sees ? player.y : g.lastSeenY;
        g.path = findGuardPath(g.floor, floors, navFloors, g.x, g.y, tx, ty, doorOpen);
        g.pathTimer = 0.26;
      }
      moveGuardAlongPath(g, dt, GUARD_CHASE_SPEED);
      if (sees && onFloor && Math.hypot(g.x - player.x, g.y - player.y) < GUARD_CATCH_DIST) {
        endRun(false, '被警卫抓住，赃物被当场扣下');
        return;
      }
      if (g.lostT >= GUARD_LOSE_SIGHT) {
        // give up the direct pursuit: investigate the last seen spot, then leave
        sendInvestigate(g, g.lastSeenX, g.lastSeenY, true);
      }
    } else if (g.ai === 'investigate') {
      if (sees && g.notice >= GUARD_SUSPICIOUS_THRESHOLD) {
        g.face = Math.atan2(g.lastSeenY - g.y, g.lastSeenX - g.x);
        continue;
      }
      if (g.returning) {
        moveGuardAlongPath(g, dt, GUARD_INVESTIGATE_SPEED);
        if (g.path.length === 0) {
          g.dist = g.route.cumulative[g.routeIdx] ?? 0;
          const rp = routePoint(g.route, g.dist);
          g.x = rp.x;
          g.y = rp.y;
          g.face = rp.angle;
          g.ai = 'patrol';
          g.aiT = 0;
          g.returning = false;
          g.searching = false;
          g.notice = 0;
        }
      } else if (!g.searching) {
        moveGuardAlongPath(g, dt, GUARD_INVESTIGATE_SPEED);
        if (g.path.length === 0) {
          g.searching = true;
          g.waitT = GUARD_SEARCH_WAIT;
        }
      } else {
        g.waitT -= dt;
        g.face += dt * 1.25;
        if (g.waitT <= 0) startGuardReturn(g);
      }
    } else if (g.ai === 'post') {
      g.postT -= dt;
      if (g.notice >= GUARD_SUSPICIOUS_THRESHOLD) {
        g.face = Math.atan2(g.lastSeenY - g.y, g.lastSeenX - g.x);
      } else {
        g.face += dt * 0.7;
      }
      if (g.postT <= 0) {
        g.ai = 'investigate';
        g.aiT = 0;
        g.returning = false;
        g.searching = false;
        g.notice = 0;
        startGuardReturn(g);
      }
    }
  }
}

function emitNoise(x: number, y: number, radius: number, color: string): number {
  noises.push({ floor: floorIndex, x, y, r: radius, start: time, life: 0.82, color });
  if (peaceMode) return 0;
  let count = 0;
  for (const g of guards) {
    if (g.floor !== floorIndex) continue;
    if (g.ai === 'chase' || g.ai === 'call' || g.ai === 'carry') continue;
    if (Math.hypot(g.x - x, g.y - y) > radius) continue;
    sendInvestigate(g, x, y);
    count++;
  }
  return count;
}

/* ------------------------------------------------------------------ */
/* detection                                                           */
/* ------------------------------------------------------------------ */

function isCamDisabled(fi: FloorIndex, i: number): boolean {
  return (disabledUntil.get(`${fi}:cam:${i}`) ?? 0) > time || time < camOffUntil;
}

function isLaserDisabled(fi: FloorIndex, i: number): boolean {
  return (disabledUntil.get(`${fi}:laser:${i}`) ?? 0) > time || time < irOffUntil;
}

function cameraAngleAt(cam: { base: number; sweep: number; period: number }, i: number): number {
  return cam.base + Math.sin((time / cam.period) * Math.PI * 2 + i * 1.37) * cam.sweep;
}

function updateCameras(dt: number): void {
  for (let fi = 0; fi < WORLD.floors.length; fi++) {
    for (let i = 0; i < WORLD.floors[fi].cameras.length; i++) camAlertsNow[fi][i] = false;
  }
  if (peaceMode) return;
  const spec = WORLD.floors[floorIndex];
  const doorRects = closedDoorRects(floorIndex, doorOpen);
  for (let i = 0; i < spec.cameras.length; i++) {
    if (isCamDisabled(floorIndex, i)) {
      camSeeT[floorIndex][i] = 0;
      continue;
    }
    const cam = spec.cameras[i];
    const ang = cameraAngleAt(cam, i);
    const cx = cam.x * TILE;
    const cy = cam.y * TILE;
    const d = Math.hypot(player.x - cx, player.y - cy);
    const a = Math.atan2(player.y - cy, player.x - cx);
    const diff = Math.atan2(Math.sin(a - ang), Math.cos(a - ang));
    const inCone = d < cam.range && Math.abs(diff) < cam.fov / 2;
    const visible =
      !player.hidden &&
      inCone &&
      visionClear(
        floorIndex,
        floors,
        visionFloors[floorIndex],
        doorRects,
        cx,
        cy,
        player.x,
        player.y - 12,
      );
    if (visible) {
      camSeeT[floorIndex][i] += dt;
      if (camSeeT[floorIndex][i] >= CAMERA_NOTICE_TIME) {
        camAlertsNow[floorIndex][i] = true;
        detectedNow = true;
        alarm = Math.min(ALARM_MAX, alarm + CAMERA_ALARM_RATE * dt);
      }
      if (camSeeT[floorIndex][i] > CAMERA_CALL_TIME) {
        camCallCd[floorIndex][i] -= dt;
        if (camCallCd[floorIndex][i] <= 0) {
          const target = nearestGuardOnFloor(floorIndex, player.x, player.y);
          if (target) sendInvestigate(target, player.x, player.y);
          camCallCd[floorIndex][i] = CAMERA_CALL_INTERVAL;
        }
      }
    } else {
      camSeeT[floorIndex][i] = Math.max(0, camSeeT[floorIndex][i] - dt * 2);
      camCallCd[floorIndex][i] = Math.max(0, camCallCd[floorIndex][i] - dt);
    }
  }
}

function updateLaserDetection(): void {
  if (peaceMode) return;
  const spec = WORLD.floors[floorIndex];
  for (let i = 0; i < spec.lasers.length; i++) {
    if (isLaserDisabled(floorIndex, i) || player.hidden) continue;
    const key = `${floorIndex}:laser:${i}`;
    if (time < (laserHitAt.get(key) ?? 0)) continue;
    const l = spec.lasers[i];
    const d = distPointSegment(
      player.x,
      player.y - 12,
      l.x1 * TILE,
      l.y1 * TILE,
      l.x2 * TILE,
      l.y2 * TILE,
    );
    if (d <= playerRadius() + 4) {
      laserHitAt.set(key, time + LASER_HIT_COOLDOWN);
      detectedNow = true;
      alarm = Math.min(ALARM_MAX, alarm + LASER_HIT_ALARM);
    }
  }
}

/* ------------------------------------------------------------------ */
/* skills                                                              */
/* ------------------------------------------------------------------ */

function findHookTarget(): { a: ArtifactSpec; tx: number; ty: number } | null {
  const spec = WORLD.floors[floorIndex];
  let best: { a: ArtifactSpec; tx: number; ty: number } | null = null;
  let bestD = Infinity;
  for (const a of spec.artifacts) {
    if (takenArtifacts.has(`${floorIndex}:${a.item}`)) continue;
    const tx = a.x * TILE;
    const ty = a.y * TILE - 18;
    const d = Math.hypot(tx - player.x, ty - player.y);
    if (d > HOOK_RANGE || d >= bestD) continue;
    if (!lineOfSight(player.x, player.y - 24, tx, ty)) continue;
    bestD = d;
    best = { a, tx, ty };
  }
  return best;
}

function startHook(): void {
  if (!ready || cast || pick) return;
  if (player.hidden) {
    showToast('躲藏中 · 按 X 或移动离开', 1000);
    return;
  }
  if (player.folded) {
    showToast('折叠状态无法使用窃光钩 · 按 C 展开', 1200);
    return;
  }
  if (time < hookReadyAt) {
    showToast(`窃光钩冷却中 · ${Math.ceil(hookReadyAt - time)} 秒`, 900);
    return;
  }
  if (carry.length >= CARRY_MAX) {
    showToast(`双手已满（${CARRY_MAX} 件）`, 1100);
    return;
  }
  const target = findHookTarget();
  if (!target) {
    showToast('4 格内没有可钩取的展品（需要视线）', 1200);
    return;
  }
  player.facing = Math.atan2(target.ty - player.y, target.tx - player.x);
  cast = {
    kind: 'hook',
    t: 0,
    dur: HOOK_CAST,
    tx: target.tx,
    ty: target.ty,
    targetKey: `${floorIndex}:${target.a.item}`,
    targetItem: target.a.item,
    targetName: target.a.name,
    targetValue: target.a.value,
  };
  hookReadyAt = time + HOOK_CAST + HOOK_CD;
  interactT = 0;
  player.moving = false;
  player.sprinting = false;
}

function completeHook(c: CastRuntime): void {
  if (!c.targetKey || !c.targetItem || !c.targetName || c.targetValue == null) return;
  if (takenArtifacts.has(c.targetKey)) return;
  takenArtifacts.add(c.targetKey);
  carry.push({
    floor: floorIndex,
    item: c.targetItem,
    name: c.targetName,
    value: c.targetValue,
  });
  sfx.play('hook');
  const alerted = emitNoise(player.x, player.y, HOOK_NOISE, NOISE_HOOK);
  showToast(`窃光钩得手：${c.targetName}（+${c.targetValue}）${alerted ? ' · 附近警卫被惊动' : ''}`, 1900);
  updateCarryHud();
  updateZone(true);
  updateRunHud(true);
}

function startPulse(): void {
  if (!ready || cast || pick) return;
  if (player.hidden) {
    showToast('躲藏中 · 按 X 或移动离开', 1000);
    return;
  }
  if (player.folded) {
    showToast('折叠状态无法释放过载脉冲', 1100);
    return;
  }
  if (time < pulseReadyAt) {
    showToast(`过载脉冲冷却中 · ${Math.ceil(pulseReadyAt - time)} 秒`, 900);
    return;
  }
  cast = { kind: 'pulse', t: 0, dur: PULSE_CAST };
  pulseReadyAt = time + PULSE_CAST + PULSE_CD;
  interactT = 0;
  player.moving = false;
  player.sprinting = false;
}

function completePulse(): void {
  const fi = floorIndex;
  const spec = WORLD.floors[fi];
  let count = 0;
  spec.cameras.forEach((cam, i) => {
    if (Math.hypot(cam.x * TILE - player.x, cam.y * TILE - player.y) <= PULSE_RADIUS) {
      disabledUntil.set(`${fi}:cam:${i}`, time + PULSE_OFF_TIME);
      count++;
    }
  });
  spec.lasers.forEach((l, i) => {
    if (distPointSegment(player.x, player.y, l.x1 * TILE, l.y1 * TILE, l.x2 * TILE, l.y2 * TILE) <= PULSE_RADIUS) {
      disabledUntil.set(`${fi}:laser:${i}`, time + PULSE_OFF_TIME);
      count++;
    }
  });
  pulseFx = { x: player.x, y: player.y, start: time, radius: PULSE_RADIUS };
  sfx.play('pulse');
  const alerted = emitNoise(player.x, player.y, PULSE_NOISE, NOISE_PULSE);
  showToast(
    `过载脉冲：${count > 0 ? `${count} 台设备离线 ${PULSE_OFF_TIME} 秒` : '范围内没有电子设备'}${
      alerted ? ' · 巨响引来了警卫' : ''
    }`,
    2100,
  );
}

function updateCast(dt: number): void {
  if (!cast) return;
  cast.t += dt;
  if (cast.t < cast.dur) return;
  cast.t = cast.dur;
  const finished = cast;
  cast = null;
  if (finished.kind === 'hook') completeHook(finished);
  else completePulse();
}

function toggleFold(): void {
  if (!ready || cast || pick) return;
  if (player.hidden) {
    showToast('躲藏中 · 按 X 或移动离开', 1000);
    return;
  }
  if (!player.folded) {
    if (carry.length > 0) {
      showToast('背着展品时无法折叠', 1200);
      return;
    }
    player.folded = true;
    player.sprinting = false;
    player.moving = false;
    interactT = 0;
    showToast('收纳形态 · 可进入通风管，再按 C 展开', 1400);
  } else {
    if (ventBlockedAt(player.x, player.y, 4)) {
      showToast('管道里无法展开 · 先爬到普通地面', 1200);
      return;
    }
    player.folded = false;
    showToast('已展开为普通形态', 900);
  }
}

/* ------------------------------------------------------------------ */
/* update loop                                                         */
/* ------------------------------------------------------------------ */

function updateMovement(dt: number): void {
  if (cast || pick) {
    player.moving = false;
    player.sprinting = false;
    return;
  }
  let ax = 0;
  let ay = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ax -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ax += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) ay -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ay += 1;
  if (player.hidden && (ax || ay)) {
    if (time > hideGraceUntil) {
      player.hidden = false;
      sfx.play('unhide');
      showToast('离开藏身处', 700);
    } else {
      ax = 0;
      ay = 0;
    }
  }
  if (!ax && !ay) {
    player.moving = false;
    player.sprinting = false;
    sprintNoiseT = 0;
    return;
  }
  const len = Math.hypot(ax, ay);
  ax /= len;
  ay /= len;
  player.facing = Math.atan2(ay, ax);
  const wantSprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  player.sprinting = wantSprint && !player.folded;

  let speed: number;
  if (player.folded) {
    speed = currentCellIsVent() ? BASE_SPEED * 1.05 : BASE_SPEED * 0.75;
  } else {
    const weight = Math.pow(1 - WEIGHT_PENALTY, carry.length);
    speed = BASE_SPEED * weight * (player.sprinting ? SPRINT_MUL : 1);
  }
  const moved = tryMove(ax * speed * dt, ay * speed * dt);
  player.moving = moved > 0.001;
  if (player.moving && interactT > 0) interactT = 0;

  if (player.sprinting && player.moving) {
    sprintNoiseT -= dt;
    if (sprintNoiseT <= 0) {
      sprintNoiseT = SPRINT_NOISE_INTERVAL;
      emitNoise(player.x, player.y, SPRINT_NOISE_RADIUS, NOISE_HOOK);
    }
  } else {
    sprintNoiseT = 0;
  }
}

function updateAlarm(dt: number): void {
  if (!detectedNow) alarm = Math.max(0, alarm - ALARM_DECAY * dt);
  alarmPeak = Math.max(alarmPeak, alarm);
  if (alarm >= ALARM_MAX - 0.001) {
    alarm = ALARM_MAX;
    endRun(false, '警报满格，博物馆被封锁');
  }
}

function updateExtraction(dt: number): void {
  const inside =
    floorIndex === 0 && player.x >= EXIT_X0 && player.x <= EXIT_X1 && player.y >= EXIT_Y0 && player.y <= EXIT_Y1;
  if (inside && !wasInExit && !goalMet()) {
    showToast(`撤离条件：≥${GOAL_ITEMS} 件且总价值 ≥${GOAL_VALUE}`, 1700);
  }
  wasInExit = inside;
  if (inside && goalMet() && !player.moving && !cast && !pick) {
    extraction += dt;
    const need = EXTRACT_BASE + EXTRACT_PER_ITEM * carry.length;
    if (extraction >= need) {
      extraction = need;
      finishExtraction();
      return;
    }
  } else {
    extraction = 0;
  }
}

function updateAnimState(dt: number): void {
  let next: PlayerAnim = 'idle';
  if (cast) next = cast.kind;
  else if (pick) next = 'steal';
  else if (interactT > 0) next = 'steal';
  else if (player.folded) next = 'fold';
  else if (carry.length > 0) next = 'carry';
  else if (player.moving) next = player.sprinting ? 'sprint' : 'walk';
  if (next !== anim) {
    anim = next;
    animT = 0;
  }
  animT += dt;
  if (cast && (anim === 'hook' || anim === 'pulse')) animT = cast.t;
  if (anim === 'steal') {
    if (pick) animT = Math.min(0.46, pick.t);
    else if (interactT > 0) animT = Math.min(0.46, 0.46 - interactT);
  }
}

function updateInteractHint(): void {
  if (!ready) return;
  let html = '';
  if (gameState === 'playing') {
    if (player.hidden) {
      html = '<kbd>X</kbd>离开藏身处';
    } else {
      const opt = !cast && !pick && !player.folded ? nearestInteract() : null;
      if (opt) html = `<kbd>E</kbd>${opt.label}`;
      const hide = !cast && !pick ? nearestHideSpot() : null;
      if (hide) {
        const label = hide.label.replace('藏身·', '');
        html += `${html ? ' · ' : ''}<kbd>X</kbd>躲藏 · ${label}`;
      }
    }
  }
  if (html === lastHintKey) return;
  lastHintKey = html;
  if (html) {
    interactHint.innerHTML = html;
    interactHint.classList.add('show');
  } else {
    interactHint.classList.remove('show');
  }
}

function update(dt: number): void {
  time += dt;
  detectedNow = false;
  if (interactT > 0) interactT = Math.max(0, interactT - dt);
  updateCast(dt);
  updatePick(dt);
  updateMovement(dt);
  updateGuards(dt);
  if (gameState !== 'playing') return;
  updateCameras(dt);
  updateLaserDetection();
  updateAlarm(dt);
  if (gameState !== 'playing') return;
  if (alarm > 65 && time >= nextAlarmBeepAt) {
    sfx.play('alarm');
    nextAlarmBeepAt = time + (alarm > 85 ? 0.42 : 0.85);
  }
  updateExtraction(dt);
  if (gameState !== 'playing') return;

  noises = noises.filter((n) => time - n.start <= n.life);
  if (pulseFx && time - pulseFx.start > 0.9) pulseFx = null;

  if (camMode === 'follow') {
    const k = 1 - Math.exp(-dt * 9);
    cam.x += (player.x - cam.x) * k;
    cam.y += (player.y - cam.y) * k;
    cam.zoom += (1 - cam.zoom) * Math.min(1, dt * 8);
    clampCam();
  } else if (camMode === 'overview') {
    cam.x = OVERVIEW_CX;
    cam.y = OVERVIEW_CY;
    cam.zoom = OVERVIEW_ZOOM;
  }

  updateAnimState(dt);
  updateZone();
  updateInteractHint();
  updateSkillHud();
  updateRunHud();
}

function disabledCamList(fi: FloorIndex): boolean[] {
  return WORLD.floors[fi].cameras.map((_, i) => isCamDisabled(fi, i));
}
function disabledLaserList(fi: FloorIndex): boolean[] {
  return WORLD.floors[fi].lasers.map((_, i) => isLaserDisabled(fi, i));
}

function guardAnimState(g: GuardRuntime): GuardAnimState {
  if (g.ai === 'call') return 'call';
  if (g.ai === 'chase') return 'chase';
  if (g.ai === 'carry') return 'carry';
  if (g.ai === 'post') return g.notice >= GUARD_SUSPICIOUS_THRESHOLD ? 'search' : 'post';
  if (g.ai === 'investigate' || (g.ai === 'patrol' && g.notice >= GUARD_SUSPICIOUS_THRESHOLD)) return 'search';
  return 'patrol';
}

function extractionNeed(): number {
  return EXTRACT_BASE + EXTRACT_PER_ITEM * carry.length;
}

function frame(ts: number): void {
  if (!renderer) {
    requestAnimationFrame(frame);
    return;
  }
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  if (ready && gameState === 'playing') update(dt);

  const pv: PlayerView = {
    x: player.x,
    y: player.y,
    facing: player.facing,
    moving: player.moving,
    sprinting: player.sprinting,
    folded: player.folded,
    hidden: player.hidden,
    carrying: carry.length,
    anim,
    animT,
  };
  const gv: GuardView[] = guards
    .filter((g) => g.floor === floorIndex)
    .map((g) => ({
      x: g.x,
      y: g.y,
      facing: g.face,
      state: guardAnimState(g),
      phase: g.phase,
      stateT: g.aiT,
      notice: g.notice,
      carryingItem: g.carryEntry?.item,
    }));
  const spec = WORLD.floors[floorIndex];
  let progress: { v: number; label: string } | null = null;
  if (pick) progress = { v: pick.t / pick.dur, label: '撬锁中' };
  else if (extraction > 0) progress = { v: extraction / extractionNeed(), label: '撤离中' };

  renderer.render({
    floor: floorIndex,
    cx: cam.x,
    cy: cam.y,
    zoom: cam.zoom,
    time,
    overlay,
    player: pv,
    guards: gv,
    doorOpen,
    disabledCams: disabledCamList(floorIndex),
    disabledLasers: disabledLaserList(floorIndex),
    camAlerts: camAlertsNow[floorIndex] ?? spec.cameras.map(() => false),
    takenArtifacts,
    usedPickups,
    dropped: dropped
      .filter((d) => d.floor === floorIndex && d.state === 'ground')
      .map((d) => ({ x: d.x, y: d.y, item: d.item })),
    cast: cast
      ? { kind: cast.kind, t: cast.t, dur: cast.dur, tx: cast.tx, ty: cast.ty }
      : null,
    noises: noises.filter((n) => n.floor === floorIndex),
    pulseFx,
    progress,
    dpr,
  });
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* input                                                               */
/* ------------------------------------------------------------------ */

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (code === 'Escape') {
    if (gameState === 'playing') pauseRun();
    else if (gameState === 'paused') resumeRun();
    return;
  }
  if (code === 'KeyM') {
    if (!e.repeat) toggleSound();
    return;
  }
  if (gameState === 'menu' && (code === 'Enter' || code === 'Space')) {
    e.preventDefault();
    startRun(false);
    return;
  }
  if (gameState !== 'playing') return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
  if (e.repeat) {
    if (
      ['KeyE', 'KeyH', 'KeyF', 'KeyV', 'Space', 'KeyR', 'KeyC', 'KeyX', 'KeyQ', 'Digit1', 'Digit2'].includes(code)
    ) {
      return;
    }
  }
  keys.add(code);
  if (code === 'KeyH') setOverlay(!overlay);
  else if (code === 'Space') toggleOverview();
  else if (code === 'KeyV') setFollow();
  else if (code === 'Digit1' || code === 'Digit2') {
    if ((code === 'Digit1' ? 0 : 1) !== floorIndex) showToast('本局中请走到中央楼梯，按 E 上下楼', 1400);
  } else if (code === 'KeyE') doInteract();
  else if (code === 'KeyR') startHook();
  else if (code === 'KeyC') toggleFold();
  else if (code === 'KeyF') startPulse();
  else if (code === 'KeyX') toggleHide();
  else if (code === 'KeyQ') dropCarried();
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

document.querySelectorAll<HTMLButtonElement>('.floor-tab').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    if (!ready) return;
    if (gameState === 'playing') {
      showToast('本局中请走到中央楼梯，按 E 上下楼', 1400);
    }
    (e.currentTarget as HTMLButtonElement).blur();
  });
});

btnOverlay.addEventListener('click', (e) => {
  if (ready && gameState === 'playing') setOverlay(!overlay);
  (e.currentTarget as HTMLButtonElement).blur();
});

btnView.addEventListener('click', (e) => {
  if (ready && gameState === 'playing') toggleOverview();
  (e.currentTarget as HTMLButtonElement).blur();
});

document.querySelectorAll<HTMLButtonElement>('.skill-btn').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    if (!ready || gameState !== 'playing') return;
    const s = btn.dataset.skill;
    if (s === 'hook') startHook();
    else if (s === 'fold') toggleFold();
    else if (s === 'pulse') startPulse();
    (e.currentTarget as HTMLButtonElement).blur();
  });
});

/* pointer pan & wheel zoom */
let dragging = false;
let dragState = { px: 0, py: 0, cx: 0, cy: 0 };

canvas.addEventListener('pointerdown', (e) => {
  if (!ready || e.button !== 0) return;
  dragging = true;
  canvas.classList.add('dragging');
  canvas.setPointerCapture(e.pointerId);
  dragState = { px: e.clientX, py: e.clientY, cx: cam.x, cy: cam.y };
  if (camMode !== 'free') {
    camMode = 'free';
    updateViewButton();
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const k = stageScale * cam.zoom;
  cam.x = dragState.cx - (e.clientX - dragState.px) / k;
  cam.y = dragState.cy - (e.clientY - dragState.py) / k;
  clampCam();
});

function endDrag(e?: PointerEvent): void {
  if (!dragging) return;
  dragging = false;
  canvas.classList.remove('dragging');
  if (e) {
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener(
  'wheel',
  (e) => {
    if (!ready) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    const sy = ((e.clientY - rect.top) / rect.height) * VIEW_H;
    const wx = (sx - VIEW_W / 2) / cam.zoom + cam.x;
    const wy = (sy - VIEW_H / 2) / cam.zoom + cam.y;
    const nz = Math.max(0.4, Math.min(2.4, cam.zoom * Math.exp(-e.deltaY * 0.0012)));
    cam.x = wx - (sx - VIEW_W / 2) / nz;
    cam.y = wy - (sy - VIEW_H / 2) / nz;
    cam.zoom = nz;
    camMode = 'free';
    updateViewButton();
    clampCam();
  },
  { passive: false },
);

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

async function boot(): Promise<void> {
  fitCanvas();
  fitStage();
  modal.classList.add('hidden');

  try {
    const assets = await loadAssets((done, total) => {
      loadingText.textContent = `载入素材 ${done} / ${total}`;
      loadingBar.style.width = `${Math.round((done / total) * 100)}%`;
    });
    renderer = new SceneRenderer(ctx, assets, floors);
    ready = true;

    const autoStart =
      params.get('menu') !== '1' &&
      (params.get('autostart') === '1' ||
        params.has('view') ||
        params.has('floor') ||
        params.has('x') ||
        params.has('y'));

    if (autoStart) {
      startRun(true);
    } else {
      gameState = 'menu';
      resetGame({ overlay: true, view: 'overview', floor: 0 });
      runHud.classList.add('hidden');
      showMenu();
    }

    loadingBar.style.width = '100%';
    loadingText.textContent = '布展完成';
    if (params.get('shot') === '1') {
      loading.style.display = 'none';
    } else {
      window.setTimeout(() => loading.classList.add('done'), 120);
    }
    requestAnimationFrame(frame);

    (window as unknown as { __museum?: unknown }).__museum = {
      get state() {
        return {
          gameState,
          floorIndex,
          overlay,
          camMode,
          time,
          alarm,
          alarmPeak,
          detections,
          hasKeycard,
          extraction,
          pick: pick ? { door: pick.door.id, t: pick.t, dur: pick.dur } : null,
          player: { ...player },
          marker: { x: player.x, y: player.y, facing: player.facing },
          anim,
          animT,
          carry: carry.map((c) => ({ ...c })),
          taken: [...takenArtifacts],
          usedPickups: [...usedPickups],
          dropped: dropped.map((d) => ({
            key: d.key,
            floor: d.floor,
            item: d.item,
            name: d.name,
            x: d.x,
            y: d.y,
            state: d.state,
            carrier: d.carrier ? { x: d.carrier.x, y: d.carrier.y } : null,
          })),
          cast: cast ? { ...cast } : null,
          hookReadyAt,
          pulseReadyAt,
          camOffUntil,
          camReadyAt,
          irOffUntil,
          irReadyAt,
          doorOpen: { ...doorOpen },
          disabledUntil: Object.fromEntries(disabledUntil),
          guards: guards.map((g) => ({
            floor: g.floor,
            x: g.x,
            y: g.y,
            state: g.ai,
            dist: g.dist,
            aiT: g.aiT,
            notice: g.notice,
            lostT: g.lostT,
            postT: g.postT,
            carrying: g.carryEntry ? g.carryEntry.item : null,
          })),
          cam: { ...cam },
          camAlerts: (camAlertsNow[floorIndex] ?? []).slice(),
          camSees: (camSeeT[floorIndex] ?? []).slice(),
          soundMuted: sfx.isMuted,
          musicPlaying: sfx.isMusicPlaying,
        };
      },
      world: WORLD,
      floors,
      teleport(tx: number, ty: number) {
        if (gameState === 'playing') {
          player.x = tx * TILE;
          player.y = ty * TILE;
        }
      },
      setPeace(v: boolean) {
        peaceMode = !!v;
      },
      visionTest(tx1: number, ty1: number, tx2: number, ty2: number) {
        return visionClear(
          floorIndex,
          floors,
          visionFloors[floorIndex],
          closedDoorRects(floorIndex, doorOpen),
          tx1 * TILE,
          ty1 * TILE,
          tx2 * TILE,
          ty2 * TILE,
        );
      },
    };
  } catch (err) {
    console.error(err);
    loadingText.textContent = err instanceof Error ? err.message : '素材载入失败';
    loadingText.style.color = '#ff8f8f';
  }
}

void boot();

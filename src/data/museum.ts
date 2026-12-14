import type {
  AreaSpec,
  ArtifactSpec,
  CameraSpec,
  CircleDecalSpec,
  DoorSpec,
  FloorSpec,
  HideSpotSpec,
  LaserSpec,
  LightSpec,
  PatrolSpec,
  PickupSpec,
  PropSpec,
  RectDecalSpec,
  WorldSpec,
  ZoneInfo,
  ZoneLabelSpec,
} from '../core/types';

export const COLS = 48;
export const ROWS = 32;
export const TILE = 32;

/** floor prop: x/y are the bottom-center anchor in tile units */
const P = (id: string, x: number, y: number, extra: Partial<PropSpec> = {}): PropSpec => ({
  id,
  x,
  y,
  ...extra,
});

/** wall-mounted prop, anchored on a room's north wall face */
const W = (id: string, x: number, topY: number, scale = 0.62, extra: Partial<PropSpec> = {}): PropSpec => ({
  id,
  x,
  y: topY,
  scale,
  wall: true,
  solid: false,
  ...extra,
});

const CAM = (
  x: number,
  y: number,
  base: number,
  opts: Partial<CameraSpec> = {},
): CameraSpec => ({
  x,
  y,
  base,
  sweep: 0.42,
  period: 4.6,
  range: 250,
  fov: Math.PI * 0.34,
  ...opts,
});

const LIGHT = (x: number, y: number, radius: number, color: string, intensity: number): LightSpec => ({
  x,
  y,
  radius,
  color,
  intensity,
});

/* ================================================================== */
/* 1F                                                                  */
/* ================================================================== */

const f1Areas: AreaSpec[] = [
  // exhibition halls
  { x: 2, y: 2, w: 18, h: 10, theme: 'ancient', roomId: 'ancient', kind: 'room' },
  { x: 27, y: 2, w: 19, h: 10, theme: 'clock', roomId: 'clock', kind: 'room' },
  // public spine
  { x: 22, y: 2, w: 3, h: 28, theme: 'public', roomId: 'corridor', kind: 'corridor' },
  { x: 2, y: 14, w: 44, h: 2, theme: 'public', roomId: 'corridor', kind: 'corridor' },
  // south rooms
  { x: 2, y: 19, w: 11, h: 11, theme: 'public', roomId: 'lobby', kind: 'room' },
  { x: 16, y: 19, w: 5, h: 6, theme: 'service', roomId: 'security', kind: 'room' },
  { x: 16, y: 26, w: 5, h: 4, theme: 'service', roomId: 'coat', kind: 'room' },
  { x: 27, y: 19, w: 6, h: 11, theme: 'service', roomId: 'storage', kind: 'room' },
  { x: 36, y: 19, w: 4, h: 11, theme: 'service', roomId: 'service', kind: 'corridor' },
  { x: 42, y: 19, w: 5, h: 5, theme: 'service', roomId: 'clean', kind: 'room' },
  { x: 42, y: 25, w: 5, h: 5, theme: 'service', roomId: 'locker', kind: 'room' },
  // ventilation shafts (1 tile wide)
  { x: 14, y: 19, w: 1, h: 11, theme: 'vent', roomId: 'ductW', kind: 'duct' },
  { x: 34, y: 19, w: 1, h: 11, theme: 'vent', roomId: 'ductE', kind: 'duct' },
];

const f1Openings: AreaSpec[] = [
  // hall doors
  { x: 20, y: 7, w: 2, h: 2, theme: 'public', roomId: 'ancient', kind: 'opening' },
  { x: 25, y: 7, w: 2, h: 2, theme: 'public', roomId: 'clock', kind: 'opening' },
  { x: 10, y: 12, w: 2, h: 2, theme: 'ancient', roomId: 'ancient', kind: 'opening' },
  { x: 35, y: 12, w: 2, h: 2, theme: 'clock', roomId: 'clock', kind: 'opening' },
  // lobby to public spine
  { x: 6, y: 16, w: 2, h: 3, theme: 'public', roomId: 'lobby', kind: 'opening' },
  // security key door
  { x: 21, y: 22, w: 1, h: 1, theme: 'service', roomId: 'security', kind: 'opening' },
  // west duct connections
  { x: 13, y: 21, w: 1, h: 1, theme: 'vent', roomId: 'ductW', kind: 'opening' },
  { x: 15, y: 21, w: 1, h: 1, theme: 'vent', roomId: 'ductW', kind: 'opening' },
  { x: 13, y: 28, w: 1, h: 1, theme: 'vent', roomId: 'ductW', kind: 'opening' },
  { x: 15, y: 28, w: 1, h: 1, theme: 'vent', roomId: 'ductW', kind: 'opening' },
  // east duct connections
  { x: 33, y: 22, w: 1, h: 1, theme: 'vent', roomId: 'ductE', kind: 'opening' },
  { x: 35, y: 27, w: 1, h: 1, theme: 'vent', roomId: 'ductE', kind: 'opening' },
  // storage key door from the public spine
  { x: 25, y: 23, w: 2, h: 1, theme: 'service', roomId: 'storage', kind: 'opening' },
  // service spine top opening
  { x: 37, y: 16, w: 2, h: 3, theme: 'service', roomId: 'service', kind: 'opening' },
  // small room doors
  { x: 40, y: 21, w: 2, h: 1, theme: 'service', roomId: 'clean', kind: 'opening' },
  { x: 40, y: 27, w: 2, h: 1, theme: 'service', roomId: 'locker', kind: 'opening' },
];

const f1Props: PropSpec[] = [
  /* ---------- 东方古物馆 ---------- */
  P('p02_01', 10.5, 6.1), // main empty plinth (mask)
  P('p02_02', 16.9, 8.4), // tall plinth (vase)
  P('p02_04', 14.0, 5.4), // folding screen (hide)
  P('p02_03', 4.8, 6.2),
  P('p02_03', 16.2, 5.2),
  P('p02_05', 4.0, 9.0),
  P('p02_06', 6.6, 10.6),
  P('p02_07', 18.0, 10.7),
  P('p02_08', 14.6, 10.7),
  P('p02_11', 4.2, 11.4),
  W('p02_12', 10.5, 2.0, 0.6),
  W('p02_09', 5.2, 2.0, 0.6),
  W('p02_09', 16.2, 2.0, 0.6, { flip: true }),
  W('p02_10', 7.8, 2.0, 0.54),
  W('p02_10', 13.2, 2.0, 0.54, { flip: true }),

  /* ---------- 钟表机械馆 ---------- */
  P('p03_01', 36.0, 7.1), // central clockwork plinth (watch)
  P('p03_02', 28.6, 5.2),
  P('p03_02', 43.8, 5.2),
  P('p03_03', 30.2, 10.9),
  W('p03_04', 36.0, 2.0, 0.62),
  W('p03_04', 42.6, 2.0, 0.5),
  P('p03_05', 30.4, 8.2),
  P('p03_06', 42.7, 8.6),
  P('p03_07', 42.4, 10.9),
  P('p03_08', 44.3, 6.7),
  P('p03_09', 33.0, 10.9),
  W('p03_10', 31.5, 2.0, 0.55),
  W('p03_11', 41.2, 2.0, 0.55),

  /* ---------- 入口大厅 ---------- */
  P('p08_10', 7.0, 30.0, { wall: true, solid: false, scale: 1.0 }), // grand glass doors on the south wall
  P('p01_01', 10.3, 23.4),
  P('p01_02', 10.5, 28.2),
  P('p01_03', 3.2, 26.9),
  P('p01_04', 3.1, 22.6),
  P('p01_04', 11.8, 22.6),
  P('p01_05', 10.6, 25.6),
  P('p01_06', 2.6, 29.5),
  P('p01_07', 11.6, 29.5),
  P('p01_08', 9.4, 22.2),
  P('p01_09', 9.6, 20.5),
  W('p01_10', 3.4, 19.0, 0.55),
  W('p01_10', 11.0, 19.0, 0.55),
  P('p01_12', 11.9, 20.4),

  /* ---------- 监控室 ---------- */
  W('p07_09', 18.0, 19.0, 0.68),
  P('p07_10', 18.0, 22.0),
  P('p07_12', 18.0, 23.4),
  P('p07_11', 19.6, 23.8),
  P('p06_01', 16.5, 23.8),
  W('p07_05', 19.5, 19.0, 0.5),

  /* ---------- 衣帽间 ---------- */
  P('p01_11', 19.6, 29.2),
  P('p01_05', 18.2, 29.5),

  /* ---------- 库房·修复室 ---------- */
  P('p06_04', 28.4, 22.6),
  P('p06_04', 30.8, 22.6),
  P('p06_07', 30.1, 25.4),
  P('p06_05', 31.2, 27.6),
  P('p06_06', 28.0, 28.4),
  P('p06_08', 29.8, 29.3),

  /* ---------- 后勤通道 ---------- */
  P('p06_09', 36.7, 24.8),
  P('p06_10', 36.4, 21.0),
  P('p06_07', 39.5, 26.4),
  P('p06_06', 36.5, 28.9),
  P('p08_09', 38.0, 30.0, { wall: true, solid: false, scale: 1.0 }), // half-open shutter = extraction

  /* ---------- 清洁间 ---------- */
  P('p06_04', 45.1, 20.7),
  P('p06_09', 45.3, 22.9),
  P('p06_10', 42.5, 20.4, { scale: 0.8 }),

  /* ---------- 员工更衣室 ---------- */
  P('p06_01', 44.2, 26.3),
  P('p06_02', 45.6, 26.3),
  P('p06_12', 45.5, 29.1),
  P('p01_05', 43.4, 28.7),

  /* ---------- 通风口盖 ---------- */
  P('p08_06', 14.5, 22.0, { scale: 0.36, solid: false }),
  P('p08_06', 14.5, 28.9, { scale: 0.36, solid: false }),
  P('p08_06', 34.5, 22.9, { scale: 0.36, solid: false }),
  P('p08_06', 34.5, 27.9, { scale: 0.36, solid: false }),

  /* ---------- corridor dressing ---------- */
  W('p01_10', 10.0, 14.0, 0.52),
  W('p01_10', 32.0, 14.0, 0.52),
  W('p01_10', 43.0, 14.0, 0.52),
  W('p08_11', 18.5, 14.0, 0.42),
  W('p08_12', 28.0, 14.0, 0.42),
];

const f1Doors: DoorSpec[] = [
  { id: 'security-door', x: 21.5, y: 22.82, kind: 'key', open: false },
  { id: 'storage-door', x: 26.0, y: 23.82, kind: 'key', open: false },
  { id: 'clean-door', x: 41.0, y: 21.82, kind: 'pick', open: false },
  { id: 'locker-door', x: 41.0, y: 27.82, kind: 'pick', open: false },
];

const f1Cameras: CameraSpec[] = [
  CAM(8.5, 19.7, Math.PI / 2, { range: 250, sweep: 0.48, period: 4.2, fov: Math.PI * 0.36 }),
  CAM(18.4, 3.3, 2.5, { range: 270, sweep: 0.34, period: 4.8, fov: Math.PI * 0.34 }),
  CAM(44.0, 3.0, 2.42, { range: 285, sweep: 0.36, period: 5.0, fov: Math.PI * 0.34 }),
  CAM(23.5, 13.05, Math.PI / 2, { range: 210, sweep: 0.62, period: 4.4, fov: Math.PI * 0.4 }),
];

const f1Lasers: LaserSpec[] = [
  { x1: 39.2, y1: 3.1, x2: 39.2, y2: 10.85 }, // clock hall inner cordon
];

const f1Patrols: PatrolSpec[] = [
  { name: '古物馆内巡', points: [[8.7, 8.6], [12.3, 8.6], [12.3, 5.8], [8.7, 5.8]], speed: 58 },
  { name: '钟表馆内巡', points: [[33.2, 4.8], [38.8, 4.8], [38.8, 9.2], [33.2, 9.2]], speed: 58 },
  { name: '大厅内巡', points: [[4.6, 27.6], [8.8, 27.6], [8.8, 21.0], [4.6, 21.0]], speed: 56 },
  { name: '公共走廊—后勤', points: [[14.0, 14.8], [33.0, 14.8], [37.6, 19.8], [38.0, 27.0]], speed: 62 },
];

const f1Artifacts: ArtifactSpec[] = [
  { item: 'mask', name: '青铜面具', value: 300, x: 10.5, y: 6.1, iconLift: 30, iconScale: 0.55 },
  { item: 'vase', name: '青花瓷瓶', value: 450, x: 16.9, y: 8.4, iconLift: 42, iconScale: 0.5 },
  { item: 'watch', name: '金怀表', value: 600, x: 36.0, y: 7.1, iconLift: 44, iconScale: 0.52 },
];

const f1HideSpots: HideSpotSpec[] = [
  { x: 14.0, y: 6.2, kind: 'screen', label: '藏身·折屏' },
  { x: 28.9, y: 5.9, kind: 'clock', label: '藏身·大摆钟' },
  { x: 10.5, y: 24.3, kind: 'room', label: '掩体·柜台后' },
  { x: 16.5, y: 23.2, kind: 'locker', label: '藏身·储物柜' },
  { x: 18.0, y: 28.0, kind: 'room', label: '掩体·衣帽间' },
  { x: 31.2, y: 26.8, kind: 'crate', label: '藏身·木箱堆' },
  { x: 45.2, y: 22.0, kind: 'room', label: '掩体·清洁间' },
  { x: 45.5, y: 27.0, kind: 'locker', label: '藏身·更衣室' },
  { x: 14.5, y: 25.0, kind: 'vent', label: '藏身·通风管道' },
  { x: 34.5, y: 25.0, kind: 'vent', label: '藏身·通风管道' },
];

const f1Pickups: PickupSpec[] = [
  { x: 11.0, y: 24.2, kind: 'keycard', label: '钥匙卡 · 大厅前台' },
  { x: 19.4, y: 19.4, kind: 'camSwitch', label: '监控电闸' },
];

const f1Rugs: RectDecalSpec[] = [
  { x: 6.15, y: 19.2, w: 1.7, h: 10.1, fill: '#0b2a37', border: '#c8a45a', inner: '#164253', kind: 'runner' },
  { x: 9.76, y: 6.15, w: 1.48, h: 5.75, fill: '#42171a', border: '#c79d58', inner: '#6a2527', kind: 'runner' },
  { x: 35.25, y: 7.15, w: 1.5, h: 4.78, fill: '#15382c', border: '#c8a45a', inner: '#215441', kind: 'runner' },
];

const f1CircleDecals: CircleDecalSpec[] = [];

const f1Lights: LightSpec[] = [
  LIGHT(10.5, 5.0, 170, '#ffd27a', 0.34),
  LIGHT(16.9, 7.6, 120, '#ffbf6a', 0.22),
  LIGHT(10.5, 2.8, 150, '#77a9ff', 0.14),
  LIGHT(36.0, 6.0, 170, '#ffd27a', 0.32),
  LIGHT(30.4, 7.6, 110, '#ffb65c', 0.2),
  LIGHT(43.2, 5.6, 90, '#ffb65c', 0.14),
  LIGHT(3.4, 20.2, 150, '#ffb65c', 0.22),
  LIGHT(11.0, 20.2, 150, '#ffb65c', 0.22),
  LIGHT(7.0, 28.8, 160, '#8fb6ff', 0.14),
  LIGHT(10.3, 22.6, 80, '#ffb65c', 0.15),
  LIGHT(10.0, 15.0, 110, '#ffb65c', 0.14),
  LIGHT(32.0, 15.0, 110, '#ffb65c', 0.14),
  LIGHT(43.0, 15.0, 110, '#ffb65c', 0.14),
  LIGHT(23.5, 15.0, 140, '#8fb6ff', 0.1),
  LIGHT(18.0, 20.4, 130, '#6fd8ff', 0.22),
  LIGHT(18.0, 21.6, 80, '#ffb65c', 0.12),
  LIGHT(29.8, 28.0, 120, '#ffb65c', 0.2),
  LIGHT(29.5, 24.0, 150, '#93b4e8', 0.1),
  LIGHT(38.0, 22.0, 160, '#8fb4e8', 0.12),
  LIGHT(38.0, 29.0, 110, '#6df0c6', 0.16),
  LIGHT(44.3, 21.0, 100, '#9bb8e8', 0.12),
  LIGHT(44.8, 26.2, 100, '#ffb65c', 0.12),
  LIGHT(18.0, 27.0, 90, '#8fb4e8', 0.1),
  LIGHT(14.5, 21.5, 70, '#6fd8ff', 0.12),
  LIGHT(34.5, 27.0, 70, '#6fd8ff', 0.12),
];

const f1Labels: ZoneLabelSpec[] = [
  { x: 3.0, y: 3.25, label: '东方古物馆', sub: 'BRONZE & PORCELAIN', align: 'left' },
  { x: 40.3, y: 3.25, label: '钟表机械馆', sub: 'CLOCKS & GEARS', align: 'left' },
  { x: 31.0, y: 15.1, label: '公共走廊', sub: 'MAIN GALLERY', align: 'center' },
  { x: 3.0, y: 20.9, label: '入口大厅', align: 'left' },
  { x: 16.4, y: 19.9, label: '监控室', small: true, align: 'left' },
  { x: 27.4, y: 20.1, label: '库房·修复室', align: 'left' },
  { x: 36.3, y: 20.0, label: '后勤通道', align: 'left' },
  { x: 16.4, y: 26.7, label: '衣帽间', small: true, align: 'left' },
  { x: 42.3, y: 19.9, label: '清洁间', small: true, align: 'left' },
  { x: 42.3, y: 25.9, label: '员工更衣室', small: true, align: 'left' },
  { x: 14.2, y: 25.0, label: '通风管道', small: true, align: 'left' },
  { x: 34.2, y: 25.0, label: '通风管道', small: true, align: 'left' },
];

const floor1: FloorSpec = {
  index: 0,
  tabName: '古物与钟表',
  shortName: '1F',
  areas: f1Areas,
  openings: f1Openings,
  props: f1Props,
  doors: f1Doors,
  stairs: { x: 23.0, y: 20.0 },
  cameras: f1Cameras,
  lasers: f1Lasers,
  patrols: f1Patrols,
  artifacts: f1Artifacts,
  hideSpots: f1HideSpots,
  pickups: f1Pickups,
  lights: f1Lights,
  rectDecals: f1Rugs,
  circleDecals: f1CircleDecals,
  labels: f1Labels,
  start: { x: 38.0, y: 28.2 },
};

/* ================================================================== */
/* 2F                                                                  */
/* ================================================================== */

const f2Areas: AreaSpec[] = [
  { x: 2, y: 2, w: 18, h: 11, theme: 'gallery', roomId: 'gallery', kind: 'room' },
  { x: 27, y: 2, w: 19, h: 20, theme: 'astro', roomId: 'astro', kind: 'room' },
  { x: 2, y: 16, w: 25, h: 2, theme: 'public', roomId: 'corridor', kind: 'corridor' },
  { x: 22, y: 2, w: 3, h: 28, theme: 'public', roomId: 'corridor', kind: 'corridor' },
  { x: 2, y: 20, w: 10, h: 10, theme: 'service', roomId: 'staff', kind: 'room' },
  { x: 14, y: 20, w: 6, h: 10, theme: 'service', roomId: 'archive', kind: 'room' },
  { x: 27, y: 25, w: 13, h: 5, theme: 'service', roomId: 'service', kind: 'corridor' },
  { x: 42, y: 25, w: 5, h: 5, theme: 'service', roomId: 'eastroom', kind: 'room' },
  // ducts
  { x: 12, y: 14, w: 8, h: 1, theme: 'vent', roomId: 'ductG', kind: 'duct' },
  { x: 32, y: 23, w: 7, h: 1, theme: 'vent', roomId: 'ductA', kind: 'duct' },
];

const f2Openings: AreaSpec[] = [
  // gallery main entrance
  { x: 8, y: 13, w: 2, h: 3, theme: 'public', roomId: 'gallery', kind: 'opening' },
  // gallery duct: gallery -> duct -> corridor
  { x: 16, y: 13, w: 1, h: 1, theme: 'vent', roomId: 'ductG', kind: 'opening' },
  { x: 19, y: 15, w: 1, h: 1, theme: 'vent', roomId: 'ductG', kind: 'opening' },
  // astronomy hall entry from the vertical spine
  { x: 25, y: 14, w: 2, h: 2, theme: 'public', roomId: 'astro', kind: 'opening' },
  // staff room
  { x: 5, y: 18, w: 2, h: 2, theme: 'service', roomId: 'staff', kind: 'opening' },
  // archive door
  { x: 20, y: 22, w: 2, h: 1, theme: 'service', roomId: 'archive', kind: 'opening' },
  // service spine link
  { x: 25, y: 27, w: 2, h: 1, theme: 'service', roomId: 'corridor', kind: 'opening' },
  // east room door
  { x: 40, y: 27, w: 2, h: 1, theme: 'service', roomId: 'eastroom', kind: 'opening' },
  // astro duct: hall -> duct -> service
  { x: 32, y: 22, w: 1, h: 1, theme: 'vent', roomId: 'ductA', kind: 'opening' },
  { x: 38, y: 24, w: 1, h: 1, theme: 'vent', roomId: 'ductA', kind: 'opening' },
];

const f2Props: PropSpec[] = [
  /* ---------- 画馆长廊 ---------- */
  P('p04_01', 4.4, 7.6), // main exhibit wall (painting)
  W('p04_09', 6.8, 2.0, 0.58),
  W('p04_02', 9.2, 2.0, 0.66),
  W('p04_03', 12.6, 2.0, 0.62),
  W('p04_04', 16.4, 2.0, 0.62),
  P('p04_05', 12.8, 8.9),
  P('p04_06', 9.4, 7.0),
  P('p04_07', 14.8, 6.6),
  P('p04_08', 18.2, 8.2),
  P('p04_10', 3.0, 11.2),
  P('p04_11', 5.8, 12.6),
  P('p04_12', 17.0, 12.6),

  /* ---------- 天文与宝石馆 ---------- */
  P('p05_04', 35.5, 10.6), // meteor platform
  P('p05_05', 41.0, 19.0), // crown round plinth
  P('p05_01', 30.4, 9.0),
  P('p05_02', 41.4, 8.2),
  P('p05_03', 28.6, 17.2),
  W('p05_06', 32.2, 2.0, 0.62),
  W('p05_06', 39.8, 2.0, 0.62, { flip: true }),
  P('p05_07', 44.4, 12.2),
  P('p05_08', 29.2, 12.2),
  P('p05_08', 44.2, 15.0),
  P('p05_09', 43.9, 6.4),
  P('p05_10', 33.0, 5.6),
  P('p05_11', 33.0, 17.8),
  P('p05_11', 43.2, 17.8),
  P('p05_12', 28.6, 21.2),

  /* ---------- 员工休息室 ---------- */
  P('p06_12', 10.4, 22.2),
  P('p06_01', 2.9, 23.4),
  P('p06_02', 4.9, 23.4),
  P('p01_05', 6.8, 25.4),
  P('p06_09', 3.3, 28.9),
  P('p06_06', 9.5, 29.0),
  P('p06_10', 10.7, 29.0),

  /* ---------- 档案室 ---------- */
  P('p06_04', 17.8, 22.6),
  P('p06_04', 17.8, 25.6),
  P('p06_07', 16.1, 27.9),
  P('p06_08', 16.4, 29.4),
  P('p06_06', 15.1, 28.8),

  /* ---------- 2F 后勤通道 ---------- */
  P('p06_09', 27.8, 29.0),
  P('p06_07', 30.4, 29.3),
  P('p06_06', 39.0, 29.2),
  P('p06_10', 39.3, 28.9, { scale: 0.85 }),

  /* ---------- 东侧修复间 ---------- */
  P('p06_04', 45.0, 28.2),
  P('p06_08', 43.6, 29.3),

  /* ---------- 通风口盖 ---------- */
  P('p08_06', 16.5, 14.75, { scale: 0.36, solid: false }),
  P('p08_06', 19.5, 14.75, { scale: 0.36, solid: false }),
  P('p08_06', 32.5, 23.85, { scale: 0.36, solid: false }),
  P('p08_06', 38.5, 23.85, { scale: 0.36, solid: false }),

  /* ---------- corridor + switch ---------- */
  W('p01_10', 3.5, 16.0, 0.52),
  W('p01_10', 13.5, 16.0, 0.52),
  W('p01_10', 21.0, 16.0, 0.52),
  W('p07_05', 43.5, 2.0, 0.5), // IR master breaker
];

const f2Doors: DoorSpec[] = [
  { id: 'archive-door', x: 21.0, y: 22.82, kind: 'pick', open: false },
  { id: 'east-door', x: 41.0, y: 27.82, kind: 'pick', open: false },
];

const f2Cameras: CameraSpec[] = [
  CAM(9.0, 3.0, Math.PI / 2, { range: 290, sweep: 0.42, period: 4.6, fov: Math.PI * 0.36 }),
  CAM(36.0, 3.0, Math.PI / 2, { range: 260, sweep: 0.38, period: 5.0, fov: Math.PI * 0.33 }),
  CAM(44.2, 15.2, 2.3, { range: 180, sweep: 0.45, period: 3.8, fov: Math.PI * 0.36 }),
  CAM(20.0, 16.35, Math.PI, { range: 230, sweep: 0.22, period: 4.2, fov: Math.PI * 0.36 }),
];

const f2Lasers: LaserSpec[] = [
  { x1: 29.6, y1: 12.8, x2: 43.6, y2: 12.8 },
  { x1: 36.6, y1: 16.2, x2: 44.4, y2: 16.2 },
];

const f2Patrols: PatrolSpec[] = [
  { name: '画馆长廊巡', points: [[6.8, 10.8], [16.4, 10.8], [16.4, 5.0], [6.8, 5.0]], speed: 58 },
  { name: '天文馆中庭巡', points: [[32.2, 7.2], [40.0, 7.2], [40.0, 11.6], [32.2, 11.6]], speed: 58 },
  {
    name: '公共走廊—后勤',
    points: [[9.0, 17.0], [20.0, 17.0], [24.0, 17.0], [24.0, 27.0], [36.0, 27.0]],
    speed: 62,
  },
];

const f2Artifacts: ArtifactSpec[] = [
  { item: 'painting', name: '油画《暗河》', value: 550, x: 4.4, y: 7.6, iconLift: 24, iconScale: 0.5 },
  { item: 'meteor', name: '陨石标本', value: 800, x: 35.5, y: 10.6, iconLift: 38, iconScale: 0.6 },
  { item: 'crown', name: '翡翠王冠', value: 950, x: 41.0, y: 19.0, iconLift: 38, iconScale: 0.54 },
];

const f2HideSpots: HideSpotSpec[] = [
  { x: 5.8, y: 12.0, kind: 'curtain', label: '藏身·帷幕' },
  { x: 17.0, y: 12.0, kind: 'curtain', label: '藏身·帷幕' },
  { x: 30.4, y: 9.8, kind: 'globe', label: '藏身·浑天仪后' },
  { x: 41.8, y: 8.9, kind: 'globe', label: '藏身·天球仪后' },
  { x: 28.8, y: 21.2, kind: 'curtain', label: '藏身·深蓝帷幕' },
  { x: 4.9, y: 24.0, kind: 'locker', label: '藏身·储物柜' },
  { x: 17.8, y: 24.3, kind: 'room', label: '掩体·档案架后' },
  { x: 30.6, y: 28.6, kind: 'crate', label: '藏身·运输箱后' },
  { x: 16.0, y: 14.0, kind: 'vent', label: '藏身·通风管道' },
  { x: 35.0, y: 23.0, kind: 'vent', label: '藏身·通风管道' },
];

const f2Pickups: PickupSpec[] = [{ x: 43.4, y: 2.7, kind: 'irSwitch', label: '红外总闸' }];

const f2Rugs: RectDecalSpec[] = [
  { x: 9.76, y: 8.1, w: 1.48, h: 4.5, fill: '#1a0f1c', border: '#c8a45a', inner: '#2b1728', kind: 'runner' },
  { x: 3.2, y: 7.95, w: 14.8, h: 1.5, fill: '#2a1420', border: '#c7a65c', inner: '#3a1c2b', kind: 'runner' },
];

const f2Circles: CircleDecalSpec[] = [
  { cx: 35.5, cy: 9.0, r: 4.3, fill: 'rgba(20,30,75,.45)', border: '#b9975a', inner: 'rgba(90,110,180,.10)' },
  { cx: 41.0, cy: 18.0, r: 3.5, fill: 'rgba(13,20,55,.55)', border: '#d8b466', inner: 'rgba(90,110,180,.08)' },
];

const f2Lights: LightSpec[] = [
  LIGHT(4.4, 6.3, 160, '#ffd27a', 0.35),
  LIGHT(12.5, 3.2, 120, '#ffb65c', 0.15),
  LIGHT(16.8, 3.2, 120, '#ffb65c', 0.15),
  LIGHT(35.5, 8.6, 200, '#ffd27a', 0.32),
  LIGHT(41.0, 17.3, 180, '#ffd27a', 0.34),
  LIGHT(36.0, 4.5, 200, '#6f93ff', 0.16),
  LIGHT(29.2, 11.5, 100, '#5ff0d0', 0.18),
  LIGHT(44.2, 14.5, 90, '#5ff0d0', 0.16),
  LIGHT(33.0, 17.2, 90, '#ffb65c', 0.18),
  LIGHT(43.2, 17.2, 90, '#ffb65c', 0.18),
  LIGHT(3.5, 16.9, 110, '#ffb65c', 0.13),
  LIGHT(13.5, 16.9, 110, '#ffb65c', 0.13),
  LIGHT(21.0, 16.9, 110, '#ffb65c', 0.13),
  LIGHT(10.3, 21.4, 100, '#8fd7ff', 0.2),
  LIGHT(6.0, 24.0, 140, '#ffb65c', 0.12),
  LIGHT(16.5, 28.2, 110, '#ffb65c', 0.22),
  LIGHT(33.0, 27.0, 190, '#8fb4e8', 0.12),
  LIGHT(44.5, 27.5, 100, '#ffb65c', 0.2),
  LIGHT(35.0, 23.0, 80, '#6fd8ff', 0.12),
];

const f2Labels: ZoneLabelSpec[] = [
  { x: 12.6, y: 4.3, label: '画馆长廊', sub: 'GALLERY OF THE DARK RIVER', align: 'left' },
  { x: 28.2, y: 3.25, label: '天文与宝石馆', sub: 'CELESTIAL VAULT', align: 'left' },
  { x: 13.0, y: 17.1, label: '公共走廊', align: 'center' },
  { x: 3.0, y: 21.1, label: '员工休息室', align: 'left' },
  { x: 14.4, y: 21.1, label: '档案室', align: 'left' },
  { x: 27.4, y: 26.3, label: '后勤通道', align: 'left' },
  { x: 42.3, y: 25.9, label: '修复间', small: true, align: 'left' },
  { x: 12.3, y: 14.5, label: '通风管道', small: true, align: 'left' },
  { x: 32.3, y: 23.5, label: '通风管道', small: true, align: 'left' },
];

const floor2: FloorSpec = {
  index: 1,
  tabName: '画廊与星穹',
  shortName: '2F',
  areas: f2Areas,
  openings: f2Openings,
  props: f2Props,
  doors: f2Doors,
  stairs: { x: 23.0, y: 20.0 },
  cameras: f2Cameras,
  lasers: f2Lasers,
  patrols: f2Patrols,
  artifacts: f2Artifacts,
  hideSpots: f2HideSpots,
  pickups: f2Pickups,
  lights: f2Lights,
  rectDecals: f2Rugs,
  circleDecals: f2Circles,
  labels: f2Labels,
  start: { x: 24.5, y: 20.5 },
};

/* ================================================================== */
/* zones                                                               */
/* ================================================================== */

const zones: Record<string, ZoneInfo> = {
  ancient: {
    name: '东方古物馆',
    desc: '朱漆梁柱、水墨屏风与青铜礼器。面具在中轴尽头，瓷瓶在东侧壁龛；折屏把绕后路线切成两段。',
    theme: 'ancient',
  },
  clock: {
    name: '钟表机械馆',
    desc: '胡桃木与黄铜机芯。怀表在中央机芯展台，东侧一道纵向激光把展厅的内防线切开。',
    theme: 'clock',
  },
  gallery: {
    name: '画馆长廊',
    desc: '酒红墙布与画灯。主展墙在西端，被长廊摄像头的视锥盯着；帷幕和通风管给出绕后路线。',
    theme: 'gallery',
  },
  astro: {
    name: '天文与宝石馆',
    desc: '午夜蓝星图地面。陨石在中庭，王冠在最深处的圆台；两道横向激光封住南半区。',
    theme: 'astro',
  },
  corridor: {
    name: '公共走廊',
    desc: '摄像头的交汇视野加警卫巡逻，是两层之间的主通道和必经瓶颈。',
    theme: 'public',
  },
  lobby: {
    name: '入口大厅',
    desc: '大理石、黄铜与检票闸机。前台放着监控室与库房的钥匙卡；东侧服务台后藏着通往衣帽间的通风口。',
    theme: 'public',
  },
  security: {
    name: '监控室',
    desc: 'CRT 电视墙、服务器机柜和监控电闸。拉下电闸会让全部摄像头失明；储物柜可藏身。',
    theme: 'service',
  },
  coat: {
    name: '衣帽间',
    desc: '与大厅之间只隔着一条通风管，是离入口最近的小型藏身房间。',
    theme: 'service',
  },
  storage: {
    name: '库房·修复室',
    desc: '艺术运输箱与修复工作台。通风管绕过门禁，直接把库房接到后勤通道。',
    theme: 'service',
  },
  service: {
    name: '后勤通道',
    desc: '员工出入口与卷帘门。清洁间、更衣室都从这里进；尽头是撤离点。',
    theme: 'service',
  },
  clean: {
    name: '清洁间',
    desc: '堆满工具与货架的小房间，门后可以切断视线。',
    theme: 'service',
  },
  locker: {
    name: '员工更衣室',
    desc: '储物柜可以藏身，自动售货机提供一点冷光。',
    theme: 'service',
  },
  staff: {
    name: '员工休息室',
    desc: '售货机、长椅和储物柜，后勤人员喘口气的地方。',
    theme: 'service',
  },
  archive: {
    name: '档案室',
    desc: '货架与运输箱堆成的窄道，适合切断追兵的视线。',
    theme: 'service',
  },
  eastroom: {
    name: '修复间',
    desc: '工作台与货架，2F 后勤通道的尽头。',
    theme: 'service',
  },
  ductW: {
    name: '通风管道',
    desc: '一格宽的金属爬道，绕开大厅与监控室的门；只有收纳形态能进去，管内爬行比地面折叠移动更快。',
    theme: 'vent',
  },
  ductE: {
    name: '通风管道',
    desc: '一格宽的金属爬道，从库房直通后勤通道，绕过门禁；只有收纳形态能进去，管内爬行更快。',
    theme: 'vent',
  },
  ductG: {
    name: '通风管道',
    desc: '画馆南侧墙内的金属爬道，从帷幕后穿到公共走廊；只有收纳形态能进去，管内爬行更快。',
    theme: 'vent',
  },
  ductA: {
    name: '通风管道',
    desc: '天文馆南侧墙内的金属爬道，通往后勤通道和东侧修复间；只有收纳形态能进去，管内爬行更快。',
    theme: 'vent',
  },
};

export const WORLD: WorldSpec = {
  tile: TILE,
  cols: COLS,
  rows: ROWS,
  floors: [floor1, floor2],
  zones,
};

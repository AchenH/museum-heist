import type {
  ArtifactSpec,
  BuiltFloor,
  DoorSpec,
  FloorIndex,
  GridCell,
  HideSpotSpec,
  PropSpec,
  Theme,
  ZoneLabelSpec,
} from '../core/types';
import { COLS, ROWS, WORLD } from '../data/museum';
import { buildColliders, PROP_META } from '../core/collision';
import { buildPatrolRoute, type PatrolRoute } from '../core/grid';
import { splitPropId, THEMES, type Assets, TREASURE_CELL } from './assets';
import { GUARD_FOV, GUARD_SIGHT_RANGE } from '../core/gameplay';
import {
  buildVisionFloors,
  closedDoorRects,
  occludersFrom,
  pointInAnyRect,
  type VisionFloor,
} from '../core/vision';

const T = 32;
const WORLD_W = COLS * T;
const WORLD_H = ROWS * T;
export const VIEW_W = 960;
export const VIEW_H = 600;

export type PlayerAnim = 'idle' | 'walk' | 'sprint' | 'carry' | 'fold' | 'steal' | 'hook' | 'pulse' | 'hit';

export type GuardAnimState = 'patrol' | 'search' | 'chase' | 'carry' | 'call' | 'post';

export interface PlayerView {
  x: number;
  y: number;
  facing: number;
  moving: boolean;
  sprinting: boolean;
  folded: boolean;
  /** actively hiding in a locker/curtain/screen/etc. */
  hidden: boolean;
  carrying: number;
  anim: PlayerAnim;
  animT: number;
}

export interface GuardView {
  x: number;
  y: number;
  facing: number;
  state: GuardAnimState;
  phase: number;
  /** seconds in the current state (used for the single-play CALL animation) */
  stateT: number;
  /** 0..1 sight meter; drawn as a small amber bar above the guard while building */
  notice: number;
  /** treasure atlas key while the guard carries a dropped exhibit home */
  carryingItem?: string;
}

export interface DroppedView {
  x: number;
  y: number;
  item: string;
}

export interface CastView {
  kind: 'hook' | 'pulse';
  t: number;
  dur: number;
  /** hook target in world pixels */
  tx?: number;
  ty?: number;
}

export interface NoiseFx {
  x: number;
  y: number;
  r: number;
  start: number;
  life: number;
  color: string;
}

export interface PulseFx {
  x: number;
  y: number;
  start: number;
  radius: number;
}

export interface RenderView {
  floor: FloorIndex;
  cx: number;
  cy: number;
  zoom: number;
  time: number;
  overlay: boolean;
  player: PlayerView;
  guards: GuardView[];
  doorOpen: Record<string, boolean>;
  disabledCams: boolean[];
  disabledLasers: boolean[];
  /** camera is currently looking right at the player (for red lens / cone) */
  camAlerts: boolean[];
  takenArtifacts: Set<string>;
  usedPickups: Set<string>;
  /** exhibits lying on the floor after the player pressed Q */
  dropped: DroppedView[];
  cast: CastView | null;
  noises: NoiseFx[];
  pulseFx: PulseFx | null;
  /** progress bar drawn above the robot (extraction / lockpicking) */
  progress: { v: number; label: string } | null;
  dpr: number;
}

interface ThemeStyle {
  wallTop: string;
  wallEdge: string;
  accent: string;
  shadow: string;
}

const ARTIFACT_SHORT: Record<string, string> = {
  mask: '面具',
  vase: '瓷瓶',
  watch: '怀表',
  painting: '油画',
  meteor: '陨石',
  crown: '王冠',
};

const THEME_STYLE: Record<Theme, ThemeStyle> = {
  public: { wallTop: '#0d1424', wallEdge: '#273855', accent: '#c8a45a', shadow: '#05080f' },
  ancient: { wallTop: '#180d10', wallEdge: '#5a2e22', accent: '#d4a856', shadow: '#0a0506' },
  clock: { wallTop: '#0c1515', wallEdge: '#2c4a3a', accent: '#caa659', shadow: '#050a0a' },
  gallery: { wallTop: '#180d15', wallEdge: '#552838', accent: '#d2b06a', shadow: '#0a0509' },
  astro: { wallTop: '#080d1c', wallEdge: '#26335e', accent: '#c8b06a', shadow: '#03050c' },
  service: { wallTop: '#0b1220', wallEdge: '#33445f', accent: '#8fa8c8', shadow: '#050810' },
  vent: { wallTop: '#0a111c', wallEdge: '#3b4a60', accent: '#7f98b5', shadow: '#04070d' },
};

type Drawable =
  | { t: 'prop'; p: PropSpec; sortY: number }
  | { t: 'door'; d: DoorSpec; sortY: number }
  | { t: 'stairs'; sortY: number }
  | { t: 'artifact'; a: ArtifactSpec; sortY: number }
  | { t: 'player'; sortY: number }
  | { t: 'guard'; index: number; sortY: number };

interface FaceRun {
  x0: number;
  x1: number;
  y: number;
  h: number;
  theme: Theme;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class SceneRenderer {
  private assets: Assets;
  private floors: BuiltFloor[];
  private backgrounds: HTMLCanvasElement[] = [];
  private routes: (PatrolRoute | null)[][] = [];
  private wallProps: PropSpec[][] = [];
  private floorDrawables: Drawable[][] = [];
  private doorColliders: ReturnType<typeof buildColliders>[] = [];
  private vision: VisionFloor[] = [];
  private ctx: CanvasRenderingContext2D;

  constructor(ctx: CanvasRenderingContext2D, assets: Assets, floors: BuiltFloor[]) {
    this.ctx = ctx;
    this.assets = assets;
    this.floors = floors;
    this.prepare();
  }

  private prepare(): void {
    this.vision = buildVisionFloors(this.floors);
    for (let fi = 0; fi < this.floors.length; fi++) {
      const floor = this.floors[fi];
      this.backgrounds[fi] = this.buildBackground(fi as FloorIndex);
      this.routes[fi] = floor.spec.patrols.map((p) => buildPatrolRoute(floor, p));
      this.wallProps[fi] = floor.spec.props.filter((p) => p.wall);
      this.doorColliders[fi] = buildColliders(fi as FloorIndex);
      const list: Drawable[] = [];
      for (const p of floor.spec.props) {
        if (p.wall) continue;
        list.push({ t: 'prop', p, sortY: p.y * T });
      }
      for (const d of floor.spec.doors) list.push({ t: 'door', d, sortY: d.y * T });
      list.push({ t: 'stairs', sortY: floor.spec.stairs.y * T });
      for (const a of floor.spec.artifacts) list.push({ t: 'artifact', a, sortY: a.y * T + 0.5 });
      list.sort((a, b) => a.sortY - b.sortY);
      this.floorDrawables[fi] = list;
    }
  }

  getColliders(fi: FloorIndex): { x: number; y: number; w: number; h: number }[] {
    const st = this.doorColliders[fi];
    return st.props.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h }));
  }

  getDoorColliders(fi: FloorIndex, doorOpen: Record<string, boolean>): { x: number; y: number; w: number; h: number }[] {
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (const d of this.doorColliders[fi].doors) {
      const key = `${fi}:${d.id}`;
      if (doorOpen[key]) continue;
      out.push({ x: d.x, y: d.y, w: d.w, h: d.h });
    }
    return out;
  }

  /* ============================ background ============================ */

  private buildBackground(fi: FloorIndex): HTMLCanvasElement {
    const floor = this.floors[fi];
    const cells = floor.cells;
    const cv = document.createElement('canvas');
    cv.width = WORLD_W;
    cv.height = WORLD_H;
    const c = cv.getContext('2d')!;
    c.imageSmoothingEnabled = true;

    c.fillStyle = '#050810';
    c.fillRect(0, 0, WORLD_W, WORLD_H);

    // --- base wall blocks (dark) ---
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (cells[y][x].solid) {
          c.fillStyle = '#070b14';
          c.fillRect(x * T, y * T, T, T);
        }
      }
    }

    // --- wall caps: colour-tinted blocks fed by neighbouring floor themes ---
    const dirOrder: [number, number][] = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ];
    const wallTheme: (Theme | null)[][] = Array.from({ length: ROWS }, () => Array<Theme | null>(COLS).fill(null));
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!cells[y][x].solid) continue;
        let theme: Theme | null = null;
        for (const [dx, dy] of dirOrder) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
          const nc = cells[ny][nx];
          if (!nc.solid && nc.theme) {
            theme = nc.theme;
            break;
          }
        }
        if (theme) {
          wallTheme[y][x] = theme;
          const st = THEME_STYLE[theme];
          c.fillStyle = st.wallTop;
          c.fillRect(x * T, y * T, T, T);
          // faint panel inner highlight
          c.fillStyle = 'rgba(255,255,255,0.025)';
          c.fillRect(x * T + 3, y * T + 3, T - 6, 2);
        }
      }
    }
    // second pass: thick wall cores (up to 2 tiles deeper) keep the room's tint instead of pure black
    const wallTheme2 = wallTheme.map((row) => [...row]);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!cells[y][x].solid || wallTheme[y][x]) continue;
        let theme: Theme | null = null;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
          const t = wallTheme[ny][nx];
          if (t) {
            theme = t;
            break;
          }
        }
        if (!theme) continue;
        wallTheme2[y][x] = theme;
        c.fillStyle = THEME_STYLE[theme].wallTop;
        c.fillRect(x * T, y * T, T, T);
        c.fillStyle = 'rgba(3,6,12,0.34)';
        c.fillRect(x * T, y * T, T, T);
      }
    }

    // --- floor patterns ---
    const patterns = new Map<Theme, CanvasPattern>();
    for (const th of THEMES) {
      const img = this.assets.images[`mat:${th}:floor`];
      const pat = c.createPattern(img, 'repeat');
      if (pat) patterns.set(th, pat);
    }
    const paintArea = (x: number, y: number, w: number, h: number, theme: Theme) => {
      const pat = patterns.get(theme);
      if (!pat) return;
      c.fillStyle = pat;
      c.fillRect(x * T, y * T, w * T, h * T);
    };
    // areas may overlap (corridor cross); same theme so order is harmless
    for (const a of floor.spec.areas) paintArea(a.x, a.y, a.w, a.h, a.theme);
    for (const a of floor.spec.openings) paintArea(a.x, a.y, a.w, a.h, a.theme);

    // --- floor decals ---
    for (const d of floor.spec.rectDecals) this.drawRectDecal(c, d);
    for (const d of floor.spec.circleDecals) this.drawCircleDecal(c, d);

    // --- soft ambient occlusion along walls (on the floor side) ---
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (cells[y][x].solid) continue;
        const px = x * T;
        const py = y * T;
        if (y - 1 >= 0 && cells[y - 1][x].solid) {
          const g = c.createLinearGradient(0, py, 0, py + 16);
          g.addColorStop(0, 'rgba(2,4,10,0.5)');
          g.addColorStop(1, 'rgba(2,4,10,0)');
          c.fillStyle = g;
          c.fillRect(px, py, T, 16);
        }
        if (x - 1 >= 0 && cells[y][x - 1].solid) {
          const g = c.createLinearGradient(px, 0, px + 10, 0);
          g.addColorStop(0, 'rgba(2,4,10,0.34)');
          g.addColorStop(1, 'rgba(2,4,10,0)');
          c.fillStyle = g;
          c.fillRect(px, py, 10, T);
        }
        if (x + 1 < COLS && cells[y][x + 1].solid) {
          const g = c.createLinearGradient(px + T, 0, px + T - 10, 0);
          g.addColorStop(0, 'rgba(2,4,10,0.34)');
          g.addColorStop(1, 'rgba(2,4,10,0)');
          c.fillStyle = g;
          c.fillRect(px + T - 10, py, 10, T);
        }
      }
    }

    // --- wall faces along south-facing edges ---
    const facePatterns = new Map<Theme, CanvasPattern>();
    const halfPatterns = new Map<Theme, CanvasPattern>();
    for (const th of THEMES) {
      const img = this.assets.images[`mat:${th}:face`];
      const p1 = c.createPattern(img, 'repeat');
      if (p1) facePatterns.set(th, p1);
      const hc = document.createElement('canvas');
      hc.width = img.width;
      hc.height = 32;
      const hc2 = hc.getContext('2d')!;
      hc2.drawImage(img, 0, img.height - 32, img.width, 32, 0, 0, img.width, 32);
      const p2 = c.createPattern(hc, 'repeat');
      if (p2) halfPatterns.set(th, p2);
    }

    const runs: FaceRun[] = [];
    for (let yb = 1; yb < ROWS; yb++) {
      let x = 0;
      while (x < COLS) {
        const below = cells[yb][x];
        const above = cells[yb - 1][x];
        if (below.solid || !above.solid || !below.theme) {
          x++;
          continue;
        }
        let k = 0;
        while (yb - 1 - k >= 0 && cells[yb - 1 - k][x].solid) k++;
        const h = Math.min(64, k * T);
        const th = below.theme;
        let x1 = x + 1;
        while (x1 < COLS) {
          const b2 = cells[yb][x1];
          const a2 = cells[yb - 1][x1];
          if (b2.solid || !a2.solid || b2.theme !== th) break;
          let k2 = 0;
          while (yb - 1 - k2 >= 0 && cells[yb - 1 - k2][x1].solid) k2++;
          if (Math.min(64, k2 * T) !== h) break;
          x1++;
        }
        runs.push({ x0: x, x1, y: yb * T, h, theme: th });
        x = x1;
      }
    }

    for (const r of runs) {
      const pat = r.h >= 64 ? facePatterns.get(r.theme) : halfPatterns.get(r.theme);
      if (!pat) continue;
      const y0 = r.y - r.h;
      const x0 = r.x0 * T;
      const w = (r.x1 - r.x0) * T;
      c.fillStyle = pat;
      c.fillRect(x0, y0, w, r.h);
      // top & bottom trim
      const st = THEME_STYLE[r.theme];
      c.fillStyle = rgba(st.accent, 0.18);
      c.fillRect(x0, y0, w, 2);
      c.fillStyle = 'rgba(2,4,9,0.62)';
      c.fillRect(x0, r.y - 2, w, 2);
      // cast shadow into the room
      const g = c.createLinearGradient(0, r.y, 0, r.y + 18);
      g.addColorStop(0, 'rgba(2,4,10,0.5)');
      g.addColorStop(1, 'rgba(2,4,10,0)');
      c.fillStyle = g;
      c.fillRect(x0, r.y, w, 18);
    }

    // thin dark contour around floor areas (crisp separation)
    c.strokeStyle = 'rgba(2,4,8,0.65)';
    c.lineWidth = 1;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (cells[y][x].solid) continue;
        const px = x * T + 0.5;
        const py = y * T + 0.5;
        if (cells[y][x - 1]?.solid) {
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(px, py + T);
          c.stroke();
        }
        if (cells[y + 1]?.[x]?.solid) {
          c.beginPath();
          c.moveTo(px, py + T);
          c.lineTo(px + T, py + T);
          c.stroke();
        }
      }
    }

    return cv;
  }

  private drawRectDecal(c: CanvasRenderingContext2D, d: import('../core/types').RectDecalSpec): void {
    const x = d.x * T;
    const y = d.y * T;
    const w = d.w * T;
    const h = d.h * T;
    c.save();
    if (d.kind === 'runner') {
      rr(c, x + 2, y + 2, w - 4, h - 4, 4);
      c.fillStyle = d.fill;
      c.fill();
      c.strokeStyle = d.border ?? '#c8a45a';
      c.lineWidth = 2;
      c.stroke();
      if (d.inner) {
        rr(c, x + 7, y + 7, w - 14, h - 14, 2);
        c.strokeStyle = rgba(d.inner, 0.9);
        c.lineWidth = 1.5;
        c.stroke();
      }
      // little gold diamonds down the middle
      c.fillStyle = rgba(d.border ?? '#c8a45a', 0.35);
      const horiz = h < w;
      const len = horiz ? w : h;
      c.globalAlpha = 0.55;
      for (let s = 18; s < len - 18; s += 26) {
        const cx = horiz ? x + s : x + w / 2;
        const cy = horiz ? y + h / 2 : y + s;
        c.beginPath();
        c.moveTo(cx, cy - 3);
        c.lineTo(cx + 3, cy);
        c.lineTo(cx, cy + 3);
        c.lineTo(cx - 3, cy);
        c.closePath();
        c.fill();
      }
    } else {
      rr(c, x + 3, y + 3, w - 6, h - 6, 3);
      c.fillStyle = d.fill;
      c.fill();
      if (d.border) {
        c.strokeStyle = d.border;
        c.lineWidth = 1.5;
        c.stroke();
      }
      if (d.inner) {
        rr(c, x + 8, y + 8, w - 16, h - 16, 2);
        c.strokeStyle = d.inner;
        c.lineWidth = 1;
        c.stroke();
      }
    }
    c.restore();
  }

  private drawCircleDecal(c: CanvasRenderingContext2D, d: import('../core/types').CircleDecalSpec): void {
    const cx = d.cx * T;
    const cy = d.cy * T;
    const r = d.r * T;
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = d.fill;
    c.fill();
    if (d.border) {
      c.strokeStyle = d.border;
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.arc(cx, cy, r - 7, 0, Math.PI * 2);
      c.strokeStyle = rgba(d.border, 0.45);
      c.lineWidth = 1;
      c.stroke();
      // 8 compass ticks
      c.strokeStyle = rgba(d.border, 0.7);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r1 = r - (i % 3 === 0 ? 16 : 11);
        const r2 = r - 4;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        c.lineWidth = i % 3 === 0 ? 1.6 : 1;
        c.stroke();
      }
    }
    if (d.inner) {
      c.beginPath();
      c.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
      c.fillStyle = d.inner;
      c.fill();
    }
    c.restore();
  }

  /* ============================ world rendering ============================ */

  private easeCamera(view: RenderView): { x: number; y: number } {
    return { x: view.cx, y: view.cy };
  }

  render(view: RenderView): void {
    const ctx = this.ctx;
    const dpr = view.dpr;
    const zoom = view.zoom;
    const cam = this.easeCamera(view);
    const floor = this.floors[view.floor];

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#04070d';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // world transform
    ctx.setTransform(
      dpr * zoom,
      0,
      0,
      dpr * zoom,
      dpr * (VIEW_W / 2 - cam.x * zoom),
      dpr * (VIEW_H / 2 - cam.y * zoom),
    );
    ctx.imageSmoothingEnabled = zoom < 0.96;

    // background (floor + walls)
    ctx.drawImage(this.backgrounds[view.floor], 0, 0);

    // camera cones under props
    this.drawCameraCones(ctx, view);
    // guard vision cones under props
    this.drawGuardCones(ctx, view);
    // patrol routes under props (also drawn in screen overlay for crispness)
    // ... done later in overlay

    // wall-mounted decorations
    for (const p of this.wallProps[view.floor]) this.drawProp(ctx, p, false);
    // camera bodies are wall-mounted devices, so draw them underneath characters/props
    this.drawCameras(ctx, view);

    // sorted floor drawables + characters
    const items: Drawable[] = [...this.floorDrawables[view.floor]];
    view.guards.forEach((g, i) => items.push({ t: 'guard', index: i, sortY: g.y }));
    items.push({ t: 'player', sortY: view.player.y });
    items.sort((a, b) => a.sortY - b.sortY);
    for (const it of items) {
      if (it.t === 'prop') {
        this.drawProp(ctx, it.p, true);
      } else if (it.t === 'door') {
        this.drawDoor(ctx, view, it.d);
      } else if (it.t === 'stairs') {
        this.drawStairs(ctx, view);
      } else if (it.t === 'artifact') {
        if (!view.takenArtifacts.has(`${view.floor}:${it.a.item}`)) {
          this.drawArtifact(ctx, it.a, view.time, view.overlay);
        }
      } else if (it.t === 'guard') {
        this.drawGuard(ctx, view.guards[it.index], view);
      } else if (it.t === 'player') {
        this.drawPlayer(ctx, view);
      }
    }

    // laser fences + emitters
    this.drawLasers(ctx, view);
    // pickups (small glints) and dropped exhibits
    this.drawPickups(ctx, view);
    this.drawDropped(ctx, view);
    // skill visuals (hook cable, pulse rings, noise rings)
    this.drawSkillEffects(ctx, view);
    // extraction / lockpick progress bar above the robot
    this.drawProgress(ctx, view);
    // additive lights / glow
    this.drawLights(ctx, view);
    // dust motes
    this.drawDust(ctx, view, floor);

    // screen space: vignette + overlay labels
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawVignette(ctx);
    if (view.overlay) this.drawOverlay(ctx, view);
  }

  /** Screen-space helpers */
  private w2s(view: RenderView, wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - view.cx) * view.zoom + VIEW_W / 2,
      y: (wy - view.cy) * view.zoom + VIEW_H / 2,
    };
  }

  private drawVignette(ctx: CanvasRenderingContext2D): void {
    const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H * 0.46, VIEW_H * 0.3, VIEW_W / 2, VIEW_H * 0.5, VIEW_W * 0.72);
    g.addColorStop(0, 'rgba(2,4,10,0)');
    g.addColorStop(0.62, 'rgba(2,4,10,0.06)');
    g.addColorStop(1, 'rgba(2,4,10,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // subtle top gradient so the DOM bar reads cleanly
    const g2 = ctx.createLinearGradient(0, 0, 0, 86);
    g2.addColorStop(0, 'rgba(3,6,12,0.52)');
    g2.addColorStop(1, 'rgba(3,6,12,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, VIEW_W, 86);
  }

  private drawGroundShadow(ctx: CanvasRenderingContext2D, ax: number, ay: number, rx: number, ry: number, alpha = 0.32): void {
    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.6})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, p: PropSpec, shadow: boolean): void {
    const { atlas, col, row } = splitPropId(p.id);
    const img = this.assets.images[`atlas:${atlas}`];
    if (!img) return;
    const s = p.scale ?? 1;
    const ax = p.x * T;
    const ay = p.y * T;
    if (shadow) {
      const meta = PROP_META[p.id];
      const rx = Math.min(34, Math.max(10, (meta?.w ?? 64) * 0.3 * s));
      const ry = Math.min(13, Math.max(5, rx * 0.32));
      this.drawGroundShadow(ctx, ax, ay - 2, rx, ry, 0.34);
    }
    ctx.save();
    if (p.alpha != null) ctx.globalAlpha = p.alpha;
    ctx.translate(Math.round(ax), Math.round(ay));
    if (p.flip) ctx.scale(-1, 1);
    ctx.drawImage(img, col * 96, row * 96, 96, 96, -48 * s, -92 * s, 96 * s, 96 * s);
    ctx.restore();
  }

  private drawDoor(ctx: CanvasRenderingContext2D, view: RenderView, d: DoorSpec): void {
    const open = !!view.doorOpen[`${view.floor}:${d.id}`];
    const idx = d.kind === 'key' ? (open ? 2 : 1) : open ? 4 : 3;
    const col = (idx - 1) % 4;
    const row = Math.floor((idx - 1) / 4);
    const img = this.assets.images['atlas:p08'];
    const s = d.scale ?? 0.9;
    const ax = d.x * T;
    const ay = d.y * T;
    this.drawGroundShadow(ctx, ax, ay - 2, 24 * s, 7 * s, 0.3);
    ctx.drawImage(img, col * 96, row * 96, 96, 96, ax - 48 * s, ay - 92 * s, 96 * s, 96 * s);
  }

  private drawStairs(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const st = this.floors[view.floor].spec.stairs;
    const idx = view.floor === 0 ? 7 : 8;
    const img = this.assets.images['atlas:p08'];
    const col = (idx - 1) % 4;
    const row = Math.floor((idx - 1) / 4);
    const ax = st.x * T;
    const ay = st.y * T;
    this.drawGroundShadow(ctx, ax, ay - 4, 28, 8, 0.32);
    ctx.drawImage(img, col * 96, row * 96, 96, 96, ax - 48, ay - 92, 96, 96);
  }

  private drawArtifact(ctx: CanvasRenderingContext2D, a: ArtifactSpec, time: number, overlay: boolean): void {
    const img = this.assets.images['atlas:treasures'];
    const index = TREASURE_CELL[a.item] ?? 0;
    const col = index % 3;
    const row = Math.floor(index / 3);
    const s = a.iconScale ?? 0.55;
    const lift = a.iconLift ?? 46;
    const ax = a.x * T;
    const ay = a.y * T;
    const bob = Math.sin(time * 1.6 + ax * 0.01) * 1.4;
    // halo
    const cy = ay - lift - 48 * s;
    const g = ctx.createRadialGradient(ax, cy, 1, ax, cy, 40 * s + 18);
    g.addColorStop(0, `rgba(255,214,130,${overlay ? 0.3 : 0.2})`);
    g.addColorStop(0.45, 'rgba(255,200,100,0.08)');
    g.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ax, cy, 46 * s + 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(ax, ay - lift + bob);
    ctx.drawImage(img, col * 96, row * 96, 96, 96, -48 * s, -96 * s, 96 * s, 96 * s);
    ctx.restore();
  }

  private drawPickups(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const spec = this.floors[view.floor].spec;
    for (let i = 0; i < spec.pickups.length; i++) {
      const p = spec.pickups[i];
      if (view.usedPickups.has(`${view.floor}:${p.kind}`)) continue;
      const x = p.x * T;
      const y = p.y * T;
      const t = view.time * 2.2 + i * 1.7;
      const pulse = 0.55 + 0.45 * Math.sin(t);
      ctx.save();
      ctx.translate(x, y);
      // glow
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
      g.addColorStop(0, `rgba(110,235,220,${0.28 * pulse})`);
      g.addColorStop(1, 'rgba(110,235,220,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      if (p.kind === 'keycard') {
        ctx.fillStyle = '#67e6d2';
        rr(ctx, -8, -5, 16, 10, 2);
        ctx.fill();
        ctx.fillStyle = '#0d2730';
        ctx.fillRect(-6, -1, 6, 2);
        ctx.strokeStyle = 'rgba(230,255,250,.85)';
        ctx.lineWidth = 1;
        rr(ctx, -8, -5, 16, 10, 2);
        ctx.stroke();
      } else {
        ctx.strokeStyle = `rgba(120,235,215,${0.5 + pulse * 0.4})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 7 + pulse * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#8ff0df';
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private playerSprite(view: RenderView): { atlas: string; col: number; row: number; scale: number; flip: boolean } {
    const p = view.player;
    let atlas = 'p07m2_a';
    let row = 0;
    let col = 0;
    let scale = 1;
    const loop = (fps: number): number => Math.floor(p.animT * fps) % 4;
    switch (p.anim) {
      case 'walk':
        atlas = 'p07m2_a';
        row = 1;
        col = loop(10);
        break;
      case 'sprint':
        atlas = 'p07m2_a';
        row = 2;
        col = loop(13);
        break;
      case 'carry':
        atlas = 'p07m2_b';
        row = 0;
        col = p.moving ? loop(p.sprinting ? 10 : 8) : 0;
        break;
      case 'steal':
        atlas = 'p07m2_b';
        row = 1;
        col = Math.min(3, Math.floor(p.animT / 0.115));
        break;
      case 'fold':
        atlas = 'p07m2_b';
        row = 2;
        scale = 0.62;
        col = p.moving ? loop(8) : 0;
        break;
      case 'hook':
        atlas = 'p07m2_c';
        row = 0;
        col = Math.min(3, Math.floor(p.animT / 0.14));
        break;
      case 'pulse':
        atlas = 'p07m2_c';
        row = 1;
        col = Math.min(3, Math.floor(p.animT / 0.13));
        break;
      case 'hit':
        atlas = 'p07m2_c';
        row = 2;
        col = Math.min(3, Math.floor(p.animT / 0.14));
        break;
      default:
        atlas = 'p07m2_a';
        row = 0;
        col = loop(6);
    }
    return { atlas, col, row, scale, flip: Math.cos(p.facing) < -0.2 };
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const p = view.player;
    const sp = this.playerSprite(view);
    const img = this.assets.images[`atlas:${sp.atlas}`];
    if (!img) return;
    const s = sp.scale;
    const rx = Math.max(10, 23 * s);
    this.drawGroundShadow(ctx, p.x, p.y - 2, rx, rx * 0.32, p.hidden ? 0.14 : 0.36);
    ctx.save();
    ctx.globalAlpha = p.hidden ? 0.3 : 1;
    ctx.translate(Math.round(p.x), Math.round(p.y));
    if (sp.flip) ctx.scale(-1, 1);
    ctx.drawImage(img, sp.col * 96, sp.row * 96, 96, 96, -48 * s, -88 * s, 96 * s, 96 * s);
    ctx.restore();
    if (p.hidden) {
      ctx.save();
      ctx.font = 'bold 10px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5,9,15,0.9)';
      ctx.strokeText('隐蔽', p.x, p.y - 100);
      ctx.fillStyle = '#7ff0d4';
      ctx.fillText('隐蔽', p.x, p.y - 100);
      ctx.restore();
    }
  }

  private guardSprite(state: GuardView['state']): { atlas: string; row: number } {
    switch (state) {
      case 'search':
        return { atlas: 'g02_a', row: 1 };
      case 'chase':
        return { atlas: 'g02_a', row: 2 };
      case 'carry':
        return { atlas: 'g02_b', row: 0 };
      case 'call':
        return { atlas: 'g02_b', row: 1 };
      case 'post':
        return { atlas: 'g02_b', row: 2 };
      default:
        return { atlas: 'g02_a', row: 0 };
    }
  }

  private drawGuard(ctx: CanvasRenderingContext2D, g: GuardView, view: RenderView): void {
    const fr = this.guardSprite(g.state);
    const img = this.assets.images[`atlas:${fr.atlas}`];
    if (!img) return;
    const s = 1.1; // the art pack measured the guard slightly shorter than the robot; 1.1 aligns the heads
    const col =
      g.state === 'call'
        ? Math.min(3, Math.floor(g.stateT / 0.16))
        : Math.floor(view.time * 8 + g.phase) % 4;
    const flip = Math.cos(g.facing) < -0.2;
    this.drawGroundShadow(ctx, g.x, g.y - 2, 25, 8, 0.34);
    ctx.save();
    ctx.translate(Math.round(g.x), Math.round(g.y));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, col * 96, fr.row * 96, 96, 96, -48 * s, -88 * s, 96 * s, 96 * s);
    ctx.restore();
    if (g.state === 'carry' && g.carryingItem) {
      const tImg = this.assets.images['atlas:treasures'];
      if (tImg) {
        const idx = TREASURE_CELL[g.carryingItem] ?? 0;
        const tc = idx % 3;
        const tr = Math.floor(idx / 3);
        const ts = 0.28;
        const bob = Math.sin(view.time * 3 + g.x) * 1.2;
        ctx.save();
        ctx.drawImage(tImg, tc * 96, tr * 96, 96, 96, g.x - 48 * ts, g.y - 104 - 48 * ts + bob, 96 * ts, 96 * ts);
        ctx.restore();
      }
    }
    if (g.state === 'search' || g.state === 'chase' || g.state === 'call') {
      const mark = g.state === 'search' ? '?' : '!';
      ctx.save();
      ctx.font = 'bold 18px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8,10,16,0.86)';
      ctx.strokeText(mark, g.x, g.y - 88);
      ctx.fillStyle = g.state === 'search' ? '#ffd27a' : '#ff7668';
      ctx.fillText(mark, g.x, g.y - 88);
      ctx.restore();
    }
    // slowly filling notice meter: shows why the guard is getting suspicious
    if (g.notice > 0.06 && g.notice < 1 && g.state !== 'call' && g.state !== 'chase') {
      const w = 30;
      const x = g.x - w / 2;
      const y = g.y - 108;
      ctx.save();
      ctx.fillStyle = 'rgba(5,9,15,0.88)';
      rr(ctx, x - 2, y - 2, w + 4, 6.5, 3);
      ctx.fill();
      ctx.fillStyle = g.notice >= 0.3 ? '#ffc86b' : 'rgba(255,200,107,0.6)';
      rr(ctx, x, y, w * Math.min(1, g.notice), 2.5, 1.2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** guard vision cones, ray-cast against walls AND tall props/closed doors */
  private drawGuardCones(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const baseOcc = this.vision[view.floor].staticOccluders.concat(
      closedDoorRects(view.floor as FloorIndex, view.doorOpen),
    );
    for (const g of view.guards) {
      if (g.state === 'carry') continue;
      const alert = g.state === 'chase' || g.state === 'call';
      const half = GUARD_FOV / 2;
      const cx = g.x;
      const cy = g.y - 16;
      const occ = occludersFrom(cx, cy, baseOcc);
      const rays = 22;
      const pts: [number, number][] = [[cx, cy]];
      for (let r = 0; r <= rays; r++) {
        const a = g.facing - half + (GUARD_FOV * r) / rays;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        let dist = GUARD_SIGHT_RANGE;
        for (let d = 8; d <= GUARD_SIGHT_RANGE; d += 6) {
          const px = cx + ca * d;
          const py = cy + sa * d;
          if (this.solidAt(view.floor, px, py) || pointInAnyRect(px, py, occ)) {
            dist = Math.max(6, d - 6);
            break;
          }
        }
        pts.push([cx + ca * dist, cy + sa * dist]);
      }
      ctx.save();
      const bg = ctx.createRadialGradient(cx, cy, 6, cx, cy, GUARD_SIGHT_RANGE);
      const alpha = alert ? (view.overlay ? 0.24 : 0.16) : view.overlay ? 0.15 : 0.075;
      const rgb = alert ? '255,92,86' : '255,196,108';
      bg.addColorStop(0, `rgba(${rgb},${alpha})`);
      bg.addColorStop(0.55, `rgba(${rgb},${alpha * 0.4})`);
      bg.addColorStop(1, `rgba(${rgb},0)`);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},${alert ? 0.46 : 0.2})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawProgress(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const pr = view.progress;
    if (!pr) return;
    const p = view.player;
    const w = 68;
    const x = p.x - w / 2;
    const y = p.y - 96;
    ctx.save();
    ctx.fillStyle = 'rgba(5,9,15,0.9)';
    rr(ctx, x - 3, y - 3, w + 6, 13, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,201,122,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const v = Math.max(0, Math.min(1, pr.v));
    ctx.fillStyle = '#58e0c2';
    rr(ctx, x, y, w * v, 7, 3);
    ctx.fill();
    ctx.font = 'bold 10px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(5,9,15,0.9)';
    ctx.strokeText(`${pr.label} ${Math.round(v * 100)}%`, p.x, y - 7);
    ctx.fillStyle = '#d9fff5';
    ctx.fillText(`${pr.label} ${Math.round(v * 100)}%`, p.x, y - 7);
    ctx.restore();
  }

  /** exhibits dropped with Q, waiting to be picked up again or carried home by a guard */
  private drawDropped(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const img = this.assets.images['atlas:treasures'];
    for (const d of view.dropped) {
      const index = TREASURE_CELL[d.item] ?? 0;
      const col = index % 3;
      const row = Math.floor(index / 3);
      const s = 0.42;
      const bob = Math.sin(view.time * 2 + d.x * 0.02) * 1.2;
      const cy = d.y - 26 + bob;
      const g = ctx.createRadialGradient(d.x, cy, 1, d.x, cy, 30);
      g.addColorStop(0, 'rgba(255,205,130,0.35)');
      g.addColorStop(1, 'rgba(255,205,130,0)');
      ctx.save();
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(d.x, cy, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,211,130,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y - 2, 13, 5.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (img) ctx.drawImage(img, col * 96, row * 96, 96, 96, d.x - 48 * s, cy - 48 * s, 96 * s, 96 * s);
      ctx.restore();
    }
  }

  /** hook cable, pulse shockwave and noise rings, all in world space */
  private drawSkillEffects(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const p = view.player;
    // expanding noise rings (hook = amber, pulse = cyan-white)
    ctx.save();
    for (const n of view.noises) {
      const age = view.time - n.start;
      if (age < 0 || age > n.life) continue;
      const k = age / n.life;
      const radius = n.r * (0.12 + 0.88 * k);
      ctx.globalAlpha = (1 - k) * 0.7;
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = (1 - k) * 0.18;
      ctx.fillStyle = n.color;
      ctx.fill();
    }
    ctx.restore();

    // pulse shockwave
    if (view.pulseFx) {
      const age = view.time - view.pulseFx.start;
      if (age >= 0 && age <= 0.68) {
        const k = age / 0.68;
        const radius = view.pulseFx.radius * (0.18 + 0.82 * k);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.strokeStyle = `rgba(170,255,244,${0.75 * (1 - k)})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(view.pulseFx.x, view.pulseFx.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(90,225,205,${0.35 * (1 - k)})`;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(view.pulseFx.x, view.pulseFx.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        // electric spokes
        ctx.strokeStyle = `rgba(200,255,246,${0.7 * (1 - k)})`;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + k * 0.6;
          const r1 = radius * 0.62;
          const r2 = radius * 0.92;
          ctx.beginPath();
          ctx.moveTo(view.pulseFx.x + Math.cos(a) * r1, view.pulseFx.y + Math.sin(a) * r1);
          ctx.lineTo(view.pulseFx.x + Math.cos(a + 0.08) * r2, view.pulseFx.y + Math.sin(a + 0.08) * r2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // hook cable
    if (view.cast && view.cast.kind === 'hook' && view.cast.tx != null && view.cast.ty != null) {
      const tx = view.cast.tx;
      const ty = view.cast.ty;
      const progress = Math.min(1, view.cast.t / view.cast.dur);
      const extend = progress < 0.42 ? progress / 0.42 : 1;
      const flip = Math.cos(p.facing) < -0.2;
      const sx = p.x + (flip ? -22 : 22);
      const sy = p.y - 36;
      const ex = sx + (tx - sx) * extend;
      const ey = sy + (ty - sy) * extend;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = 'rgba(255,205,110,0.35)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,225,150,0.95)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(140,255,236,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      // hook head magnet glow
      const hg = ctx.createRadialGradient(ex, ey, 0, ex, ey, 18);
      hg.addColorStop(0, 'rgba(190,255,246,0.9)');
      hg.addColorStop(0.4, 'rgba(95,224,194,0.35)');
      hg.addColorStop(1, 'rgba(95,224,194,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(ex, ey, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe2a1';
      ctx.strokeStyle = '#3a2a12';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // target reticle (always on target, even before the cable arrives)
      ctx.save();
      ctx.strokeStyle = 'rgba(255,224,150,0.75)';
      ctx.lineWidth = 1.4;
      const rr0 = 15 + Math.sin(view.time * 9) * 2;
      for (let i = 0; i < 4; i++) {
        const a0 = i * (Math.PI / 2) + Math.PI / 4;
        ctx.beginPath();
        ctx.arc(tx, ty, rr0, a0, a0 + 0.42);
        ctx.stroke();
      }
      ctx.restore();
    }

    // charging glow while casting
    if (view.cast && view.cast.kind === 'pulse') {
      const progress = Math.min(1, view.cast.t / view.cast.dur);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(p.x, p.y - 30, 0, p.x, p.y - 30, 46 + progress * 22);
      g.addColorStop(0, `rgba(120,245,225,${0.18 * progress})`);
      g.addColorStop(1, 'rgba(120,245,225,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 30, 46 + progress * 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ============================ cameras ============================ */

  private solidAt(fi: FloorIndex, wx: number, wy: number): boolean {
    const tx = Math.floor(wx / T);
    const ty = Math.floor(wy / T);
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
    return this.floors[fi].cells[ty][tx].solid;
  }

  private cameraAngle(base: number, sweep: number, period: number, time: number, phase: number): number {
    return base + Math.sin((time / period) * Math.PI * 2 + phase) * sweep;
  }

  private drawCameraCones(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const spec = this.floors[view.floor].spec;
    const baseOcc = this.vision[view.floor].staticOccluders.concat(
      closedDoorRects(view.floor as FloorIndex, view.doorOpen),
    );
    for (let i = 0; i < spec.cameras.length; i++) {
      if (view.disabledCams[i]) continue;
      const cam = spec.cameras[i];
      const ang = this.cameraAngle(cam.base, cam.sweep, cam.period, view.time, i * 1.37);
      const cx = cam.x * T;
      const cy = cam.y * T;
      const occ = occludersFrom(cx, cy, baseOcc);
      const rays = 26;
      const pts: [number, number][] = [[cx, cy]];
      for (let r = 0; r <= rays; r++) {
        const a = ang - cam.fov / 2 + (cam.fov * r) / rays;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        let dist = cam.range;
        for (let d = 8; d <= cam.range; d += 6) {
          const px = cx + ca * d;
          const py = cy + sa * d;
          if (this.solidAt(view.floor, px, py) || pointInAnyRect(px, py, occ)) {
            dist = Math.max(6, d - 6);
            break;
          }
        }
        pts.push([cx + ca * dist, cy + sa * dist]);
      }
      ctx.save();
      const bg = ctx.createRadialGradient(cx, cy, 6, cx, cy, cam.range);
      const alert = !!view.camAlerts[i];
      const alpha = alert ? (view.overlay ? 0.28 : 0.2) : view.overlay ? 0.2 : 0.105;
      const rgb = alert ? '255,84,84' : '84,224,210';
      bg.addColorStop(0, `rgba(${rgb},${alpha})`);
      bg.addColorStop(0.55, `rgba(${rgb},${alpha * 0.42})`);
      bg.addColorStop(1, `rgba(${rgb},0)`);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = alert ? 'rgba(255,120,120,0.45)' : `rgba(120,238,222,${view.overlay ? 0.34 : 0.14})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCameras(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const spec = this.floors[view.floor].spec;
    const img = this.assets.images['atlas:camera'];
    for (let i = 0; i < spec.cameras.length; i++) {
      const cam = spec.cameras[i];
      const ang = this.cameraAngle(cam.base, cam.sweep, cam.period, view.time, i * 1.37);
      const cx = cam.x * T;
      const cy = cam.y * T;
      const off = !!view.disabledCams[i];
      const alert = !off && !!view.camAlerts[i];
      ctx.save();
      ctx.translate(cx, cy);
      // mount plate glow
      if (!off) {
        const hot = 0.6 + 0.4 * Math.sin(view.time * 2 + i);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 25);
        g.addColorStop(0, `rgba(90,220,205,${0.12 * hot})`);
        g.addColorStop(1, 'rgba(90,220,205,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.rotate(ang - Math.PI / 2);
      ctx.drawImage(img, off ? 96 : alert ? 192 : 0, 0, 96, 96, -27, -27, 54, 54);
      ctx.restore();
    }
  }

  /* ============================ lasers ============================ */

  private drawLasers(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const spec = this.floors[view.floor].spec;
    const img = this.assets.images['atlas:p07'];
    for (let i = 0; i < spec.lasers.length; i++) {
      const l = spec.lasers[i];
      const x1 = l.x1 * T;
      const y1 = l.y1 * T;
      const x2 = l.x2 * T;
      const y2 = l.y2 * T;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const len = Math.hypot(x2 - x1, y2 - y1);
      const pulse = 0.75 + 0.25 * Math.sin(view.time * 3.3 + i * 1.9);

      if (view.disabledLasers[i]) {
        // emitter grid is offline: a faint dashed dead line + dark emitters
        ctx.save();
        ctx.setLineDash([6, 9]);
        ctx.strokeStyle = 'rgba(255,150,140,0.18)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
        for (const a of [ang, ang + Math.PI]) {
          const ex = a === ang ? x1 : x2;
          const ey = a === ang ? y1 : y2;
          ctx.save();
          ctx.translate(ex - Math.cos(a) * 11, ey - Math.sin(a) * 11);
          ctx.rotate(a);
          ctx.globalAlpha = 0.75;
          ctx.drawImage(img, 96, 0, 96, 96, -22, -22, 44, 44);
          ctx.restore();
        }
        continue;
      }

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(255,64,78,${0.1 * pulse})`;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,78,86,${0.3 * pulse})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,180,180,${0.88})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // moving scan nodes
      ctx.setLineDash([10, 26]);
      ctx.lineDashOffset = -((view.time * 70 + i * 13) % 36);
      ctx.strokeStyle = 'rgba(255,245,240,0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      // travelling glint
      const d = (view.time * 95) % (len || 1);
      const gx = x1 + Math.cos(ang) * d;
      const gy = y1 + Math.sin(ang) * d;
      const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, 14);
      gg.addColorStop(0, 'rgba(255,230,220,0.85)');
      gg.addColorStop(0.3, 'rgba(255,120,120,0.35)');
      gg.addColorStop(1, 'rgba(255,90,90,0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(gx, gy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // compact emitters at both ends
      for (const [ex, ey, a, key] of [
        [x1, y1, ang, 'start'],
        [x2, y2, ang + Math.PI, 'end'],
      ] as [number, number, number, string][]) {
        ctx.save();
        ctx.translate(ex - Math.cos(a) * 11, ey - Math.sin(a) * 11);
        ctx.rotate(a);
        ctx.drawImage(img, 0, 0, 96, 96, -22, -22, 44, 44);
        ctx.restore();
        void key;
      }
    }
  }

  /* ============================ lights ============================ */

  private drawLights(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const spec = this.floors[view.floor].spec;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < spec.lights.length; i++) {
      const l = spec.lights[i];
      const x = l.x * T;
      const y = l.y * T;
      const flick = l.flicker ? 1 + l.flicker * Math.sin(view.time * 8 + i) : 0.94 + 0.06 * Math.sin(view.time * 1.8 + i * 0.9);
      const alpha = Math.max(0, l.intensity * flick);
      const g = ctx.createRadialGradient(x, y, 0, x, y, l.radius);
      g.addColorStop(0, rgba(l.color, alpha));
      g.addColorStop(0.4, rgba(l.color, alpha * 0.45));
      g.addColorStop(1, rgba(l.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, l.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    // robot's own subtle lamp
    const p = view.player;
    const mg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 150);
    mg.addColorStop(0, 'rgba(90,225,200,0.1)');
    mg.addColorStop(0.45, 'rgba(90,225,200,0.04)');
    mg.addColorStop(1, 'rgba(90,225,200,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 150, 0, Math.PI * 2);
    ctx.fill();
    // a few additive artifact halos (so they read from a distance)
    for (const a of spec.artifacts) {
      if (view.takenArtifacts.has(`${view.floor}:${a.item}`)) continue;
      const x = a.x * T;
      const y = a.y * T - (a.iconLift ?? 46) - 26;
      const ag = ctx.createRadialGradient(x, y, 0, x, y, 62);
      ag.addColorStop(0, 'rgba(255,208,120,0.15)');
      ag.addColorStop(1, 'rgba(255,208,120,0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(x, y, 62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDust(ctx: CanvasRenderingContext2D, view: RenderView, floor: BuiltFloor): void {
    void floor;
    const cam = this.easeCamera(view);
    const vw = VIEW_W / view.zoom;
    const vh = VIEW_H / view.zoom;
    const left = cam.x - vw / 2;
    const top = cam.y - vh / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(255,235,200,0.125)';
    for (let i = 0; i < 44; i++) {
      const sx = left + ((i * 197.31 + view.time * (3 + (i % 5))) % (vw + 40)) - 20;
      const sy = top + vh * (((i * 0.618 + 0.13) % 1) + 0.03 * Math.sin(view.time * 0.4 + i));
      const size = 0.8 + (i % 3) * 0.45;
      ctx.globalAlpha = 0.18 + 0.18 * Math.sin(view.time * 0.8 + i * 1.7);
      ctx.fillRect(sx, sy, size, size);
    }
    ctx.restore();
  }

  /* ============================ overlay ============================ */

  private plate(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    opts: {
      sub?: string;
      color?: string;
      border?: string;
      font?: number;
      subFont?: number;
      padX?: number;
      padY?: number;
      bg?: string;
      align?: 'center' | 'left';
      icon?: string;
    } = {},
  ): void {
    const font = opts.font ?? 12;
    const subFont = opts.subFont ?? 8.5;
    const padX = opts.padX ?? 9;
    const padY = opts.padY ?? 5;
    const color = opts.color ?? '#f1e4c4';
    const border = opts.border ?? 'rgba(200,164,90,0.35)';
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${font}px "Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif`;
    const iconW = opts.icon ? 14 : 0;
    const tw = ctx.measureText(text).width;
    let sw = 0;
    if (opts.sub) {
      ctx.font = `500 ${subFont}px "Microsoft YaHei UI","Microsoft YaHei",sans-serif`;
      sw = ctx.measureText(opts.sub).width;
    }
    const cw = Math.max(tw, sw) + iconW;
    const w = cw + padX * 2;
    const h = (opts.sub ? font + subFont + 7 : font + 4) + padY * 2;
    const bx = opts.align === 'left' ? x : x - w / 2;
    const by = y - h / 2;
    ctx.fillStyle = opts.bg ?? 'rgba(6,10,18,0.72)';
    rr(ctx, bx, by, w, h, 5);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
    let tx = bx + padX;
    if (opts.icon) {
      ctx.fillStyle = opts.icon;
      ctx.beginPath();
      ctx.moveTo(tx + 5, y - 5);
      ctx.lineTo(tx + 10, y);
      ctx.lineTo(tx + 5, y + 5);
      ctx.lineTo(tx, y);
      ctx.closePath();
      ctx.fill();
      tx += iconW;
    }
    ctx.fillStyle = color;
    ctx.font = `600 ${font}px "Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif`;
    if (opts.sub) {
      ctx.fillText(text, tx, by + padY + font / 2 + 1);
      ctx.fillStyle = 'rgba(180,196,216,0.66)';
      ctx.font = `500 ${subFont}px "Microsoft YaHei UI","Microsoft YaHei",sans-serif`;
      ctx.fillText(opts.sub, tx, by + padY + font + 4 + subFont / 2);
    } else {
      ctx.fillText(text, tx, y + 0.5);
    }
    ctx.restore();
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const spec = this.floors[view.floor].spec;
    const t = view.time;
    const s = this.w2s.bind(this);
    const z = view.zoom;

    // ---- patrol routes ----
    const routes = this.routes[view.floor];
    for (let ri = 0; ri < routes.length; ri++) {
      const route = routes[ri];
      if (!route) continue;
      // dashed line (dark under-stroke first, then orange dashes)
      const trace = (): void => {
        ctx.beginPath();
        for (let i = 0; i < route.points.length; i++) {
          const p = s(view, route.points[i].x, route.points[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
      };
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -((t * 26 + ri * 11) % 13);
      ctx.strokeStyle = 'rgba(16,10,6,0.55)';
      ctx.lineWidth = 3.4;
      trace();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,166,84,0.62)';
      ctx.lineWidth = 1.6;
      trace();
      ctx.stroke();
      ctx.restore();

      // label of patrol once near first waypoint (kept for close inspection only)
      const wp0 = spec.patrols[ri]?.points[0];
      if (wp0 && z >= 0.72) {
        const ps = s(view, wp0[0] * T, wp0[1] * T);
        this.plate(ctx, ps.x, ps.y - 18, '巡逻 · ' + spec.patrols[ri].name, {
          font: 9.5,
          padX: 6,
          padY: 3,
          color: '#ffcb92',
          border: 'rgba(255,160,80,0.35)',
          bg: 'rgba(20,12,8,0.62)',
        });
      }
    }

    // ---- zone labels ----
    for (const lb of spec.labels) this.drawZoneLabel(ctx, view, lb);

    // ---- hide spots ----
    for (const hs of spec.hideSpots) {
      const p = s(view, hs.x * T, hs.y * T);
      const r = 12;
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.4 + hs.x);
      ctx.save();
      ctx.fillStyle = 'rgba(8,26,28,0.62)';
      ctx.strokeStyle = `rgba(86,232,205,${0.7 * pulse})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // eye + slash icon
      ctx.strokeStyle = 'rgba(140,246,224,0.95)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 6, 3.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - 6, p.y + 6);
      ctx.lineTo(p.x + 6, p.y - 6);
      ctx.stroke();
      ctx.restore();
      // small label only in close views, to keep the overview readable
      if (z >= 0.68) {
        const lx = p.x + 16;
        this.plate(ctx, lx, p.y + 0.5, hs.label, {
          align: 'left',
          font: 9.5,
          padX: 6,
          padY: 3,
          color: '#a9f6e4',
          border: 'rgba(86,232,205,0.28)',
          bg: 'rgba(5,16,18,0.66)',
        });
      }
    }

    // ---- artifacts ----
    for (const a of spec.artifacts) {
      if (view.takenArtifacts.has(`${view.floor}:${a.item}`)) continue;
      const px = a.x * T;
      const py = a.y * T - (a.iconLift ?? 46) - 96 * (a.iconScale ?? 0.55) - 16;
      const p = s(view, px, py);
      const compact = z < 0.68;
      const artText = compact ? `${ARTIFACT_SHORT[a.item]} · ${a.value}` : `${a.name} · ${a.value}`;
      this.plate(ctx, p.x, p.y, artText, {
        font: compact ? 9.5 : 10.5,
        padX: compact ? 6 : 8,
        padY: compact ? 2.5 : 3.5,
        color: '#ffe2a1',
        border: 'rgba(230,190,105,0.45)',
        bg: 'rgba(16,11,5,0.72)',
        icon: '#e8b95f',
      });
    }

    // ---- pickups ----
    for (const pk of spec.pickups) {
      if (view.usedPickups.has(`${view.floor}:${pk.kind}`)) continue;
      const p = s(view, pk.x * T, pk.y * T);
      ctx.save();
      ctx.strokeStyle = 'rgba(120,235,220,0.6)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 19 + Math.sin(view.time * 2) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      this.plate(ctx, p.x, p.y - 30, pk.label, {
        font: 10,
        padX: 7,
        padY: 3,
        color: '#aef7ec',
        border: 'rgba(100,230,214,0.35)',
        bg: 'rgba(4,15,20,0.7)',
      });
    }

    // ---- landmark tags ----
    const compact = z < 0.68;
    const exitPos = compact ? s(view, 36.6 * T, 27.6 * T) : s(view, 38.0 * T, 29.5 * T);
    this.plate(ctx, exitPos.x, exitPos.y + (compact ? 0 : 34), view.floor === 0 ? '撤离点 / 起点' : '2F 后勤侧', {
      font: compact ? 9.5 : 10.5,
      padX: compact ? 6 : 8,
      padY: compact ? 2.5 : 3.5,
      color: '#a5f2d8',
      border: 'rgba(100,230,190,0.38)',
      bg: 'rgba(5,16,16,0.74)',
      icon: '#6fe6c6',
    });
    const st = spec.stairs;
    const sp = s(view, st.x * T, st.y * T + 8);
    this.plate(ctx, sp.x + 30, sp.y, view.floor === 0 ? '楼梯 · 上 2F' : '楼梯 · 下 1F', {
      font: 10,
      padX: 7,
      padY: 3,
      color: '#c9dbf5',
      border: 'rgba(140,170,220,0.35)',
      bg: 'rgba(5,10,18,0.72)',
    });

    // (overview hint lives in the DOM legend — keep the canvas clean)
  }

  private drawZoneLabel(ctx: CanvasRenderingContext2D, view: RenderView, lb: ZoneLabelSpec): void {
    const p = this.w2s(view, lb.x * T, lb.y * T);
    const compact = view.zoom < 0.66;
    this.plate(ctx, p.x, p.y, lb.label, {
      sub: compact ? undefined : lb.sub,
      font: compact ? (lb.small ? 9 : 10.5) : lb.small ? 10.5 : 13.5,
      subFont: 7.5,
      padX: compact ? 6 : lb.small ? 7 : 11,
      padY: compact ? 3 : lb.small ? 3.5 : 6,
      color: '#f1e4c4',
      border: 'rgba(210,176,112,0.32)',
      bg: 'rgba(6,10,18,0.62)',
      align: lb.align ?? 'center',
    });
  }
}

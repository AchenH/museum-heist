import { WORLD, COLS, ROWS, TILE } from '../data/museum';
import { PROP_META } from './collision';
import type { BuiltFloor, FloorIndex, Rect } from './types';

/**
 * Props a cat-sized thief and a camera/guard can still see over/through.
 * Everything else with a collider is treated as a sight-blocking piece of furniture.
 */
const SEE_THROUGH_IDS = new Set([
  'p01_03', // ticket gate
  'p01_05', // bench
  'p01_08', // rope barrier
  'p01_09', // floor guide sign
  'p01_11', // coat rack (open frame)
  'p02_06', // chime rack (open frame)
  'p02_08', // low table
  'p03_09', // bench
  'p03_12', // brass rail
  'p04_05', // sofa
  'p04_06', // rope barrier
  'p04_10', // low flower stand
  'p05_10', // loose meteor fragments
  'p05_11', // floor lamp (thin)
  'p06_10', // fire extinguisher
  'p06_11', // folding ladder
  'p07_12', // office chair
]);

export interface VisionFloor {
  staticOccluders: Rect[];
}

/** Build static prop occluders. Doors are added dynamically from their open/closed state. */
export function buildVisionFloors(_floors: BuiltFloor[]): VisionFloor[] {
  return WORLD.floors.map((spec) => {
    const rects: Rect[] = [];
    for (const p of spec.props) {
      if (p.wall || p.solid === false) continue;
      if (SEE_THROUGH_IDS.has(p.id)) continue;
      const meta = PROP_META[p.id];
      if (!meta) continue;
      const s = p.scale ?? 1;
      const width = meta.w * 0.78 * s;
      const depth = Math.max(16, Math.min(34, meta.h * 0.36)) * s;
      rects.push({
        x: p.x * TILE - width / 2,
        y: p.y * TILE - depth - 2,
        w: width,
        h: depth,
      });
    }
    return { staticOccluders: rects };
  });
}

export function closedDoorRects(fi: FloorIndex, doorOpen: Record<string, boolean>): Rect[] {
  const out: Rect[] = [];
  for (const d of WORLD.floors[fi].doors) {
    if (doorOpen[`${fi}:${d.id}`]) continue;
    const s = d.scale ?? 1;
    const w = 48 * s;
    const h = 16 * s;
    out.push({ x: d.x * TILE - w / 2, y: d.y * TILE - h - 2, w, h });
  }
  return out;
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function pointInAnyRect(x: number, y: number, rects: Rect[]): boolean {
  for (const r of rects) if (pointInRect(x, y, r)) return true;
  return false;
}

/** Liang–Barsky segment/rectangle intersection. */
export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: Rect,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, x1 - r.x],
    [dx, r.x + r.w - x1],
    [-dy, y1 - r.y],
    [dy, r.y + r.h - y1],
  ] as [number, number][]) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return t0 <= t1;
}

/**
 * True when a guard/camera at (x1,y1) has an unobstructed view of (x2,y2).
 * Checks walls + tall furniture + closed doors. A sensor sitting inside its own
 * furniture footprint is allowed to see out (prevents self-occlusion).
 */
export function visionClear(
  fi: FloorIndex,
  floors: BuiltFloor[],
  vision: VisionFloor,
  doorRects: Rect[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const floor = floors[fi];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / 4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor((x1 + dx * t) / TILE);
    const ty = Math.floor((y1 + dy * t) / TILE);
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return false;
    if (floor.cells[ty][tx].solid) return false;
  }
  const all = vision.staticOccluders.concat(doorRects);
  for (const r of all) {
    if (pointInRect(x1, y1, r)) continue; // sensor is on/behind its own furniture
    if (pointInRect(x2, y2, r)) return false;
    if (segmentIntersectsRect(x1, y1, x2, y2, r)) return false;
  }
  return true;
}

/** Occluders that do not contain the ray origin (for drawing vision cones). */
export function occludersFrom(originX: number, originY: number, rects: Rect[]): Rect[] {
  return rects.filter((r) => !pointInRect(originX, originY, r));
}

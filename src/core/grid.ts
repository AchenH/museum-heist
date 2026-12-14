import type { BuiltFloor, FloorIndex, GridCell, Rect } from './types';
import { COLS, ROWS, WORLD } from '../data/museum';

export function inBounds(tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS;
}

export function buildFloor(fi: FloorIndex): BuiltFloor {
  const spec = WORLD.floors[fi];
  const cells: GridCell[][] = [];
  for (let y = 0; y < ROWS; y++) {
    const row: GridCell[] = [];
    for (let x = 0; x < COLS; x++) row.push({ solid: true });
    cells.push(row);
  }
  const carve = (a: Rect & { theme: GridCell['theme']; roomId: string; kind: GridCell['kind'] }) => {
    for (let y = a.y; y < a.y + a.h; y++) {
      for (let x = a.x; x < a.x + a.w; x++) {
        if (!inBounds(x, y)) continue;
        cells[y][x] = { solid: false, theme: a.theme, roomId: a.roomId, kind: a.kind };
      }
    }
  };
  for (const a of spec.areas) carve(a);
  for (const a of spec.openings) carve(a);
  return { spec, cells };
}

export function buildFloors(): BuiltFloor[] {
  return WORLD.floors.map((_, i) => buildFloor(i as FloorIndex));
}

export function cellAt(f: BuiltFloor, tx: number, ty: number): GridCell | null {
  if (!inBounds(tx, ty)) return null;
  return f.cells[ty][tx];
}

export function isFloor(f: BuiltFloor, tx: number, ty: number): boolean {
  const c = cellAt(f, tx, ty);
  return !!c && !c.solid;
}

export function tilePropTheme(c: GridCell | undefined): GridCell['theme'] {
  return c?.theme ?? 'public';
}

/** 4-neighbour BFS through floor cells. Coordinates are tile indices. */
export function bfsPath(f: BuiltFloor, sx: number, sy: number, tx: number, ty: number): { x: number; y: number }[] {
  if (!isFloor(f, sx, sy) || !isFloor(f, tx, ty)) return [];
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const W = COLS;
  const total = COLS * ROWS;
  const prev = new Int32Array(total).fill(-1);
  const q: number[] = [sy * W + sx];
  prev[sy * W + sx] = sy * W + sx;
  let head = 0;
  let found = false;
  while (head < q.length) {
    const cur = q[head++];
    const cy = Math.floor(cur / W);
    const cx = cur - cy * W;
    if (cx === tx && cy === ty) {
      found = true;
      break;
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = ny * W + nx;
      if (prev[ni] !== -1) continue;
      if (!isFloor(f, nx, ny)) continue;
      prev[ni] = cur;
      q.push(ni);
    }
  }
  if (!found) return [];
  const out: { x: number; y: number }[] = [];
  let cur = ty * W + tx;
  const start = sy * W + sx;
  let guard = 0;
  while (guard++ < total + 5) {
    const cy = Math.floor(cur / W);
    const cx = cur - cy * W;
    out.push({ x: cx, y: cy });
    if (cur === start) break;
    cur = prev[cur];
    if (cur === -1) return [];
  }
  out.reverse();
  return out;
}

/** Nearest floor tile to a (tile-unit) float coordinate. */
export function nearestFloorTile(f: BuiltFloor, fx: number, fy: number, maxR = 4): { x: number; y: number } | null {
  const tx = Math.floor(fx);
  const ty = Math.floor(fy);
  if (isFloor(f, tx, ty)) return { x: tx, y: ty };
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        if (isFloor(f, tx + dx, ty + dy)) return { x: tx + dx, y: ty + dy };
      }
    }
  }
  return null;
}

export interface PatrolRoute {
  name: string;
  speed: number;
  /** tile centres as world pixels, closed loop */
  points: { x: number; y: number }[];
  cumulative: number[];
  length: number;
}

/** Build a closed patrol polyline following BFS tile paths. */
export function buildPatrolRoute(f: BuiltFloor, patrol: { name: string; points: [number, number][]; speed?: number }): PatrolRoute | null {
  const pts: { x: number; y: number }[] = [];
  const way = patrol.points.map(([x, y]) => nearestFloorTile(f, x, y));
  if (way.some((w) => !w)) return null;
  const tiles = way as { x: number; y: number }[];
  for (let i = 0; i < tiles.length; i++) {
    const a = tiles[i];
    const b = tiles[(i + 1) % tiles.length];
    const seg = bfsPath(f, a.x, a.y, b.x, b.y);
    if (!seg.length) return null;
    for (let k = 0; k < seg.length - 1; k++) {
      // add tile centres; skip the final shared tile of each segment
      pts.push({ x: seg[k].x * 32 + 16, y: seg[k].y * 32 + 16 });
    }
  }
  if (!pts.length) return null;
  pts.push({ ...pts[0] });
  const cum: number[] = [0];
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cum.push(len);
  }
  if (len < 1) return null;
  return { name: patrol.name, speed: patrol.speed ?? 60, points: pts, cumulative: cum, length: len };
}

/** Return a point at a distance along the closed route. */
export function routePoint(route: PatrolRoute, dist: number): { x: number; y: number; angle: number } {
  let d = ((dist % route.length) + route.length) % route.length;
  for (let i = 1; i < route.points.length; i++) {
    if (d <= route.cumulative[i]) {
      const a = route.points[i - 1];
      const b = route.points[i];
      const segLen = route.cumulative[i] - route.cumulative[i - 1] || 1;
      const t = (d - route.cumulative[i - 1]) / segLen;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
  }
  const last = route.points[route.points.length - 1];
  return { x: last.x, y: last.y, angle: 0 };
}

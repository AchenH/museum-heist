import { WORLD, COLS, ROWS, TILE } from '../data/museum';
import { buildColliders, pointBlocked } from './collision';
import type { BuiltFloor, FloorIndex } from './types';

export interface NavFloor {
  /** static obstacles: walls, vents, furniture base colliders */
  blocked: boolean[][];
  /** tiles blocked by each door while it is closed */
  doorTiles: Map<string, Set<number>>;
}

const NAV_RADIUS = 10;

export function buildNavFloors(floors: BuiltFloor[]): NavFloor[] {
  return floors.map((floor, fi) => {
    const colliders = buildColliders(fi as FloorIndex);
    const rects = colliders.props.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h }));
    const blocked: boolean[][] = [];
    for (let y = 0; y < ROWS; y++) {
      const row: boolean[] = [];
      for (let x = 0; x < COLS; x++) {
        const c = floor.cells[y][x];
        if (c.solid || c.kind === 'duct' || c.theme === 'vent') {
          row.push(true);
          continue;
        }
        // guard-sized circle at the tile centre vs. static prop/stairs rects
        row.push(pointBlocked(floor, x * TILE + 16, y * TILE + 16, NAV_RADIUS, rects, COLS, ROWS));
      }
      blocked.push(row);
    }

    const doorTiles = new Map<string, Set<number>>();
    for (const d of colliders.doors) {
      const set = new Set<number>();
      const rect = { x: d.x, y: d.y, w: d.w, h: d.h };
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const c = floor.cells[y][x];
          if (c.solid) continue;
          const hit = pointBlocked(floor, x * TILE + 16, y * TILE + 16, NAV_RADIUS, [rect], COLS, ROWS);
          if (hit) set.add(y * COLS + x);
        }
      }
      doorTiles.set(d.door.id, set);
    }
    return { blocked, doorTiles };
  });
}

function passable(
  fi: FloorIndex,
  nav: NavFloor,
  floors: BuiltFloor[],
  x: number,
  y: number,
  doorOpen: Record<string, boolean>,
): boolean {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
  if (nav.blocked[y][x]) return false;
  const floor = floors[fi];
  for (const d of WORLD.floors[fi].doors) {
    if (doorOpen[`${fi}:${d.id}`]) continue;
    if (nav.doorTiles.get(d.id)?.has(y * COLS + x)) return false;
  }
  return !floor.cells[y][x].solid;
}

function nearestPassable(
  fi: FloorIndex,
  nav: NavFloor,
  floors: BuiltFloor[],
  tx: number,
  ty: number,
  doorOpen: Record<string, boolean>,
  maxR = 8,
): { x: number; y: number } | null {
  if (passable(fi, nav, floors, tx, ty, doorOpen)) return { x: tx, y: ty };
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = tx + dx;
        const ny = ty + dy;
        if (passable(fi, nav, floors, nx, ny, doorOpen)) return { x: nx, y: ny };
      }
    }
  }
  return null;
}

/** BFS for guards: avoids walls, vents, prop bases and closed doors. Returns world-pixel tile centres. */
export function findGuardPath(
  fi: FloorIndex,
  floors: BuiltFloor[],
  navs: NavFloor[],
  fromWorldX: number,
  fromWorldY: number,
  toWorldX: number,
  toWorldY: number,
  doorOpen: Record<string, boolean>,
): { x: number; y: number }[] {
  const nav = navs[fi];
  const stx = Math.floor(fromWorldX / TILE);
  const sty = Math.floor(fromWorldY / TILE);
  const ttx = Math.floor(toWorldX / TILE);
  const tty = Math.floor(toWorldY / TILE);
  const s = nearestPassable(fi, nav, floors, stx, sty, doorOpen);
  const t = nearestPassable(fi, nav, floors, ttx, tty, doorOpen);
  if (!s || !t) return [];
  const start = s.y * COLS + s.x;
  const goal = t.y * COLS + t.x;
  if (start === goal) return [];
  const total = COLS * ROWS;
  const prev = new Int32Array(total).fill(-1);
  const q: number[] = [start];
  prev[start] = start;
  let head = 0;
  let found = false;
  while (head < q.length) {
    const cur = q[head++];
    if (cur === goal) {
      found = true;
      break;
    }
    const cy = Math.floor(cur / COLS);
    const cx = cur - cy * COLS;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!passable(fi, nav, floors, nx, ny, doorOpen)) continue;
      const ni = ny * COLS + nx;
      if (prev[ni] !== -1) continue;
      prev[ni] = cur;
      q.push(ni);
    }
  }
  if (!found) return [];
  const out: { x: number; y: number }[] = [];
  let cur = goal;
  let guard = 0;
  while (cur !== start && guard++ < total) {
    const cy = Math.floor(cur / COLS);
    const cx = cur - cy * COLS;
    out.push({ x: cx * TILE + 16, y: cy * TILE + 16 });
    cur = prev[cur];
    if (cur === -1) return [];
  }
  out.reverse();
  return out;
}

/** Nearest passable tile centre to a world position (used for path end cleanup). */
export function nearestGuardPoint(
  fi: FloorIndex,
  floors: BuiltFloor[],
  navs: NavFloor[],
  wx: number,
  wy: number,
  doorOpen: Record<string, boolean>,
): { x: number; y: number } | null {
  const t = nearestPassable(
    fi,
    navs[fi],
    floors,
    Math.floor(wx / TILE),
    Math.floor(wy / TILE),
    doorOpen,
  );
  return t ? { x: t.x * TILE + 16, y: t.y * TILE + 16 } : null;
}

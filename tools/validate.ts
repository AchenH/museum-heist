import { WORLD, COLS, ROWS, TILE } from '../src/data/museum';
import { buildFloors, isFloor, nearestFloorTile, buildPatrolRoute } from '../src/core/grid';
import { propCollider, pointBlocked, MARKER_RADIUS } from '../src/core/collision';

const floors = buildFloors();
let errors = 0;
const warn = (msg: string): void => {
  errors++;
  console.error('✗ ' + msg);
};
const clearFolded = (fi: 0 | 1, wx: number, wy: number): boolean => {
  const spec = WORLD.floors[fi];
  const rects = spec.props.map(propCollider).filter((r): r is NonNullable<typeof r> => !!r);
  const r = 6.5;
  return !pointBlocked(floors[fi], wx, wy, r, rects, COLS, ROWS);
};
void MARKER_RADIUS;
void TILE;

for (const f of floors) {
  const spec = f.spec;
  console.log(`\n== ${spec.shortName} ${spec.tabName} ==`);

  // flood fill walkable area
  const seen = new Set<number>();
  let first: [number, number] | null = null;
  let total = 0;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (f.cells[y][x].solid) continue;
      total++;
      if (!first) first = [x, y];
    }
  }
  const comps: { x: number; y: number; size: number }[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (f.cells[y][x].solid || seen.has(y * COLS + x)) continue;
      const q: [number, number][] = [[x, y]];
      seen.add(y * COLS + x);
      let count = 0;
      let h = 0;
      while (h < q.length) {
        const [cx, cy] = q[h++];
        count++;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
          const id = ny * COLS + nx;
          if (seen.has(id) || f.cells[ny][nx].solid) continue;
          seen.add(id);
          q.push([nx, ny]);
        }
      }
      comps.push({ x, y, size: count });
    }
  }
  console.log(`floor tiles: ${total}, separate components: ${comps.length}`);
  if (comps.length > 1) warn(`disconnected floor components: ${JSON.stringify(comps)}`);

  // patches by roomId size
  const byRoom = new Map<string, number>();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const c = f.cells[y][x];
      if (!c.solid && c.roomId) byRoom.set(c.roomId, (byRoom.get(c.roomId) ?? 0) + 1);
    }
  }
  console.log('rooms:', [...byRoom.entries()].map(([k, v]) => `${k}:${v}`).join(' '));

  // artifacts on floor
  for (const a of spec.artifacts) {
    const t = nearestFloorTile(f, a.x, a.y);
    if (!t) warn(`artifact ${a.name} not near floor at ${a.x},${a.y}`);
    console.log(`artifact ${a.name} ${a.value} @ ${a.x},${a.y} tile=${t?.x},${t?.y}`);
  }

  // doors
  for (const d of spec.doors) {
    const tx = Math.floor(d.x);
    const ty = Math.floor(d.y);
    const ok = isFloor(f, tx, ty);
    console.log(`door ${d.id} @ ${d.x},${d.y} tileFloor=${ok}`);
    if (!ok) warn(`door ${d.id} is not over a floor tile`);
  }

  // cameras / hide spots / pickups on floor
  for (const c of spec.cameras) {
    if (!isFloor(f, Math.floor(c.x), Math.floor(c.y))) warn(`camera off floor @ ${c.x},${c.y}`);
  }
  for (const hs of spec.hideSpots) {
    if (!nearestFloorTile(f, hs.x, hs.y, 2)) warn(`hide spot ${hs.label} not near floor @ ${hs.x},${hs.y}`);
  }
  for (const p of spec.pickups) {
    if (!nearestFloorTile(f, p.x, p.y, 2)) warn(`pickup ${p.label} not near floor @ ${p.x},${p.y}`);
  }

  // ventilation openings should be reachable in folded form (radius 6.5)
  for (const a of spec.openings) {
    if (a.theme !== 'vent') continue;
    for (let y = a.y; y < a.y + a.h; y++) {
      for (let x = a.x; x < a.x + a.w; x++) {
        if (!clearFolded(spec.index, x * TILE + TILE / 2, y * TILE + TILE / 2)) {
          warn(`${spec.shortName} vent opening tile ${x},${y} is blocked for folded robot`);
        }
      }
    }
  }

  // stairs
  if (!nearestFloorTile(f, spec.stairs.x, spec.stairs.y, 2)) warn(`stairs not on floor`);

  // patrols
  for (const p of spec.patrols) {
    const route = buildPatrolRoute(f, p);
    if (!route) {
      warn(`patrol route unreachable: ${p.name}`);
    } else {
      console.log(`patrol ${p.name}: ${route.points.length} pts, length ${Math.round(route.length)}px`);
    }
  }

  // props: warnings only for anchors far from floor
  let offFloor = 0;
  for (const p of spec.props) {
    if (p.wall) continue;
    const t = nearestFloorTile(f, p.x, p.y, 2);
    if (!t) {
      offFloor++;
      warn(`prop ${p.id} off floor @ ${p.x},${p.y}`);
    }
  }
  console.log(`props: ${spec.props.length} (floor-off: ${offFloor})`);

  // doors + static props overlap check with stair landing
  const colliders = spec.props.map(propCollider).filter(Boolean);
  console.log(`rough prop colliders: ${colliders.length}`);
}

// things worth checking globally
const totalArtifacts = WORLD.floors.reduce((n, f) => n + f.artifacts.length, 0);
const totalValue = WORLD.floors.reduce((n, f) => n + f.artifacts.reduce((m, a) => m + a.value, 0), 0);
console.log(`\nartifacts: ${totalArtifacts}, total value: ${totalValue}`);

if (errors) {
  console.error(`\n${errors} issue(s) found`);
  process.exit(1);
} else {
  console.log('\nAll structural checks passed.');
}
void TILE;

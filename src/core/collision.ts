import type { BuiltFloor, DoorSpec, PropSpec, Rect } from './types';
import { WORLD } from '../data/museum';
import propsMetaRaw from '../data/props_meta.json';

export interface PropMeta {
  name: string;
  w: number;
  h: number;
}

export const PROP_META = propsMetaRaw as Record<string, PropMeta>;

export interface StaticCollider {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'prop' | 'stairs' | 'door';
  id?: string;
}

export const MARKER_RADIUS = 7.5;

/** collider for one prop, in world pixels */
export function propCollider(p: PropSpec): Rect | null {
  if (p.wall || p.solid === false) return null;
  const m = PROP_META[p.id];
  if (!m) return null;
  const s = p.scale ?? 1;
  const cw = Math.max(14, m.w * 0.7 * s);
  const ch = Math.max(10, Math.min(26, m.h * 0.22) * s);
  const ax = p.x * 32;
  const ay = p.y * 32;
  return { x: ax - cw / 2, y: ay - ch - 2, w: cw, h: ch };
}

export function doorRect(d: DoorSpec): Rect {
  const s = d.scale ?? 1;
  const w = 48 * s;
  const h = 16 * s;
  return { x: d.x * 32 - w / 2, y: d.y * 32 - h - 2, w, h };
}

export function buildColliders(fi: 0 | 1): { props: StaticCollider[]; doors: (StaticCollider & { door: DoorSpec })[] } {
  const floor = WORLD.floors[fi];
  const props: StaticCollider[] = [];
  for (const p of floor.props) {
    const r = propCollider(p);
    if (r) props.push({ ...r, kind: 'prop', id: p.id });
  }
  const st = floor.stairs;
  props.push({ x: st.x * 32 - 26, y: st.y * 32 - 30, w: 52, h: 28, kind: 'stairs' });
  const doors = floor.doors.map((d) => ({ ...doorRect(d), kind: 'door' as const, id: d.id, door: d }));
  return { props, doors };
}

/** circle vs grid + rects */
export function pointBlocked(
  floor: BuiltFloor,
  x: number,
  y: number,
  r: number,
  rects: Rect[],
  cols: number,
  rows: number,
): boolean {
  // grid
  const minTx = Math.floor((x - r) / 32);
  const maxTx = Math.floor((x + r) / 32);
  const minTy = Math.floor((y - r) / 32);
  const maxTy = Math.floor((y + r) / 32);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const solid = tx < 0 || ty < 0 || tx >= cols || ty >= rows || floor.cells[ty][tx].solid;
      if (!solid) continue;
      const rx = tx * 32;
      const ry = ty * 32;
      const px = Math.max(rx, Math.min(x, rx + 32));
      const py = Math.max(ry, Math.min(y, ry + 32));
      const dx = x - px;
      const dy = y - py;
      if (dx * dx + dy * dy < r * r - 0.01) return true;
    }
  }
  // props / doors
  for (const rc of rects) {
    const px = Math.max(rc.x, Math.min(x, rc.x + rc.w));
    const py = Math.max(rc.y, Math.min(y, rc.y + rc.h));
    const dx = x - px;
    const dy = y - py;
    if (dx * dx + dy * dy < r * r - 0.01) return true;
  }
  return false;
}

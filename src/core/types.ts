export type Theme = 'public' | 'ancient' | 'clock' | 'gallery' | 'astro' | 'service' | 'vent';
export type FloorIndex = 0 | 1;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AreaSpec extends Rect {
  theme: Theme;
  roomId: string;
  kind: 'room' | 'corridor' | 'duct' | 'opening';
}

export interface ZoneInfo {
  name: string;
  desc: string;
  theme: Theme;
}

export interface PropSpec {
  /** atlas cell id such as p02_01 */
  id: string;
  /** anchor (bottom-center of the 96px cell) in tile units */
  x: number;
  y: number;
  scale?: number;
  flip?: boolean;
  /** override automatic collider */
  solid?: boolean;
  alpha?: number;
  /** draw over the north wall face, no collider */
  wall?: boolean;
}

export interface DoorSpec {
  id: string;
  /** anchor in tile units */
  x: number;
  y: number;
  kind: 'key' | 'pick';
  open: boolean;
  scale?: number;
}

export interface StairsSpec {
  x: number;
  y: number;
}

export interface CameraSpec {
  /** center in tile units */
  x: number;
  y: number;
  /** facing angle in radians (0 = east, PI/2 = south) */
  base: number;
  sweep: number;
  period: number;
  range: number;
  fov: number;
}

export interface LaserSpec {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PatrolSpec {
  name: string;
  points: [number, number][];
  /** visual placeholder speed, px/s */
  speed?: number;
}

export type HideKind = 'locker' | 'curtain' | 'crate' | 'vent' | 'screen' | 'globe' | 'clock' | 'room';

export interface HideSpotSpec {
  x: number;
  y: number;
  kind: HideKind;
  label: string;
}

export type ArtifactItem = 'mask' | 'vase' | 'watch' | 'painting' | 'meteor' | 'crown';

export interface ArtifactSpec {
  item: ArtifactItem;
  name: string;
  value: number;
  /** pedestal anchor in tile units (also the artifact base) */
  x: number;
  y: number;
  /** vertical offset from anchor to the artifact icon center, px */
  iconLift?: number;
  iconScale?: number;
}

export type PickupKind = 'keycard' | 'camSwitch' | 'irSwitch';

export interface PickupSpec {
  x: number;
  y: number;
  kind: PickupKind;
  label: string;
}

export interface LightSpec {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  flicker?: number;
}

export interface RectDecalSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  border?: string;
  inner?: string;
  kind?: 'runner' | 'plain';
}

export interface CircleDecalSpec {
  cx: number;
  cy: number;
  r: number;
  fill: string;
  border?: string;
  inner?: string;
}

export interface ZoneLabelSpec {
  x: number;
  y: number;
  label: string;
  sub?: string;
  small?: boolean;
  align?: 'left' | 'center';
}

export interface FloorSpec {
  index: FloorIndex;
  tabName: string;
  shortName: string;
  areas: AreaSpec[];
  openings: AreaSpec[];
  props: PropSpec[];
  doors: DoorSpec[];
  stairs: StairsSpec;
  cameras: CameraSpec[];
  lasers: LaserSpec[];
  patrols: PatrolSpec[];
  artifacts: ArtifactSpec[];
  hideSpots: HideSpotSpec[];
  pickups: PickupSpec[];
  lights: LightSpec[];
  rectDecals: RectDecalSpec[];
  circleDecals: CircleDecalSpec[];
  labels: ZoneLabelSpec[];
  start: { x: number; y: number };
}

export interface WorldSpec {
  tile: number;
  cols: number;
  rows: number;
  floors: FloorSpec[];
  zones: Record<string, ZoneInfo>;
}

/** runtime (built) grid */
export interface GridCell {
  solid: boolean;
  theme?: Theme;
  roomId?: string;
  kind?: AreaSpec['kind'];
}

export interface BuiltFloor {
  spec: FloorSpec;
  cells: GridCell[][];
}

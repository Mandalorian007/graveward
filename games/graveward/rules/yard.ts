/**
 * C17: the yard's fixed layout, shared by rules (collision) and art (drawing). PM-owned; propose
 * changes. Metres, world XZ, the hero starts at the origin. The fence is a circle.
 */
export const ARENA_RADIUS = 30;

export interface YardObstacle {
  kind: 'crypt' | 'tree' | 'monument' | 'brazier';
  x: number;
  z: number;
  /** Collision radius. */
  r: number;
  /** Facing in radians (art only). */
  yaw: number;
}

/** Solid things the dead and the hero walk around. Headstones are decoration (art) and not solid. */
export const YARD_OBSTACLES: readonly YardObstacle[] = [
  { kind: 'crypt', x: 0, z: -16, r: 4, yaw: 0 },
  { kind: 'tree', x: -14, z: -6, r: 1.2, yaw: 0.4 },
  { kind: 'tree', x: 17, z: 9, r: 1.2, yaw: 2.1 },
  { kind: 'tree', x: -9, z: 18, r: 1.2, yaw: 4.0 },
  { kind: 'monument', x: 11, z: -8, r: 1.6, yaw: 0.8 },
  { kind: 'monument', x: -18, z: 10, r: 1.6, yaw: 5.2 },
  { kind: 'brazier', x: 5, z: -12, r: 0.6, yaw: 0 },
  { kind: 'brazier', x: -5, z: -12, r: 0.6, yaw: 0 },
  { kind: 'brazier', x: 20, z: -4, r: 0.6, yaw: 0 },
  { kind: 'brazier', x: -21, z: -2, r: 0.6, yaw: 0 },
  { kind: 'brazier', x: 6, z: 21, r: 0.6, yaw: 0 },
];

/** Shared game constants */

export const W = 640;
export const H = 640;
export const TS = 40; // tile size
export const COLS = 16;
export const ROWS = 16;
export const TANK_SIZE = 34;
export const BULLET_SIZE = 6;
export const OFFSET = (TS - TANK_SIZE) / 2;

/** Fixed simulation rate (independent of display refresh) */
export const TICK_MS = 1000 / 60;
export const TICK_HZ = 60;

/** Tile types */
export const T = {
  EMPTY: 0,
  BRICK: 1,
  STEEL: 2,
  WATER: 3,
  TREE: 4,
  ICE: 5,
  BASE: 6,
  BASE_DEAD: 7,
};

/** Default player spawn grid positions (co-op) */
export const PLAYER_SPAWNS = [
  { gx: 4, gy: 14, dir: 0, color: '#ffd86b' },
  { gx: 11, gy: 14, dir: 0, color: '#6dd47e' },
  { gx: 2, gy: 14, dir: 0, color: '#7fb3ff' },
  { gx: 13, gy: 14, dir: 0, color: '#ff7a4d' },
];

export const ENEMY_SPAWNS = [
  [0, 0],
  [7, 0],
  [14, 0],
];

export const POWERUP_TYPES = ['star', 'shield', 'bomb', 'life', 'freeze'];

export const ENEMY_SCORE = {
  normal: 100,
  fast: 200,
  armor: 300,
  heavy: 400,
};

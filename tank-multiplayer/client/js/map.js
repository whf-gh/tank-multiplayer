import { COLS, ROWS, T } from './constants.js';
import { createRng } from './rng.js';

function checkConnectivity(map) {
  const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const queue = [[14, 4]];
  visited[14][4] = true;
  let reachableTop = false;
  let count = 0;

  const dirs = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];
  while (queue.length > 0) {
    const [r, c] = queue.shift();
    count++;
    if (r <= 2) reachableTop = true;

    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !visited[nr][nc]) {
        const t = map[nr][nc];
        if (t === T.EMPTY || t === T.TREE || t === T.ICE) {
          visited[nr][nc] = true;
          queue.push([nr, nc]);
        }
      }
    }
  }
  return reachableTop || count > 80;
}

/**
 * Generate a map from a numeric seed (deterministic).
 * @param {number} seed
 * @returns {number[][]}
 */
export function generateRandomMap(seed = 1) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const rng = createRng((seed + attempt * 9973) >>> 0);
    const map = Array.from({ length: ROWS }, () => Array(COLS).fill(T.EMPTY));

    // Base + protective brick
    map[14][7] = T.BASE;
    map[14][8] = T.BASE;
    for (let c = 6; c <= 9; c++) map[13][c] = T.BRICK;
    map[14][6] = T.BRICK;
    map[14][9] = T.BRICK;
    map[15][7] = T.EMPTY;
    map[15][8] = T.EMPTY;

    // Clear player spawn lanes (bottom row area)
    for (let r = 13; r <= 15; r++) {
      for (let c = 2; c <= 13; c++) {
        if (map[r][c] !== T.BASE) map[r][c] = T.EMPTY;
      }
    }
    // Restore base protection after lane clear
    map[14][7] = T.BASE;
    map[14][8] = T.BASE;
    for (let c = 6; c <= 9; c++) map[13][c] = T.BRICK;
    map[14][6] = T.BRICK;
    map[14][9] = T.BRICK;

    const enemySpots = [
      [0, 0],
      [0, 7],
      [0, 14],
    ];
    for (const [er, ec] of enemySpots) {
      for (let r = 0; r <= 1; r++) {
        for (let c = ec - 1; c <= ec + 1; c++) {
          if (c >= 0 && c < COLS) map[r][c] = T.EMPTY;
        }
      }
    }

    // 2x2 blocks
    for (let br = 0; br < 8; br++) {
      for (let bc = 0; bc < 8; bc++) {
        if (br >= 6 || br === 0) continue;
        const rand = rng();
        let blockType = T.EMPTY;
        if (rand < 0.45) blockType = T.BRICK;
        else if (rand < 0.55) blockType = T.STEEL;
        else if (rand < 0.65) blockType = T.WATER;
        else if (rand < 0.75) blockType = T.TREE;
        else if (rand < 0.8) blockType = T.ICE;

        for (let r = br * 2; r < br * 2 + 2; r++) {
          for (let c = bc * 2; c < bc * 2 + 2; c++) {
            if (br === 3 && rng() < 0.7) map[r][c] = T.EMPTY;
            else map[r][c] = blockType;
          }
        }
      }
    }

    // Random carve
    for (let i = 0; i < 20; i++) {
      const r = 2 + Math.floor(rng() * 10);
      const c = Math.floor(rng() * 16);
      if (map[r][c] !== T.BASE) {
        map[r][c] = rng() < 0.5 ? T.EMPTY : T.BRICK;
      }
    }

    if (checkConnectivity(map)) return map;
  }
  return Array.from({ length: ROWS }, () => Array(COLS).fill(T.EMPTY));
}

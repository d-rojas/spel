// Ren logik för "Horror candy house" (ingen DOM): sedd uppifrån, monster jagar spelaren.

export const MAP = [
  '#################',
  '#...#.......#...#',
  '#...#.......#...#',
  '#...............#',
  '###.#########.###',
  '#...............#',
  '#.##.#.....#.##.#',
  '#.#..#.....#..#.#',
  '#.##.#######.##.#',
  '#...............#',
  '#..#.........#..#',
  '#..#.........#..#',
  '#################',
];
export const COLS = MAP[0].length;
export const ROWS = MAP.length;

export const PLAYER_SPEED = 3.8; // rutor per sekund
const PLAYER_R = 0.28;
const EAT_DIST = 0.55;
const GRACE = 2.5; // sekunder innan monstren börjar röra sig
const SPAWN_EVERY = 12;
const MAX_MONSTERS = 4;
const CANDY_COUNT = 6;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export const isWall = (w, tx, ty) => tx < 0 || ty < 0 || tx >= w.cols || ty >= w.rows || w.grid[ty][tx] === '#';

export function monsterSpeed(w) {
  return 1.9 + Math.min(1.4, w.time * 0.02);
}

// Avstånd (i rutor, via gångbara rutor) från en ruta till alla andra; -1 = onåbar.
export function distanceMap(w, fromX, fromY) {
  const dist = new Int32Array(w.cols * w.rows).fill(-1);
  const queue = [[fromX, fromY]];
  dist[fromY * w.cols + fromX] = 0;
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (isWall(w, nx, ny) || dist[ny * w.cols + nx] !== -1) continue;
      dist[ny * w.cols + nx] = dist[y * w.cols + x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

export function createWorld(rng = Math.random) {
  const grid = MAP.map((row) => [...row]);
  const floor = [];
  grid.forEach((row, y) => row.forEach((c, x) => c !== '#' && floor.push([x, y])));
  const w = {
    rng, cols: COLS, rows: ROWS, grid, floor,
    player: { x: 8.5, y: 5.5, r: PLAYER_R, fx: 0, fy: 1 },
    monsters: [], candies: [],
    time: 0, collected: 0, over: false, grace: GRACE, nextSpawn: SPAWN_EVERY, dist: null,
  };
  w.dist = distanceMap(w, 8, 5);
  addMonster(w, 9);
  while (w.candies.length < CANDY_COUNT) addCandy(w, 3);
  return w;
}

const tileDist = (w, x, y) => w.dist[y * w.cols + x];

function pickFloor(w, minDist) {
  let options = w.floor.filter(([x, y]) => tileDist(w, x, y) >= minDist);
  if (!options.length) {
    const far = Math.max(...w.floor.map(([x, y]) => tileDist(w, x, y)));
    options = w.floor.filter(([x, y]) => tileDist(w, x, y) === far);
  }
  return options[Math.floor(w.rng() * options.length)];
}

export function addMonster(w, minDist = 8) {
  const [tx, ty] = pickFloor(w, minDist);
  w.monsters.push({ x: tx + 0.5, y: ty + 0.5, speedMul: 0.9 + w.rng() * 0.2, hue: Math.floor(w.rng() * 3) });
}

export function addCandy(w, minDist = 3) {
  const taken = new Set(w.candies.map((c) => `${c.x},${c.y}`));
  for (let tries = 0; tries < 50; tries++) {
    const [tx, ty] = pickFloor(w, minDist);
    if (!taken.has(`${tx},${ty}`)) {
      w.candies.push({ x: tx, y: ty, kind: Math.floor(w.rng() * 5) });
      return;
    }
  }
}

function blocked(w, x, y, r) {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (isWall(w, tx, ty)) return true;
    }
  }
  return false;
}

function movePlayer(w, dx, dy, dt) {
  const p = w.player;
  if (!dx && !dy) return;
  const len = Math.hypot(dx, dy);
  p.fx = dx / len;
  p.fy = dy / len;
  const step = PLAYER_SPEED * dt;
  const nx = p.x + p.fx * step;
  if (!blocked(w, nx, p.y, p.r)) p.x = nx;
  const ny = p.y + p.fy * step;
  if (!blocked(w, p.x, ny, p.r)) p.y = ny;
}

function moveMonster(w, m, dt) {
  const p = w.player;
  const mx = Math.floor(m.x), my = Math.floor(m.y);
  let tx = p.x, ty = p.y;
  if (mx !== Math.floor(p.x) || my !== Math.floor(p.y)) {
    // Gå mot grannrutan som ligger närmast spelaren.
    let best = Infinity;
    for (const [dx, dy] of DIRS) {
      const nx = mx + dx, ny = my + dy;
      if (isWall(w, nx, ny)) continue;
      const d = tileDist(w, nx, ny);
      if (d !== -1 && d < best) { best = d; tx = nx + 0.5; ty = ny + 0.5; }
    }
  }
  const dx = tx - m.x, dy = ty - m.y;
  const len = Math.hypot(dx, dy) || 1;
  const step = Math.min(len, monsterSpeed(w) * m.speedMul * dt);
  m.x += (dx / len) * step;
  m.y += (dy / len) * step;
}

// Hur långt ljuset når från (x, y) i riktningen angle (radianer) innan det stoppas av en vägg.
export function rayLength(w, x, y, angle, max) {
  const dx = Math.cos(angle) * 0.05, dy = Math.sin(angle) * 0.05;
  let cx = x, cy = y, d = 0;
  while (d < max) {
    cx += dx; cy += dy; d += 0.05;
    if (isWall(w, Math.floor(cx), Math.floor(cy))) return d - 0.05;
  }
  return max;
}

export function nearestMonsterDistance(w) {
  return Math.min(Infinity, ...w.monsters.map((m) => Math.hypot(m.x - w.player.x, m.y - w.player.y)));
}

// input: { dx, dy } där varje är -1, 0 eller 1. Returnerar händelser som ljud kan lyssna på.
export function step(w, input, dt) {
  const events = [];
  if (w.over) return events;
  w.time += dt;
  movePlayer(w, input.dx, input.dy, dt);
  w.dist = distanceMap(w, Math.floor(w.player.x), Math.floor(w.player.y));

  for (let i = w.candies.length - 1; i >= 0; i--) {
    const c = w.candies[i];
    if (Math.hypot(c.x + 0.5 - w.player.x, c.y + 0.5 - w.player.y) < 0.55) {
      w.candies.splice(i, 1);
      w.collected += 1;
      addCandy(w, 4);
      events.push('candy');
    }
  }

  if (w.grace > 0) w.grace -= dt;
  else {
    w.nextSpawn -= dt;
    if (w.nextSpawn <= 0 && w.monsters.length < MAX_MONSTERS) {
      addMonster(w, 8);
      w.nextSpawn = SPAWN_EVERY;
      events.push('spawn');
    }
    for (const m of w.monsters) moveMonster(w, m, dt);
  }

  if (nearestMonsterDistance(w) < EAT_DIST) {
    w.over = true;
    events.push('eaten');
  }
  return events;
}

// Ren logik för "Horror candy house" (ingen DOM): sedd uppifrån, monster jagar spelaren.

export const COLS = 29;
export const ROWS = 15;

export const PLAYER_SPEED = 3.8; // rutor per sekund
const PLAYER_R = 0.28;
const EAT_DIST = 0.55;
const GRACE = 2.5; // sekunder innan monstren börjar röra sig
const SPAWN_EVERY = 12;
const MAX_MONSTERS = 4;
const CANDY_COUNT = 8;
export const START_AMMO = 10;        // skott man börjar med
export const AMMO_PER_CANDY = 3;     // skott man får av varje godis
export const SHOTS_TO_KILL = 3;      // träffar som krävs för att döda ett monster
const BULLET_SPEED = 14;             // rutor per sekund
const SHOT_COOLDOWN = 0.22;
export const KNOCKBACK = 2;          // rutor som ett träffat monster slängs bakåt
const STUN = 0.12;                   // monstret stannar till en kort stund när det träffas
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

// Slumpar en ny bana: ytterväggar och ett antal väggstycken (streck och block) utspridda i huset.
// Väggstyckena får aldrig röra varandra (minst en ruta emellan), så alla golvrutor hänger ihop.
export function generateMap(rng = Math.random, cols = COLS, rows = ROWS) {
  const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
  const reserved = (x, y) => Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2; // fritt runt startplatsen
  for (let attempt = 0; attempt < 50; attempt++) {
    const g = Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => (x === 0 || y === 0 || x === cols - 1 || y === rows - 1 ? '#' : '.')));
    const fits = (x0, y0, w, h) => {
      for (let y = y0 - 1; y <= y0 + h; y++) {
        for (let x = x0 - 1; x <= x0 + w; x++) {
          if (x < 1 || y < 1 || x > cols - 2 || y > rows - 2) continue; // ytterväggen får man ligga an mot
          if (g[y][x] === '#') return false;
          if (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h && reserved(x, y)) return false;
        }
      }
      return true;
    };
    for (let i = 0; i < 200; i++) {
      const kind = rng();
      let w, h;
      if (kind < 0.4) { w = 2 + Math.floor(rng() * 5); h = 1; }       // vågrätt streck
      else if (kind < 0.8) { w = 1; h = 2 + Math.floor(rng() * 5); }  // lodrätt streck
      else { w = 2; h = 2 + Math.floor(rng() * 2); }                  // block
      const x0 = 1 + Math.floor(rng() * (cols - 1 - w));
      const y0 = 1 + Math.floor(rng() * (rows - 1 - h));
      if (!fits(x0, y0, w, h)) continue;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) g[y][x] = '#';
    }
    const rowsStr = g.map((r) => r.join(''));
    const walls = rowsStr.join('').split('#').length - 1;
    const probe = { cols, rows, grid: g };
    const d = distanceMap(probe, cx, cy);
    const connected = g.every((r, y) => r.every((c, x) => c === '#' || d[y * cols + x] >= 0));
    if (connected && walls / (cols * rows) > 0.2) return rowsStr;
  }
  return Array.from({ length: rows }, (_, y) => (y === 0 || y === rows - 1 ? '#'.repeat(cols) : `#${'.'.repeat(cols - 2)}#`));
}

// opts.grid / opts.start används av tester för en fast bana; annars slumpas en ny bana.
export function createWorld(rng = Math.random, opts = {}) {
  const grid = (opts.grid ?? generateMap(rng)).map((row) => [...row]);
  const cols = grid[0].length, rows = grid.length;
  const start = opts.start ?? { x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
  const floor = [];
  grid.forEach((row, y) => row.forEach((c, x) => c !== '#' && floor.push([x, y])));
  const w = {
    rng, cols, rows, grid, floor,
    player: { x: start.x + 0.5, y: start.y + 0.5, r: PLAYER_R, fx: 0, fy: 1 },
    monsters: [], candies: [], bullets: [], burst: [],
    ammo: START_AMMO, kills: 0, cooldown: 0,
    time: 0, collected: 0, over: false, grace: GRACE, nextSpawn: SPAWN_EVERY, dist: null,
  };
  w.dist = distanceMap(w, start.x, start.y);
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
  w.monsters.push({ x: tx + 0.5, y: ty + 0.5, speedMul: 0.9 + w.rng() * 0.2, hue: Math.floor(w.rng() * 3), hp: SHOTS_TO_KILL, stun: 0, flash: 0 });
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
  if (m.stun > 0) { m.stun -= dt; return; }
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

// Skjuter ett skott i den riktning spelaren tittar. Returnerar händelser: 'shoot' eller 'empty'.
export function shoot(w) {
  if (w.over || w.cooldown > 0) return [];
  w.cooldown = SHOT_COOLDOWN;
  if (w.ammo <= 0) return ['empty'];
  w.ammo -= 1;
  const p = w.player;
  w.bullets.push({ x: p.x + p.fx * 0.3, y: p.y + p.fy * 0.3, vx: p.fx * BULLET_SPEED, vy: p.fy * BULLET_SPEED, life: 1.2 });
  return ['shoot'];
}

// Slänger monstret KNOCKBACK rutor bakåt i skottets riktning; väggar stoppar det.
function knockback(w, m, vx, vy) {
  const len = Math.hypot(vx, vy) || 1;
  const ux = vx / len, uy = vy / len;
  for (let i = 0; i < KNOCKBACK * 10; i++) {
    const nx = m.x + ux * 0.1, ny = m.y + uy * 0.1;
    if (blocked(w, nx, ny, 0.3)) break;
    m.x = nx; m.y = ny;
  }
}

function updateBullets(w, dt, events) {
  for (let i = w.bullets.length - 1; i >= 0; i--) {
    const b = w.bullets[i];
    b.life -= dt;
    let dead = b.life <= 0;
    const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 0.2)); // små delsteg så skott inte hoppar över monster
    for (let k = 0; k < n && !dead; k++) {
      b.x += (b.vx * dt) / n;
      b.y += (b.vy * dt) / n;
      if (isWall(w, Math.floor(b.x), Math.floor(b.y))) { dead = true; break; }
      const m = w.monsters.find((mm) => Math.hypot(mm.x - b.x, mm.y - b.y) < 0.42);
      if (!m) continue;
      dead = true;
      m.hp -= 1; m.stun = STUN; m.flash = 0.15;
      knockback(w, m, b.vx, b.vy);
      events.push('hit');
      if (m.hp <= 0) {
        w.monsters.splice(w.monsters.indexOf(m), 1);
        w.kills += 1;
        w.burst.push({ x: m.x, y: m.y });
        events.push('kill');
      }
    }
    if (dead) w.bullets.splice(i, 1);
  }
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
  w.cooldown = Math.max(0, w.cooldown - dt);
  movePlayer(w, input.dx, input.dy, dt);
  w.dist = distanceMap(w, Math.floor(w.player.x), Math.floor(w.player.y));

  for (let i = w.candies.length - 1; i >= 0; i--) {
    const c = w.candies[i];
    if (Math.hypot(c.x + 0.5 - w.player.x, c.y + 0.5 - w.player.y) < 0.55) {
      w.candies.splice(i, 1);
      w.collected += 1;
      w.ammo += AMMO_PER_CANDY;
      addCandy(w, 4);
      events.push('candy');
    }
  }

  updateBullets(w, dt, events);
  for (const m of w.monsters) if (m.flash > 0) m.flash -= dt;

  if (w.grace > 0) w.grace -= dt;
  else {
    if (!w.monsters.length) w.nextSpawn = Math.min(w.nextSpawn, 3); // ett nytt monster kommer snart om alla är dödade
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

// Ren logik för "Läskiga huset" (ingen DOM): förstapersonsspel där robotar vaknar efter 20 s och jagar spelaren med kniv.
import { generateMap, distanceMap, isWall, rayLength } from './horror.js';

export const FPS_AMMO = 20;       // skott man har
export const ROBOT_COUNT = 6;
export const WAKE_AT = 20;        // sekunder som robotarna står stilla
export const PLAYER_SPEED = 3.2;  // rutor per sekund
export const TURN_SPEED = 2.6;    // radianer per sekund
const PLAYER_R = 0.25;
const ROBOT_SPEED = 2.3;          // grundfart (Mellan); långsammare än spelaren, så man kan fly
// Svårighetsgrader: robotarnas fart (gånger grundfarten) och antal skott.
export const DIFFICULTIES = {
  easy: { label: 'Lätt', speed: 0.7, ammo: 20 },
  medium: { label: 'Mellan', speed: 1, ammo: 20 },
  hard: { label: 'Svårt', speed: 1.2, ammo: 12 }, // snabbaste roboten (+10 %) går fortfarande lite långsammare än spelaren
};
const KILL_DIST = 0.6;            // robot så här nära = man blir nedstucken
const SHOT_COOLDOWN = 0.3;
const HIT_RADIUS = 0.3;           // hur nära siktlinjen en robot måste vara för att träffas
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function createFpsWorld(rng = Math.random, opts = {}) {
  const difficulty = DIFFICULTIES[opts.difficulty] ? opts.difficulty : 'medium';
  const level = DIFFICULTIES[difficulty];
  const grid = (opts.grid ?? generateMap(rng)).map((row) => [...row]);
  const cols = grid[0].length, rows = grid.length;
  const start = opts.start ?? { x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
  const floor = [];
  grid.forEach((row, y) => row.forEach((c, x) => c !== '#' && floor.push([x, y])));
  const w = {
    rng, cols, rows, grid, floor,
    player: { x: start.x + 0.5, y: start.y + 0.5, angle: opts.angle ?? 0, r: PLAYER_R },
    robots: [], puffs: [],
    difficulty, robotSpeed: ROBOT_SPEED * level.speed,
    ammo: level.ammo, kills: 0, cooldown: 0,
    time: 0, awake: false, over: false, won: false,
  };
  const dist = distanceMap(w, start.x, start.y);
  const taken = [];
  const count = opts.robots ?? ROBOT_COUNT;
  for (let tries = 0; w.robots.length < count && tries < 500; tries++) {
    const [tx, ty] = floor[Math.floor(rng() * floor.length)];
    if (dist[ty * cols + tx] < 8) continue;                       // långt från spelaren
    if (taken.some(([x, y]) => Math.abs(x - tx) + Math.abs(y - ty) < 4)) continue; // inte för nära varandra
    taken.push([tx, ty]);
    w.robots.push({ x: tx + 0.5, y: ty + 0.5, alive: true, speedMul: 0.9 + rng() * 0.2, facing: rng() * Math.PI * 2 });
  }
  return w;
}

export const robotsLeft = (w) => w.robots.filter((r) => r.alive).length;

function blocked(w, x, y, r) {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (isWall(w, tx, ty)) return true;
    }
  }
  return false;
}

function movePlayer(w, input, dt) {
  const p = w.player;
  p.angle += (input.turn ?? 0) * TURN_SPEED * dt + (input.look ?? 0);
  const fwd = input.move ?? 0, side = input.strafe ?? 0;
  if (!fwd && !side) return;
  let dx = Math.cos(p.angle) * fwd - Math.sin(p.angle) * side;
  let dy = Math.sin(p.angle) * fwd + Math.cos(p.angle) * side;
  const len = Math.hypot(dx, dy);
  dx = (dx / len) * PLAYER_SPEED * dt;
  dy = (dy / len) * PLAYER_SPEED * dt;
  if (!blocked(w, p.x + dx, p.y, p.r)) p.x += dx;
  if (!blocked(w, p.x, p.y + dy, p.r)) p.y += dy;
}

function moveRobot(w, dist, r, dt) {
  const p = w.player;
  const rx = Math.floor(r.x), ry = Math.floor(r.y);
  let tx = p.x, ty = p.y;
  if (rx !== Math.floor(p.x) || ry !== Math.floor(p.y)) {
    let best = Infinity; // gå mot grannrutan som ligger närmast spelaren
    for (const [dx, dy] of DIRS) {
      const nx = rx + dx, ny = ry + dy;
      if (isWall(w, nx, ny)) continue;
      const d = dist[ny * w.cols + nx];
      if (d !== -1 && d < best) { best = d; tx = nx + 0.5; ty = ny + 0.5; }
    }
  }
  const dx = tx - r.x, dy = ty - r.y;
  const len = Math.hypot(dx, dy) || 1;
  const step = Math.min(len, w.robotSpeed * r.speedMul * dt);
  r.x += (dx / len) * step;
  r.y += (dy / len) * step;
  r.facing = Math.atan2(dy, dx);
}

// input: { turn, move, strafe, look } (turn/move/strafe är -1, 0 eller 1). Returnerar händelser: 'wake', 'eaten'.
export function step(w, input, dt) {
  const events = [];
  if (w.over) return events;
  w.time += dt;
  w.cooldown = Math.max(0, w.cooldown - dt);
  movePlayer(w, input, dt);
  for (const f of w.puffs) f.t += dt;
  w.puffs = w.puffs.filter((f) => f.t < 0.6);

  if (!w.awake && w.time >= WAKE_AT) {
    w.awake = true;
    events.push('wake');
  }
  if (w.awake) {
    const dist = distanceMap(w, Math.floor(w.player.x), Math.floor(w.player.y));
    for (const r of w.robots) if (r.alive) moveRobot(w, dist, r, dt);
    if (w.robots.some((r) => r.alive && Math.hypot(r.x - w.player.x, r.y - w.player.y) < KILL_DIST)) {
      w.over = true;
      events.push('eaten');
    }
  }
  return events;
}

// Skjuter rakt fram. Returnerar händelser: 'shoot' (+ 'kill' om en robot träffades, + 'won' om det var den sista) eller 'empty'.
export function shoot(w) {
  if (w.over || w.cooldown > 0) return [];
  w.cooldown = SHOT_COOLDOWN;
  if (w.ammo <= 0) return ['empty'];
  w.ammo -= 1;
  const p = w.player, cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  const wall = rayLength(w, p.x, p.y, p.angle, 40);
  let target = null, bestF = Infinity;
  for (const r of w.robots) {
    if (!r.alive) continue;
    const dx = r.x - p.x, dy = r.y - p.y;
    const f = dx * cos + dy * sin;              // avstånd framåt
    const side = Math.abs(-dx * sin + dy * cos); // avstånd från siktlinjen
    if (f > 0 && side < HIT_RADIUS && f <= wall + 0.1 && f < bestF) { target = r; bestF = f; }
  }
  const events = ['shoot'];
  if (target) {
    target.alive = false;
    w.kills += 1;
    w.puffs.push({ x: target.x, y: target.y, t: 0 });
    events.push('kill');
    if (!robotsLeft(w)) { w.over = true; w.won = true; events.push('won'); }
  }
  return events;
}

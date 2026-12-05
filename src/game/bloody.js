// Ren logik för "Bloody" (ingen DOM): nattskift på ett övergivet sjukhus.
// Du styr Mara. Jobbet: skanna alla anomalier. Vissa vaknar när de skannas, andra varelser söker upp dig – skjut dem.
import { generateMap, distanceMap, isWall, rayLength } from './horror.js';

export const COLS = 35;
export const ROWS = 21;
export const PLAYER_SPEED = 3.3;      // rutor per sekund
export const PLAYER_R = 0.26;
export const MAG_SIZE = 12;
export const START_RESERVE = 48;
export const RELOAD_TIME = 1.4;
export const ANOMALY_COUNT = 7;
export const SCAN_TIME = 2.2;         // sekunder man måste hålla skannern på en anomali
export const SCAN_RANGE = 2.4;
export const SCAN_CONE = 0.7;         // radianer åt var sida om siktlinjen
export const SHIFT_START = 2 * 60;    // 02:00 (minuter)
export const SHIFT_RATE = 0.5;        // spelminuter per sekund
const SHOT_COOLDOWN = 0.16;
const BULLET_SPEED = 16;
const SPREAD = 0.04;
const MAX_HP = 100;
const GRACE = 6;
const SPAWN_EVERY = 11;
const MAX_STALKERS = 5;
const RUNNER_CHANCE = 0.25;
const ATTACK_DIST = 0.62;
const ATTACK_COOLDOWN = 0.9;
const ATTACK_DAMAGE = 14;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Anomalityper. hostile = väcks till en fientlig varelse när skanningen är klar.
export const ANOMALY_KINDS = {
  corpse:    { label: 'Likpåse som andas', hostile: true },
  mannequin: { label: 'Skyltdocka som vänder sig mot dig', hostile: true },
  bloodwall: { label: 'Vägg som blöder', hostile: false },
  chair:     { label: 'Rullstol som rullar av sig själv', hostile: false },
  clock:     { label: 'Klocka som går baklänges', hostile: false },
  handprints:{ label: 'Blodiga handavtryck inifrån glaset', hostile: false },
  doll:      { label: 'Docka som gråter blod', hostile: false },
  shadow:    { label: 'Skugga utan ägare', hostile: true },
};
const KIND_IDS = Object.keys(ANOMALY_KINDS);

export const isHostileKind = (k) => !!ANOMALY_KINDS[k]?.hostile;

export function createBloodyWorld(rng = Math.random, opts = {}) {
  const grid = (opts.grid ?? generateMap(rng, COLS, ROWS)).map((row) => [...row]);
  const cols = grid[0].length, rows = grid.length;
  const start = opts.start ?? { x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
  const floor = [];
  grid.forEach((row, y) => row.forEach((c, x) => c !== '#' && floor.push([x, y])));
  const w = {
    rng, cols, rows, grid, floor,
    player: { x: start.x + 0.5, y: start.y + 0.5, angle: opts.angle ?? 0, r: PLAYER_R, hp: MAX_HP, moving: false, stride: 0 },
    ammo: MAG_SIZE, reserve: START_RESERVE, reload: 0, cooldown: 0,
    anomalies: [], stalkers: [], pickups: [], bullets: [], splats: [], decals: [],
    scanTarget: null, scanProgress: 0,
    kills: 0, shots: 0, time: 0, grace: GRACE, nextSpawn: SPAWN_EVERY, hurtT: 0,
    over: false, won: false, dist: null,
  };
  w.dist = distanceMap(w, start.x, start.y);
  const count = opts.anomalies ?? ANOMALY_COUNT;
  const kindOrder = [...KIND_IDS];
  for (let i = kindOrder.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [kindOrder[i], kindOrder[j]] = [kindOrder[j], kindOrder[i]]; }
  const taken = [];
  for (let tries = 0; w.anomalies.length < count && tries < 800; tries++) {
    const [tx, ty] = floor[Math.floor(rng() * floor.length)];
    if (w.dist[ty * cols + tx] < 7) continue;
    if (taken.some(([x, y]) => Math.abs(x - tx) + Math.abs(y - ty) < 6)) continue;
    taken.push([tx, ty]);
    const kind = opts.kinds?.[w.anomalies.length] ?? kindOrder[w.anomalies.length % kindOrder.length];
    w.anomalies.push({ id: w.anomalies.length + 1, kind, x: tx + 0.5, y: ty + 0.5, scanned: false, seed: rng() });
  }
  for (let i = 0; i < (opts.ammoBoxes ?? 6); i++) addPickup(w, 'ammo', 4);
  for (let i = 0; i < (opts.medkits ?? 3); i++) addPickup(w, 'medkit', 6);
  return w;
}

export const anomaliesLeft = (w) => w.anomalies.filter((a) => !a.scanned).length;
export const anomaliesScanned = (w) => w.anomalies.filter((a) => a.scanned).length;
export const hostileCount = (w) => w.stalkers.filter((s) => s.hp > 0).length;

// Klockslag på skiftet (02:00 → ...), som text.
export function shiftClock(w) {
  const m = Math.floor(SHIFT_START + w.time * SHIFT_RATE);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function addPickup(w, kind, minDist) {
  for (let tries = 0; tries < 60; tries++) {
    const [tx, ty] = w.floor[Math.floor(w.rng() * w.floor.length)];
    if (w.dist[ty * w.cols + tx] < minDist) continue;
    if (w.pickups.some((p) => p.x === tx + 0.5 && p.y === ty + 0.5)) continue;
    if (w.anomalies.some((a) => Math.floor(a.x) === tx && Math.floor(a.y) === ty)) continue;
    w.pickups.push({ kind, x: tx + 0.5, y: ty + 0.5 });
    return;
  }
}

function blocked(w, x, y, r) {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) if (isWall(w, tx, ty)) return true;
  }
  return false;
}

function movePlayer(w, input, dt) {
  const p = w.player;
  const dx0 = input.dx ?? 0, dy0 = input.dy ?? 0;
  p.moving = !!(dx0 || dy0);
  if (typeof input.aim === 'number') p.angle = input.aim;
  else if (p.moving) p.angle = Math.atan2(dy0, dx0);
  if (!p.moving) return;
  const len = Math.hypot(dx0, dy0);
  const slow = w.scanTarget ? 0.55 : 1; // man går långsammare medan man skannar
  const dx = (dx0 / len) * PLAYER_SPEED * slow * dt, dy = (dy0 / len) * PLAYER_SPEED * slow * dt;
  if (!blocked(w, p.x + dx, p.y, p.r)) p.x += dx;
  if (!blocked(w, p.x, p.y + dy, p.r)) p.y += dy;
  p.stride += Math.hypot(dx, dy) * 3.2;
}

// Närmaste varelse som är i skottlinjen, för "hjälpsikte" på pekskärm: returnerar vinkel eller null.
export function autoAim(w, maxDist = 7) {
  const p = w.player;
  let best = null, bd = maxDist;
  for (const s of w.stalkers) {
    if (s.hp <= 0) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d >= bd) continue;
    const a = Math.atan2(s.y - p.y, s.x - p.x);
    if (rayLength(w, p.x, p.y, a, d) < d - 0.2) continue;
    best = a; bd = d;
  }
  return best;
}

export function startReload(w) {
  if (w.over || w.reload > 0 || w.ammo >= MAG_SIZE || w.reserve <= 0) return [];
  w.reload = RELOAD_TIME;
  return ['reload'];
}

// Skjuter i den riktning Mara tittar. Returnerar 'shoot' / 'empty' / [].
export function shoot(w) {
  if (w.over || w.cooldown > 0 || w.reload > 0) return [];
  w.cooldown = SHOT_COOLDOWN;
  if (w.ammo <= 0) {
    const ev = startReload(w);
    return ev.length ? ev : ['empty'];
  }
  w.ammo -= 1; w.shots += 1;
  const p = w.player;
  const a = p.angle + (w.rng() - 0.5) * 2 * SPREAD;
  w.bullets.push({ x: p.x + Math.cos(p.angle) * 0.4, y: p.y + Math.sin(p.angle) * 0.4, vx: Math.cos(a) * BULLET_SPEED, vy: Math.sin(a) * BULLET_SPEED, life: 1.1 });
  w.flash = 0.07;
  return ['shoot'];
}

// Gör anomalin till en fientlig varelse.
function wake(w, a) {
  const runner = a.kind === 'shadow';
  w.stalkers.push({ x: a.x, y: a.y, hp: runner ? 3 : 5, maxHp: runner ? 3 : 5, runner, from: a.kind, speedMul: 0.95 + w.rng() * 0.1, attackCd: 0.6, stun: 0, flash: 0, facing: 0, phase: w.rng() * 7 });
}

function spawnStalker(w) {
  const dist = w.dist;
  const options = w.floor.filter(([x, y]) => dist[y * w.cols + x] >= 9 && !w.stalkers.some((s) => Math.hypot(s.x - x, s.y - y) < 3));
  if (!options.length) return false;
  const [tx, ty] = options[Math.floor(w.rng() * options.length)];
  const runner = w.rng() < RUNNER_CHANCE;
  w.stalkers.push({ x: tx + 0.5, y: ty + 0.5, hp: runner ? 3 : 5, maxHp: runner ? 3 : 5, runner, from: 'hall', speedMul: 0.9 + w.rng() * 0.2, attackCd: 0.6, stun: 0, flash: 0, facing: 0, phase: w.rng() * 7 });
  return true;
}

export const stalkerSpeed = (w, s) => (s.runner ? 2.9 : 1.7) * (1 + Math.min(0.25, w.time * 0.0015)) * s.speedMul;

function moveStalker(w, s, dt) {
  if (s.stun > 0) { s.stun -= dt; return; }
  const p = w.player;
  const sx = Math.floor(s.x), sy = Math.floor(s.y);
  let tx = p.x, ty = p.y;
  if (sx !== Math.floor(p.x) || sy !== Math.floor(p.y)) {
    let best = Infinity;
    for (const [dx, dy] of DIRS) {
      const nx = sx + dx, ny = sy + dy;
      if (isWall(w, nx, ny)) continue;
      const d = w.dist[ny * w.cols + nx];
      if (d !== -1 && d < best) { best = d; tx = nx + 0.5; ty = ny + 0.5; }
    }
  }
  const dx = tx - s.x, dy = ty - s.y;
  const len = Math.hypot(dx, dy) || 1;
  const step = Math.min(len, stalkerSpeed(w, s) * dt);
  s.x += (dx / len) * step; s.y += (dy / len) * step;
  s.facing = Math.atan2(p.y - s.y, p.x - s.x);
}

function updateBullets(w, dt, events) {
  for (let i = w.bullets.length - 1; i >= 0; i--) {
    const b = w.bullets[i];
    b.life -= dt;
    let dead = b.life <= 0;
    const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 0.15));
    for (let k = 0; k < n && !dead; k++) {
      b.x += (b.vx * dt) / n; b.y += (b.vy * dt) / n;
      if (isWall(w, Math.floor(b.x), Math.floor(b.y))) { dead = true; w.decals.push({ x: b.x, y: b.y, t: 0, kind: 'spark' }); break; }
      const s = w.stalkers.find((ss) => ss.hp > 0 && Math.hypot(ss.x - b.x, ss.y - b.y) < 0.4);
      if (!s) continue;
      dead = true;
      s.hp -= 1; s.stun = 0.1; s.flash = 0.12;
      w.splats.push({ x: s.x, y: s.y, t: 0, ang: Math.atan2(b.vy, b.vx) });
      events.push('hit');
      if (s.hp <= 0) {
        w.kills += 1;
        w.decals.push({ x: s.x, y: s.y, t: 0, kind: 'pool', size: 0.5 + w.rng() * 0.4 });
        if (w.rng() < 0.3) w.pickups.push({ kind: 'ammo', x: s.x, y: s.y, small: true });
        events.push('kill');
      }
    }
    if (dead) w.bullets.splice(i, 1);
  }
  w.stalkers = w.stalkers.filter((s) => s.hp > 0);
}

// Hittar den anomali spelaren skannar: närmast, inom räckvidd och inom konen framför, utan vägg emellan.
function findScanTarget(w) {
  const p = w.player;
  let best = null, bd = SCAN_RANGE;
  for (const a of w.anomalies) {
    if (a.scanned) continue;
    const dx = a.x - p.x, dy = a.y - p.y, d = Math.hypot(dx, dy);
    if (d > bd) continue;
    let da = Math.atan2(dy, dx) - p.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > SCAN_CONE && d > 0.6) continue;
    if (d > 0.4 && rayLength(w, p.x, p.y, Math.atan2(dy, dx), d) < d - 0.3) continue;
    best = a; bd = d;
  }
  return best;
}

// input: { dx, dy, aim?, scan }. Returnerar händelser: 'scanning', 'scanned', 'wake', 'hurt', 'dead', 'won', 'pickup', 'hit', 'kill', 'spawn', 'reloaded'.
export function step(w, input, dt) {
  const events = [];
  if (w.over) return events;
  w.time += dt;
  w.cooldown = Math.max(0, w.cooldown - dt);
  w.hurtT = Math.max(0, w.hurtT - dt);
  w.flash = Math.max(0, (w.flash ?? 0) - dt);
  movePlayer(w, input, dt);
  w.dist = distanceMap(w, Math.floor(w.player.x), Math.floor(w.player.y));

  if (w.reload > 0) {
    w.reload -= dt;
    if (w.reload <= 0) {
      const take = Math.min(MAG_SIZE - w.ammo, w.reserve);
      w.ammo += take; w.reserve -= take; w.reload = 0;
      events.push('reloaded');
    }
  }

  // Skanning
  const target = input.scan && w.reload <= 0 ? findScanTarget(w) : null;
  if (target) {
    if (w.scanTarget !== target) { w.scanTarget = target; w.scanProgress = 0; events.push('scanning'); }
    w.scanProgress += dt / SCAN_TIME;
    if (w.scanProgress >= 1) {
      target.scanned = true;
      w.scanTarget = null; w.scanProgress = 0;
      events.push('scanned');
      if (isHostileKind(target.kind)) { wake(w, target); events.push('wake'); }
      if (!anomaliesLeft(w)) { w.over = true; w.won = true; events.push('won'); }
    }
  } else {
    w.scanTarget = null;
    w.scanProgress = Math.max(0, w.scanProgress - dt * 2);
  }

  // Plocka upp ammo och förband
  for (let i = w.pickups.length - 1; i >= 0; i--) {
    const k = w.pickups[i];
    if (Math.hypot(k.x - w.player.x, k.y - w.player.y) > 0.55) continue;
    if (k.kind === 'medkit') { if (w.player.hp >= MAX_HP) continue; w.player.hp = Math.min(MAX_HP, w.player.hp + 35); }
    else w.reserve += k.small ? 6 : 18;
    w.pickups.splice(i, 1);
    events.push('pickup');
  }

  updateBullets(w, dt, events);
  for (const f of w.splats) f.t += dt;
  w.splats = w.splats.filter((f) => f.t < 0.5);
  for (const d of w.decals) d.t += dt;
  if (w.decals.length > 80) w.decals.splice(0, w.decals.length - 80);
  for (const s of w.stalkers) if (s.flash > 0) s.flash -= dt;

  if (w.grace > 0) w.grace -= dt;
  else {
    if (!w.stalkers.length) w.nextSpawn = Math.min(w.nextSpawn, 4);
    w.nextSpawn -= dt;
    if (w.nextSpawn <= 0 && w.stalkers.length < MAX_STALKERS) {
      if (spawnStalker(w)) events.push('spawn');
      w.nextSpawn = SPAWN_EVERY;
    }
  }
  for (const s of w.stalkers) {
    if (w.grace <= 0 || s.from !== 'hall') moveStalker(w, s, dt);
    s.attackCd = Math.max(0, s.attackCd - dt);
    if (Math.hypot(s.x - w.player.x, s.y - w.player.y) < ATTACK_DIST && s.attackCd <= 0) {
      s.attackCd = ATTACK_COOLDOWN;
      w.player.hp -= ATTACK_DAMAGE; w.hurtT = 0.45;
      events.push('hurt');
      if (w.player.hp <= 0) { w.player.hp = 0; w.over = true; events.push('dead'); break; }
    }
  }
  return events;
}

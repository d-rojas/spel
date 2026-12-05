// Aliens på månen: rent spelstate (ingen DOM). Mellanslag byter vilken utomjording man styr.
export const COLS = 16;
export const ROWS = 10;
export const RADIUS = 0.35;
export const SPEED = 4; // rutor per sekund
export const COLORS = ['#4cff7a', '#c77dff', '#ffa94d'];
export const CRYSTALS_PER_ALIEN = 4;
export const ROBOT_SPEED = 2.2;
export const MISSION_COUNT = 3;
const COLOR_NAMES = ['gröna', 'lila', 'orange'];

// Drottningens uppdrag. Alla kan lösas oavsett var utomjordingarna står.
export function missionText(m) {
  if (m.type === 'color') return `Samla alla ${COLOR_NAMES[m.owner]} kristaller`;
  if (m.type === 'floor') return m.floor === 1 ? 'Hämta alla kristaller på övre våningen' : 'Hämta alla kristaller på nedre våningen';
  return 'Alla tre utomjordingar ska stå på övre våningen';
}

export function missionDone(w, m) {
  if (m.type === 'color') return !w.crystals.some((c) => c.owner === m.owner);
  if (m.type === 'floor') return !w.crystals.some((c) => c.floor === m.floor);
  return w.aliens.every((a) => a.floor === 1);
}

function pickMissions(rng) {
  const pool = [...COLORS.map((_, owner) => ({ type: 'color', owner })), { type: 'floor', floor: 0 }, { type: 'floor', floor: 1 }, { type: 'gather' }];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, MISSION_COUNT);
}


const isRock = (w, x, y, floor) => {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return true;
  return w.maps[floor][cy][cx];
};

// Kan en cirkel med radien RADIUS stå på (x, y) på den våningen?
export function free(w, x, y, floor = 0) {
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    if (isRock(w, x + dx * RADIUS, y + dy * RADIUS, floor)) return false;
  }
  return true;
}

function reachable(rocks, from) {
  const seen = new Set([from.join(',')]);
  const q = [from];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || rocks[ny][nx] || seen.has(nx + ',' + ny)) continue;
      seen.add(nx + ',' + ny);
      q.push([nx, ny]);
    }
  }
  return seen;
}

function makeFloor(rng) {
  for (;;) {
    const rocks = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (rng() < 0.16) rocks[y][x] = true;
    const open = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!rocks[y][x]) open.push([x, y]);
    if (open.length >= 40 && reachable(rocks, open[0]).size === open.length) return { rocks, open };
  }
}

// Två våningar: nere (våning 0) sover en robot, trappan i mitten leder upp till våning 1.
export function createWorld(rng = Math.random) {
  const f0 = makeFloor(rng), f1 = makeFloor(rng);
  for (;;) {
    // Trappan får inte stå i en trång passage: då måste man åka med den för att komma förbi. Alla andra rutor ska hänga ihop utan den.
    const passable = (f, x, y) => {
      f.rocks[y][x] = true;
      const rest = f.open.filter(([ox, oy]) => ox !== x || oy !== y);
      const ok = reachable(f.rocks, rest[0]).size === rest.length;
      f.rocks[y][x] = false;
      return ok;
    };
    const common = f0.open.filter(([x, y]) => !f1.rocks[y][x] && passable(f0, x, y) && passable(f1, x, y));
    if (common.length) {
      const [sx, sy] = common[Math.floor(rng() * common.length)];
      const stairs = { x: sx + 0.5, y: sy + 0.5 };
      const pools = [f0.open, f1.open].map((o) => o.filter(([x, y]) => x !== sx || y !== sy));
      const take = (f, ok = () => true) => {
        const cand = pools[f].filter(ok);
        const c = cand[Math.floor(rng() * cand.length)];
        pools[f].splice(pools[f].indexOf(c), 1);
        return c;
      };
      const [rx, ry] = take(0, ([x, y]) => Math.hypot(x - sx, y - sy) >= 3);
      const far = ([x, y]) => Math.hypot(x - rx, y - ry) >= 5 && Math.hypot(x - sx, y - sy) >= 2;
      if (!pools[0].some(far)) continue;
      const [qx, qy] = take(1, ([x, y]) => Math.hypot(x - sx, y - sy) >= 3);
      const queen = { x: qx + 0.5, y: qy + 0.5, floor: 1 };
      const aliens = COLORS.map((color, i) => {
        const [x, y] = take(0, far);
        return { id: i, color, x: x + 0.5, y: y + 0.5, sx: x + 0.5, sy: y + 0.5, floor: 0, face: 1, onStairs: false };
      });
      const crystals = [];
      COLORS.forEach((color, owner) => {
        for (let k = 0; k < CRYSTALS_PER_ALIEN; k++) {
          const f = k % 2;
          const [x, y] = take(f);
          crystals.push({ x: x + 0.5, y: y + 0.5, owner, color, floor: f });
        }
      });
      const robot = { x: rx + 0.5, y: ry + 0.5, hx: rx + 0.5, hy: ry + 0.5, floor: 0, awake: false };
      return { maps: [f0.rocks, f1.rocks], stairs, robot, queen, missions: pickMissions(rng), mi: 0, missionDone: false, aliens, crystals, active: 0, collected: 0, total: crystals.length, time: 0, won: false };
    }
    return createWorld(rng);
  }
}

// Mellanslag: styr nästa utomjording. Är den som styrdes på samma våning som roboten väcks den av ljudet.
export function switchAlien(w) {
  const from = w.aliens[w.active];
  if (from.floor === w.robot.floor) w.robot.awake = true;
  w.active = (w.active + 1) % w.aliens.length;
  return w.active;
}

// Nästa ruta på kortaste vägen från roboten till (tx, ty) (bredden först).
function nextCell(w, fx, fy, tx, ty) {
  const key = (x, y) => y * COLS + x;
  const prev = new Map([[key(fx, fy), null]]);
  const q = [[fx, fy]];
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    if (x === tx && y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || w.maps[w.robot.floor][ny][nx] || prev.has(key(nx, ny))) continue;
      prev.set(key(nx, ny), [x, y]);
      q.push([nx, ny]);
    }
  }
  let cur = [tx, ty];
  if (!prev.has(key(tx, ty))) return null;
  while (prev.get(key(...cur)) && (prev.get(key(...cur))[0] !== fx || prev.get(key(...cur))[1] !== fy)) cur = prev.get(key(...cur));
  return cur;
}

// Flyttar den aktiva utomjordingen och roboten. input: {dx, dy} i -1..1. Returnerar händelser.
export function step(w, dt, input = { dx: 0, dy: 0 }) {
  const events = [];
  if (w.won) return events;
  w.time += dt;
  const a = w.aliens[w.active];
  let { dx, dy } = input;
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    dx /= len; dy /= len;
    const d = SPEED * dt;
    if (free(w, a.x + dx * d, a.y, a.floor)) a.x += dx * d;
    if (free(w, a.x, a.y + dy * d, a.floor)) a.y += dy * d;
    if (dx) a.face = dx > 0 ? 1 : -1;
  }
  // trappan: gå in i den för att byta våning
  const sd = Math.hypot(w.stairs.x - a.x, w.stairs.y - a.y);
  if (sd > 0.8) a.onStairs = false;
  else if (sd < 0.4 && !a.onStairs) {
    a.floor = 1 - a.floor; a.onStairs = true;
    events.push('stairs');
  }
  for (let i = w.crystals.length - 1; i >= 0; i--) {
    const c = w.crystals[i];
    if (c.floor === a.floor && c.owner === a.id && Math.hypot(c.x - a.x, c.y - a.y) < RADIUS + 0.3) {
      w.crystals.splice(i, 1);
      w.collected++;
      events.push('crystal');
    }
  }
  // roboten jagar den aktiva utomjordingen om den är på samma våning
  const r = w.robot;
  if (r.awake && a.floor === r.floor) {
    const target = nextCell(w, Math.floor(r.x), Math.floor(r.y), Math.floor(a.x), Math.floor(a.y));
    const gx = target ? target[0] + 0.5 : a.x, gy = target ? target[1] + 0.5 : a.y;
    const dist = Math.hypot(gx - r.x, gy - r.y), m = Math.min(dist, ROBOT_SPEED * dt);
    if (dist > 0.001) { r.x += (gx - r.x) / dist * m; r.y += (gy - r.y) / dist * m; }
  }
  if (r.awake) {
    for (const o of w.aliens) {
      if (o.floor === r.floor && Math.hypot(o.x - r.x, o.y - r.y) < 0.65) {
        // fångad: tillbaka till start, roboten somnar om
        o.x = o.sx; o.y = o.sy; o.floor = 0; o.onStairs = false;
        r.x = r.hx; r.y = r.hy; r.awake = false;
        events.push('caught');
        break;
      }
    }
  }
  // drottningen: uppdraget klart → gå till henne för nästa
  if (!w.missionDone && missionDone(w, w.missions[w.mi])) { w.missionDone = true; events.push('mission'); }
  if (w.missionDone && a.floor === w.queen.floor && Math.hypot(w.queen.x - a.x, w.queen.y - a.y) < 0.9) {
    if (w.mi === w.missions.length - 1) { w.won = true; events.push('win'); }
    else { w.mi++; w.missionDone = false; events.push('newmission'); }
  }
  return events;
}

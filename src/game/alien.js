// Aliens på månen: rent spelstate (ingen DOM). Mellanslag byter vilken utomjording man styr.
export const COLS = 16;
export const ROWS = 10;
export const RADIUS = 0.35;
export const SPEED = 4; // rutor per sekund
export const COLORS = ['#4cff7a', '#c77dff', '#ffa94d'];
export const CRYSTALS_PER_ALIEN = 4;

const isRock = (w, x, y) => {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return true;
  return w.rocks[cy][cx];
};

// Kan en cirkel med radien RADIUS stå på (x, y)?
export function free(w, x, y) {
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    if (isRock(w, x + dx * RADIUS, y + dy * RADIUS)) return false;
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

export function createWorld(rng = Math.random) {
  for (;;) {
    const rocks = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (rng() < 0.16) rocks[y][x] = true;
    const open = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!rocks[y][x]) open.push([x, y]);
    if (open.length < 40) continue;
    const seen = reachable(rocks, open[0]);
    if (seen.size !== open.length) continue; // alla fria rutor ska hänga ihop
    const pool = open.slice();
    const take = () => pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const aliens = COLORS.map((color, i) => {
      const [x, y] = take();
      return { id: i, color, x: x + 0.5, y: y + 0.5, face: 1 };
    });
    const crystals = [];
    COLORS.forEach((color, owner) => {
      for (let k = 0; k < CRYSTALS_PER_ALIEN; k++) {
        const [x, y] = take();
        crystals.push({ x: x + 0.5, y: y + 0.5, owner, color });
      }
    });
    return { rocks, aliens, crystals, active: 0, collected: 0, total: crystals.length, time: 0, won: false };
  }
}

// Mellanslag: styr nästa utomjording.
export function switchAlien(w) {
  w.active = (w.active + 1) % w.aliens.length;
  return w.active;
}

// Flyttar den aktiva utomjordingen. input: {dx, dy} i -1..1. Returnerar händelser.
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
    if (free(w, a.x + dx * d, a.y)) a.x += dx * d;
    if (free(w, a.x, a.y + dy * d)) a.y += dy * d;
    if (dx) a.face = dx > 0 ? 1 : -1;
  }
  for (let i = w.crystals.length - 1; i >= 0; i--) {
    const c = w.crystals[i];
    if (Math.hypot(c.x - a.x, c.y - a.y) < RADIUS + 0.3 && c.owner === a.id) {
      w.crystals.splice(i, 1);
      w.collected++;
      events.push('crystal');
    }
  }
  if (w.crystals.length === 0) { w.won = true; events.push('win'); }
  return events;
}

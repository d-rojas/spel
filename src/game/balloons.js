// Pure game logic (no DOM) so it can be unit-tested and reused by any renderer.

const COLORS = ['#ff5d73', '#ffd166', '#06d6a0', '#a06cd5', '#ff9f1c'];

export function createWorld(width, height, rng = Math.random) {
  return { width, height, balloons: [], score: 0, rng, spawnTimer: 0 };
}

export function spawn(world) {
  const r = 30 + world.rng() * 25;
  world.balloons.push({
    x: r + world.rng() * Math.max(1, world.width - 2 * r),
    y: world.height + r,
    r,
    speed: 60 + world.rng() * 80,
    color: COLORS[Math.floor(world.rng() * COLORS.length)],
  });
}

export function update(world, dt) {
  world.spawnTimer -= dt;
  if (world.spawnTimer <= 0) {
    spawn(world);
    world.spawnTimer = 0.6;
  }
  for (const b of world.balloons) b.y -= b.speed * dt;
  // Balloons that float away are simply removed: no penalty for kids.
  world.balloons = world.balloons.filter((b) => b.y + b.r > 0);
}

// Returns true if a balloon was popped. Topmost (last drawn) balloon wins.
export function tap(world, x, y) {
  for (let i = world.balloons.length - 1; i >= 0; i--) {
    const b = world.balloons[i];
    if ((x - b.x) ** 2 + (y - b.y) ** 2 <= b.r ** 2) {
      world.balloons.splice(i, 1);
      world.score += 1;
      return true;
    }
  }
  return false;
}

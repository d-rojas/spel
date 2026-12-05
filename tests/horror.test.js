import { describe, it, expect } from 'vitest';
import { createWorld, step, isWall, distanceMap, addMonster, nearestMonsterDistance, rayLength, MAP, PLAYER_SPEED } from '../src/game/horror.js';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const none = { dx: 0, dy: 0 };

describe('horror candy house', () => {
  it('alla golvrutor går att nå (inga instängda rum)', () => {
    const w = createWorld(seeded());
    const d = distanceMap(w, 8, 5);
    for (const [x, y] of w.floor) expect(d[y * w.cols + x], `${x},${y}`).toBeGreaterThanOrEqual(0);
  });

  it('kartan är rektangulär och omgiven av väggar', () => {
    for (const row of MAP) expect(row).toHaveLength(MAP[0].length);
    const w = createWorld(seeded());
    for (let x = 0; x < w.cols; x++) { expect(isWall(w, x, 0)).toBe(true); expect(isWall(w, x, w.rows - 1)).toBe(true); }
    for (let y = 0; y < w.rows; y++) { expect(isWall(w, 0, y)).toBe(true); expect(isWall(w, w.cols - 1, y)).toBe(true); }
  });

  it('spelaren rör sig med piltangenterna men går inte genom väggar', () => {
    const w = createWorld(seeded());
    w.grace = 999;
    const x0 = w.player.x;
    step(w, { dx: 1, dy: 0 }, 0.1);
    expect(w.player.x).toBeCloseTo(x0 + PLAYER_SPEED * 0.1, 5);
    for (let i = 0; i < 400; i++) step(w, { dx: 0, dy: -1 }, 0.05); // rakt uppåt mot väggen
    expect(w.player.y).toBeGreaterThan(0.9);
    expect(w.player.y - w.player.r).toBeGreaterThanOrEqual(1 - 1e-6);
  });

  it('monstren börjar röra sig först efter en kort frist och jagar sedan spelaren', () => {
    const w = createWorld(seeded(3));
    const m = w.monsters[0];
    const start = { x: m.x, y: m.y };
    step(w, none, 1);
    expect([m.x, m.y]).toEqual([start.x, start.y]);
    const d0 = w.dist[Math.floor(m.y) * w.cols + Math.floor(m.x)];
    w.player.x = w.player.x; // stå still
    for (let i = 0; i < 60 && !w.over; i++) step(w, none, 0.05);
    const d1 = w.dist[Math.floor(m.y) * w.cols + Math.floor(m.x)];
    expect(d1).toBeLessThan(d0);
  });

  it('spelaren blir uppäten när ett monster nuddar den', () => {
    const w = createWorld(seeded());
    w.grace = 0;
    w.monsters[0].x = w.player.x + 0.3;
    w.monsters[0].y = w.player.y;
    const events = step(w, none, 0.01);
    expect(w.over).toBe(true);
    expect(events).toContain('eaten');
    const t = w.time;
    step(w, { dx: 1, dy: 0 }, 1);
    expect(w.time).toBe(t); // spelet är över
  });

  it('en stillastående spelare blir till slut fångad', () => {
    const w = createWorld(seeded(5));
    for (let i = 0; i < 2000 && !w.over; i++) step(w, none, 0.05);
    expect(w.over).toBe(true);
  });

  it('man kan fly genom att hålla sig i rörelse bort från monstret (spelaren är snabbare)', () => {
    const w = createWorld(seeded(2));
    w.grace = 0;
    const m = w.monsters[0];
    // Spelaren springer fram och tillbaka i den nedre korridoren, långt från monstret.
    m.x = 1.5; m.y = 1.5;
    let dir = 1;
    for (let i = 0; i < 100 && !w.over; i++) {
      if (w.player.x > 14) dir = -1; if (w.player.x < 2) dir = 1;
      w.player.y = 9.5;
      step(w, { dx: dir, dy: 0 }, 0.05);
    }
    expect(w.over).toBe(false);
  });

  it('godis plockas upp och ersätts', () => {
    const w = createWorld(seeded());
    w.grace = 999;
    const n = w.candies.length;
    const c = w.candies[0];
    w.player.x = c.x + 0.5; w.player.y = c.y + 0.5;
    const events = step(w, none, 0.01);
    expect(events).toContain('candy');
    expect(w.collected).toBe(1);
    expect(w.candies).toHaveLength(n);
  });

  it('fler monster dyker upp med tiden, högst fyra', () => {
    const w = createWorld(seeded());
    w.grace = 0;
    w.player.x = 1.5; w.player.y = 1.5;
    for (let i = 0; i < 30; i++) { w.nextSpawn = 0; w.monsters.forEach((m) => { m.x = 15.5; m.y = 11.5; }); step(w, none, 0.01); }
    expect(w.monsters.length).toBe(4);
  });

  it('nya monster hamnar långt från spelaren', () => {
    const w = createWorld(seeded(9));
    for (let i = 0; i < 20; i++) {
      addMonster(w, 8);
      const m = w.monsters.at(-1);
      expect(w.dist[Math.floor(m.y) * w.cols + Math.floor(m.x)]).toBeGreaterThanOrEqual(8);
    }
    expect(nearestMonsterDistance(w)).toBeGreaterThan(1);
  });

  it('ficklampans ljus stoppas av väggar men når långt i öppna rum', () => {
    const w = createWorld(seeded());
    // Rad 5 är en öppen korridor: långt åt sidorna, väggen på rad 4 rakt upp, väggen på rad 8 rakt ner.
    expect(rayLength(w, 8.5, 5.5, 0, 20)).toBeGreaterThan(6);
    expect(rayLength(w, 8.5, 5.5, 0, 3)).toBe(3);
    expect(rayLength(w, 8.5, 5.5, -Math.PI / 2, 20)).toBeCloseTo(0.5, 1);
    expect(rayLength(w, 8.5, 5.5, Math.PI / 2, 20)).toBeCloseTo(2.5, 1);
  });
});

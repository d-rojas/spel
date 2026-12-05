import { describe, it, expect } from 'vitest';
import { createWorld, step, switchAlien, free, COLS, ROWS, COLORS, CRYSTALS_PER_ALIEN } from '../src/game/alien.js';

const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

describe('aliens på månen', () => {
  it('skapar tre utomjordingar och kristaller åt var och en på fria rutor', () => {
    const w = createWorld(seeded());
    expect(w.aliens).toHaveLength(COLORS.length);
    expect(w.crystals).toHaveLength(COLORS.length * CRYSTALS_PER_ALIEN);
    for (const o of [...w.aliens, ...w.crystals]) expect(free(w, o.x, o.y)).toBe(true);
  });

  it('mellanslag byter aktiv utomjording runt', () => {
    const w = createWorld(seeded());
    expect(switchAlien(w)).toBe(1);
    expect(switchAlien(w)).toBe(2);
    expect(switchAlien(w)).toBe(0);
  });

  it('bara den aktiva utomjordingen rör sig', () => {
    const w = createWorld(seeded());
    const before = w.aliens.map((a) => [a.x, a.y]);
    w.rocks = w.rocks.map((r) => r.map(() => false));
    w.aliens.forEach((a, i) => { a.x = 5.5; a.y = 2.5 + i * 2; });
    step(w, 0.1, { dx: 1, dy: 0 });
    expect(w.aliens[0].x).toBeGreaterThan(5.5);
    expect(w.aliens[1].x).toBe(5.5);
    expect(before).toBeTruthy();
  });

  it('kan inte gå genom stenar eller ut ur kartan', () => {
    const w = createWorld(seeded());
    w.rocks = w.rocks.map((r) => r.map(() => false));
    w.rocks[3][6] = true;
    w.aliens[0].x = 5.5; w.aliens[0].y = 3.5;
    for (let i = 0; i < 50; i++) step(w, 0.05, { dx: 1, dy: 0 });
    expect(w.aliens[0].x).toBeLessThan(6);
    for (let i = 0; i < 400; i++) step(w, 0.05, { dx: -1, dy: -1 });
    expect(w.aliens[0].x).toBeGreaterThan(0);
    expect(w.aliens[0].y).toBeGreaterThan(0);
    expect(COLS).toBeGreaterThan(0); expect(ROWS).toBeGreaterThan(0);
  });

  it('plockar bara kristaller i egen färg och vinner när alla är tagna', () => {
    const w = createWorld(seeded());
    w.crystals = [{ x: 5.5, y: 5.5, owner: 1, color: COLORS[1] }, { x: 5.5, y: 5.5, owner: 0, color: COLORS[0] }];
    w.total = 2;
    w.aliens[0].x = 5.5; w.aliens[0].y = 5.5;
    expect(step(w, 0.01)).toEqual(['crystal']);
    expect(w.crystals).toHaveLength(1);
    expect(w.won).toBe(false);
    switchAlien(w);
    w.aliens[1].x = 5.5; w.aliens[1].y = 5.5;
    expect(step(w, 0.01)).toEqual(['crystal', 'win']);
    expect(w.won).toBe(true);
  });
});

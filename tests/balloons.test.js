import { describe, it, expect } from 'vitest';
import { createWorld, spawn, update, tap } from '../src/game/balloons.js';

describe('balloons', () => {
  it('pops a balloon on tap and scores', () => {
    const w = createWorld(400, 400, () => 0.5);
    spawn(w);
    const b = w.balloons[0];
    expect(tap(w, b.x, b.y)).toBe(true);
    expect(w.score).toBe(1);
    expect(w.balloons).toHaveLength(0);
  });

  it('ignores taps on empty space', () => {
    const w = createWorld(400, 400, () => 0.5);
    spawn(w);
    expect(tap(w, -100, -100)).toBe(false);
    expect(w.score).toBe(0);
  });

  it('removes balloons that float off the top without penalty', () => {
    const w = createWorld(400, 400, () => 0.5);
    spawn(w);
    w.spawnTimer = 999;
    for (let i = 0; i < 400; i++) update(w, 0.05);
    expect(w.balloons).toHaveLength(0);
    expect(w.score).toBe(0);
  });
});

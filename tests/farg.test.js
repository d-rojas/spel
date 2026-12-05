import { describe, it, expect } from 'vitest';
import { newRound, guess, targetColor, COLORS } from '../src/game/farg.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

describe('gissa färg', () => {
  it('ger två olika färger, en per hand', () => {
    for (let i = 0; i < 50; i++) {
      const r = newRound();
      expect(r.left.name).not.toBe(r.right.name);
      expect(['left', 'right']).toContain(r.target);
    }
  });

  it('byter båda färgerna mellan omgångar', () => {
    let r = newRound();
    for (let i = 0; i < 50; i++) {
      const next = newRound(Math.random, r);
      const old = [r.left.name, r.right.name];
      expect(old).not.toContain(next.left.name);
      expect(old).not.toContain(next.right.name);
      r = next;
    }
  });

  it('målet är färgen i rätt hand och gissningen rättas', () => {
    const r = newRound(seq(0, 0, 0.9)); // target = right
    expect(r.target).toBe('right');
    expect(targetColor(r)).toBe(r.right);
    expect(guess(r, 'right')).toBe('right');
    expect(guess(r, 'left')).toBe('wrong');
  });

  it('färgerna har svenska namn och hex-värden', () => {
    for (const c of COLORS) expect(c.hex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(COLORS.map((c) => c.name)).toContain('GRÖN');
  });
});

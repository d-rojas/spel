import { describe, it, expect } from 'vitest';
import { newRound, check, hint, normalize, MIXES } from '../src/game/farg.js';

const fixed = (name) => {
  const m = MIXES.find((x) => x.name === name);
  return { left: { name: m.a }, right: { name: m.b }, answer: { name: m.name, hex: m.hex }, wrong: 0, solved: false };
};

describe('gissa färg (blanda färger)', () => {
  it('händerna håller två olika färger vars blandning är svaret', () => {
    for (let i = 0; i < 100; i++) {
      const r = newRound();
      const m = MIXES.find((x) => x.name === r.answer.name);
      expect([r.left.name, r.right.name].sort()).toEqual([m.a, m.b].sort());
    }
  });

  it('ändras varje omgång', () => {
    let r = newRound();
    for (let i = 0; i < 100; i++) {
      const next = newRound(Math.random, r);
      expect(next.answer.name).not.toBe(r.answer.name);
      r = next;
    }
  });

  it('rätt svar godtas oavsett versaler och mellanslag', () => {
    expect(normalize(' ljus blå ')).toBe('LJUSBLÅ');
    const r = fixed('LJUSBLÅ');
    expect(check(r, 'ljus blå')).toBe('right');
    expect(r.solved).toBe(true);
  });

  it('tomt svar räknas inte, fel svar ger en bokstav till', () => {
    const r = fixed('ORANGE');
    expect(check(r, '  ')).toBe(null);
    expect(r.wrong).toBe(0);
    expect(hint(r).filter((t) => t.shown)).toHaveLength(0);
    expect(check(r, 'röd')).toBe('wrong');
    expect(hint(r).map((t) => t.shown)).toEqual([true, false, false, false, false, false]);
    expect(check(r, 'blå')).toBe('wrong');
    expect(hint(r).filter((t) => t.shown).map((t) => t.ch).join('')).toBe('OR');
  });

  it('hjälpen visar aldrig fler bokstäver än ordet har och allt visas när man löst det', () => {
    const r = fixed('GRÅ');
    for (let i = 0; i < 10; i++) check(r, 'x');
    expect(hint(r)).toHaveLength(3);
    expect(hint(r).every((t) => t.shown)).toBe(true);
  });
});

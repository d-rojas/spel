import { describe, it, expect } from 'vitest';
import { newRound, check, hint, normalize, MIXES } from '../src/game/farg.js';

const fixed = (name) => {
  const m = MIXES.find((x) => x.name === name);
  return { left: { name: m.a }, right: { name: m.b }, answer: { name: m.name, hex: m.hex }, wrong: 0, revealed: new Set(), solved: false };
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

  it('tomt svar räknas inte', () => {
    const r = fixed('ORANGE');
    expect(check(r, '  ')).toBe(null);
    expect(r.wrong).toBe(0);
    expect(hint(r).filter((t) => t.shown)).toHaveLength(0);
  });

  it('varje fel avslöjar en bokstav på en slumpmässig position', () => {
    const r = fixed('ORANGE');
    expect(check(r, 'röd', () => 0.99)).toBe('wrong'); // sista dolda = E
    expect(hint(r).map((t) => t.shown)).toEqual([false, false, false, false, false, true]);
    expect(check(r, 'blå', () => 0)).toBe('wrong'); // första dolda = O
    expect(hint(r).map((t) => t.shown)).toEqual([true, false, false, false, false, true]);
  });

  it('samma position avslöjas aldrig två gånger och allt visas när man löst det', () => {
    const r = fixed('GRÅ');
    for (let i = 0; i < 10; i++) check(r, 'x');
    expect(r.revealed.size).toBe(3);
    expect(hint(r).every((t) => t.shown)).toBe(true);
    const r2 = fixed('GRÅ');
    check(r2, 'grå');
    expect(hint(r2).every((t) => t.shown)).toBe(true);
  });

  it('slumpen sprider ut hjälpen (inte alltid första bokstaven)', () => {
    const first = new Set();
    for (let i = 0; i < 200; i++) {
      const r = fixed('ORANGE');
      check(r, 'x');
      first.add([...r.revealed][0]);
    }
    expect(first.size).toBeGreaterThan(3);
  });
});

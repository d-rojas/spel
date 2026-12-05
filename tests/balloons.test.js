import { describe, it, expect } from 'vitest';
import { createWorld, spawn, update, tap, newWord, WORDS } from '../src/game/balloons.js';

const make = (word = 'KATT') => createWorld(400, 400, () => 0.5, word);
const put = (w, letter) => {
  w.balloons.push({ x: 100, y: 100, r: 40, speed: 0, color: '#f00', letter, wobble: 0 });
  return w.balloons.at(-1);
};

describe('bokstavsballonger', () => {
  it('spricker ballong med rätt bokstav och släcker den', () => {
    const w = make();
    const b = put(w, 'K');
    expect(tap(w, b.x, b.y)).toBe('hit');
    expect(w.found).toEqual([true, false, false, false]);
    expect(w.balloons).toHaveLength(0);
  });

  it('fel bokstav gör ingenting (ballongen skakar bara)', () => {
    const w = make();
    const b = put(w, 'Z');
    expect(tap(w, b.x, b.y)).toBe('miss');
    expect(w.found.some(Boolean)).toBe(false);
    expect(w.balloons).toHaveLength(1);
    expect(b.wobble).toBeGreaterThan(0);
  });

  it('dubbla bokstäver släcks en i taget', () => {
    const w = make();
    for (let i = 0; i < 2; i++) { const b = put(w, 'T'); tap(w, b.x, b.y); }
    expect(w.found).toEqual([false, false, true, true]);
    const extra = put(w, 'T');
    expect(tap(w, extra.x, extra.y)).toBe('miss');
  });

  it('vinner när alla bokstäver är släckta', () => {
    const w = make('SOL');
    for (const ch of 'SOL') { const b = put(w, ch); tap(w, b.x, b.y); }
    expect(w.won).toBe(true);
    expect(tap(w, 100, 100)).toBe(null);
  });

  it('trycka på tomt ger null', () => {
    const w = make();
    put(w, 'K');
    expect(tap(w, -100, -100)).toBe(null);
  });

  it('spawnar bara bokstäver och slutar när man vunnit', () => {
    const w = make('SOL');
    spawn(w);
    expect(w.balloons[0].letter).toMatch(/^\p{L}$/u);
    w.won = true; w.balloons = []; w.spawnTimer = 0;
    update(w, 0.1);
    expect(w.balloons).toHaveLength(0);
  });

  it('ballonger som flyger iväg försvinner utan straff', () => {
    const w = make();
    spawn(w);
    w.spawnTimer = 999;
    for (let i = 0; i < 400; i++) update(w, 0.05);
    expect(w.balloons).toHaveLength(0);
    expect(w.found.some(Boolean)).toBe(false);
  });

  it('nytt ord nollställer spelet', () => {
    const w = make('SOL');
    w.found = [true, true, true]; w.won = true;
    newWord(w);
    expect(w.won).toBe(false);
    expect(w.word).not.toBe('SOL');
    expect(w.found.every((f) => !f)).toBe(true);
    expect(WORDS).toContain(w.word);
  });
});

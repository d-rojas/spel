import { describe, it, expect } from 'vitest';
import {
  createBloodyWorld, step, shoot, startReload, autoAim, anomaliesLeft, shiftClock, isHostileKind,
  ANOMALY_COUNT, MAG_SIZE, START_RESERVE, SCAN_TIME, RELOAD_TIME,
} from '../src/game/bloody.js';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const FIXTURE = [
  '###############', '#.............#', '#.............#', '#.............#', '#.............#',
  '#.............#', '###############',
];
const make = (extra = {}) => createBloodyWorld(seeded(3), { grid: FIXTURE, start: { x: 2, y: 3 }, anomalies: 0, ammoBoxes: 0, medkits: 0, ...extra });
const none = { dx: 0, dy: 0, scan: false };
const stalker = (x, y, extra = {}) => ({ x, y, hp: 5, maxHp: 5, runner: false, from: 'x', speedMul: 1, attackCd: 0, stun: 0, flash: 0, facing: 0, phase: 0, ...extra });
const run = (w, seconds, input = none, dt = 0.05) => { for (let t = 0; t < seconds && !w.over; t += dt) step(w, input, dt); };

describe('Bloody', () => {
  it('banan har sju anomalier långt från start, varav några fientliga', () => {
    const w = createBloodyWorld(seeded(5));
    expect(w.anomalies).toHaveLength(ANOMALY_COUNT);
    expect(w.anomalies.some((a) => isHostileKind(a.kind))).toBe(true);
    expect(w.anomalies.some((a) => !isHostileKind(a.kind))).toBe(true);
    expect(w.ammo).toBe(MAG_SIZE);
    expect(w.reserve).toBe(START_RESERVE);
  });

  it('skanning kräver att man håller på i SCAN_TIME och att anomalin är framför en', () => {
    const w = make({ anomalies: 1, kinds: ['bloodwall'] });
    w.anomalies[0].x = 4.5; w.anomalies[0].y = 3.5; w.player.angle = 0;
    run(w, SCAN_TIME * 0.5, { ...none, scan: true });
    expect(w.anomalies[0].scanned).toBe(false);
    expect(w.scanProgress).toBeGreaterThan(0.3);
    run(w, 0, none); step(w, none, 0.4); // släpper: framsteget faller tillbaka
    expect(w.scanProgress).toBeLessThan(0.3);
  });

  it('skannar man bakom sig händer ingenting', () => {
    const w = make({ anomalies: 1, kinds: ['bloodwall'] });
    w.anomalies[0].x = 4.5; w.anomalies[0].y = 3.5; w.player.angle = Math.PI;
    run(w, 3, { ...none, scan: true, aim: Math.PI });
    expect(w.anomalies[0].scanned).toBe(false);
  });

  it('klar skanning markerar anomalin; fientliga anomalier vaknar', () => {
    const w = make({ anomalies: 2, kinds: ['corpse', 'clock'] });
    w.anomalies[0].x = 4.5; w.anomalies[0].y = 3.5; w.anomalies[1].x = 12.5; w.anomalies[1].y = 1.5;
    const ev = []; for (let t = 0; t < SCAN_TIME + 0.2; t += 0.05) ev.push(...step(w, { ...none, scan: true }, 0.05));
    expect(ev).toContain('scanned'); expect(ev).toContain('wake');
    expect(w.anomalies[0].scanned).toBe(true);
    expect(w.stalkers).toHaveLength(1);
    expect(anomaliesLeft(w)).toBe(1);
    expect(w.over).toBe(false);
  });

  it('man vinner när sista anomalin är skannad', () => {
    const w = make({ anomalies: 1, kinds: ['clock'] });
    w.anomalies[0].x = 4.5; w.anomalies[0].y = 3.5;
    const ev = []; for (let t = 0; t < SCAN_TIME + 0.2; t += 0.05) ev.push(...step(w, { ...none, scan: true }, 0.05));
    expect(ev).toContain('won');
    expect(w.won).toBe(true);
  });

  it('man kan inte skanna genom väggar', () => {
    const grid = ['#######', '#..#..#', '#..#..#', '#######'];
    const w = createBloodyWorld(seeded(2), { grid, start: { x: 1, y: 1 }, anomalies: 0, ammoBoxes: 0, medkits: 0 });
    w.anomalies.push({ id: 1, kind: 'clock', x: 4.5, y: 1.5, scanned: false, seed: 0 });
    w.player.x = 2.5; w.player.y = 1.5;
    run(w, 3, { ...none, scan: true, aim: 0 });
    expect(w.anomalies[0].scanned).toBe(false);
  });

  it('pistolen har 12 skott i magasinet, laddar om från reserven', () => {
    const w = make();
    for (let i = 0; i < MAG_SIZE; i++) { expect(shoot(w)).toEqual(['shoot']); w.cooldown = 0; }
    expect(w.ammo).toBe(0);
    expect(shoot(w)).toEqual(['reload']); // tomt magasin laddar om automatiskt
    run(w, RELOAD_TIME + 0.2);
    expect(w.ammo).toBe(MAG_SIZE);
    expect(w.reserve).toBe(START_RESERVE - MAG_SIZE);
  });

  it('utan reserv ger tom pistol "empty"', () => {
    const w = make(); w.ammo = 0; w.reserve = 0;
    expect(shoot(w)).toEqual(['empty']);
    expect(startReload(w)).toEqual([]);
  });

  it('en varelse dör efter fem träffar och lämnar en blodpöl', () => {
    const w = make();
    w.stalkers.push(stalker(6.5, 3.5)); w.grace = 99;
    const ev = [];
    for (let i = 0; i < 5; i++) { shoot(w); w.cooldown = 0; for (let k = 0; k < 20; k++) ev.push(...step(w, none, 0.02)); }
    expect(ev.filter((e) => e === 'hit')).toHaveLength(5);
    expect(ev).toContain('kill');
    expect(w.stalkers).toHaveLength(0);
    expect(w.kills).toBe(1);
    expect(w.decals.some((d) => d.kind === 'pool')).toBe(true);
  });

  it('skott stoppas av väggar', () => {
    const w = make();
    w.stalkers.push(stalker(10.5, 3.5)); w.grace = 99; w.player.angle = Math.PI; // skjuter åt fel håll, in i väggen
    shoot(w); run(w, 2);
    expect(w.stalkers[0].hp).toBe(5);
    expect(w.bullets).toHaveLength(0);
  });

  it('varelser jagar och skadar spelaren; man dör vid 0 hälsa', () => {
    const w = make();
    w.grace = 0; w.nextSpawn = 999;
    w.stalkers.push(stalker(8.5, 3.5));
    const ev = []; for (let t = 0; t < 60 && !w.over; t += 0.05) ev.push(...step(w, none, 0.05));
    expect(ev).toContain('hurt');
    expect(w.over).toBe(true);
    expect(w.won).toBe(false);
    expect(w.player.hp).toBe(0);
  });

  it('man kan fly från en vanlig varelse (den är långsammare)', () => {
    const w = make(); w.grace = 0; w.nextSpawn = 999;
    w.player.x = 7.5; w.stalkers.push(stalker(11.5, 3.5));
    for (let t = 0; t < 1.5; t += 0.05) step(w, { dx: -1, dy: 0, scan: false }, 0.05);
    expect(Math.hypot(w.stalkers[0].x - w.player.x, w.stalkers[0].y - w.player.y)).toBeGreaterThan(5);
  });

  it('nya varelser dyker upp efter en stund', () => {
    const w = createBloodyWorld(seeded(9), { anomalies: 0 });
    run(w, 30, none, 0.1);
    expect(w.stalkers.length).toBeGreaterThan(0);
  });

  it('plocka upp ammo och förband', () => {
    const w = make();
    w.pickups.push({ kind: 'ammo', x: 2.5, y: 3.5 }, { kind: 'medkit', x: 2.5, y: 3.6 });
    w.player.hp = 40;
    step(w, none, 0.05);
    expect(w.reserve).toBeGreaterThan(START_RESERVE);
    expect(w.player.hp).toBe(75);
    expect(w.pickups).toHaveLength(0);
  });

  it('hjälpsikte hittar närmaste synliga varelse', () => {
    const w = make();
    w.stalkers.push(stalker(8.5, 3.5));
    expect(autoAim(w)).toBeCloseTo(0, 3);
  });

  it('skiftklockan går från 02:00', () => {
    const w = make();
    expect(shiftClock(w)).toBe('02:00');
    w.time = 120; // 2 min = 60 spelminuter
    expect(shiftClock(w)).toBe('03:00');
  });
});

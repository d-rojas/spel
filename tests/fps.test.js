import { describe, it, expect } from 'vitest';
import { createFpsWorld, step, shoot, robotsLeft, DIFFICULTIES, FPS_AMMO, ROBOT_COUNT, WAKE_AT, PLAYER_SPEED } from '../src/game/fps.js';
import { distanceMap } from '../src/game/horror.js';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const FIXTURE = [
  '###############', '#.............#', '#.............#', '#.....###.....#', '#.............#',
  '#.............#', '###############',
];
const make = (extra = {}) => createFpsWorld(seeded(2), { grid: FIXTURE, start: { x: 2, y: 2 }, robots: 0, ...extra });
const robot = (x, y) => ({ x, y, alive: true, speedMul: 1, facing: 0 });
const none = { turn: 0, move: 0, strafe: 0 };
const run = (w, seconds, input = none, dt = 0.05) => { for (let t = 0; t < seconds && !w.over; t += dt) step(w, input, dt); };

describe('Läskiga huset (FPS)', () => {
  it('man har 20 skott och banan har sex robotar långt bort', () => {
    expect(FPS_AMMO).toBe(20);
    const w = createFpsWorld(seeded(4));
    expect(w.ammo).toBe(20);
    expect(w.robots).toHaveLength(ROBOT_COUNT);
    const d = distanceMap(w, Math.floor(w.player.x), Math.floor(w.player.y));
    for (const r of w.robots) expect(d[Math.floor(r.y) * w.cols + Math.floor(r.x)]).toBeGreaterThanOrEqual(8);
  });

  it('robotarna står stilla i 20 sekunder', () => {
    const w = make();
    w.robots = [robot(12.5, 2.5)];
    const r = w.robots[0];
    run(w, WAKE_AT - 0.5);
    expect(w.awake).toBe(false);
    expect([r.x, r.y]).toEqual([12.5, 2.5]);
  });

  it('efter 20 sekunder vaknar de och jagar spelaren', () => {
    const w = make();
    w.robots = [robot(12.5, 2.5)];
    const r = w.robots[0];
    let woke = false;
    for (let t = 0; t < WAKE_AT + 1 && !w.over; t += 0.05) if (step(w, none, 0.05).includes('wake')) woke = true;
    expect(woke).toBe(true);
    expect(w.awake).toBe(true);
    const before = Math.hypot(r.x - w.player.x, r.y - w.player.y);
    run(w, 1);
    expect(Math.hypot(r.x - w.player.x, r.y - w.player.y)).toBeLessThan(before);
  });

  it('en robot som kommer fram till spelaren dödar den', () => {
    const w = make();
    w.robots = [robot(12.5, 2.5)];
    for (let i = 0; i < 2000 && !w.over; i++) step(w, none, 0.05);
    expect(w.over).toBe(true);
    expect(w.won).toBe(false);
  });

  it('man hinner fly: spelaren är snabbare än robotarna', () => {
    const corridor = ['#'.repeat(42), '#' + '.'.repeat(40) + '#', '#' + '.'.repeat(40) + '#', '#'.repeat(42)];
    const w = createFpsWorld(seeded(2), { grid: corridor, start: { x: 5, y: 1 }, robots: 0 });
    w.time = WAKE_AT; w.awake = true;
    w.robots = [robot(2.5, 1.5)]; // precis bakom spelaren
    w.player.angle = 0;            // spring bort från roboten
    const gap0 = Math.hypot(w.robots[0].x - w.player.x, w.robots[0].y - w.player.y);
    for (let i = 0; i < 100 && !w.over; i++) step(w, { turn: 0, move: 1, strafe: 0 }, 0.05); // 5 sekunder
    expect(w.over).toBe(false);
    expect(Math.hypot(w.robots[0].x - w.player.x, w.robots[0].y - w.player.y)).toBeGreaterThan(gap0);
    expect(PLAYER_SPEED).toBeGreaterThan(2.3);
  });

  it('ett skott förstör en robot rakt framför (även en som sover)', () => {
    const w = make();
    w.robots = [robot(8.5, 2.5), robot(12.5, 4.5)];
    w.player.angle = 0; // mot höger
    expect(shoot(w)).toEqual(['shoot', 'kill']);
    expect(w.ammo).toBe(19);
    expect(robotsLeft(w)).toBe(1);
    expect(w.kills).toBe(1);
    expect(w.puffs).toHaveLength(1);
  });

  it('skott som missar förbrukar ändå ett skott', () => {
    const w = make();
    w.robots = [robot(8.5, 4.5)];
    w.player.angle = 0;
    expect(shoot(w)).toEqual(['shoot']);
    expect(w.ammo).toBe(19);
    expect(robotsLeft(w)).toBe(1);
  });

  it('väggar stoppar skott: ingen träff genom en vägg', () => {
    const w = make({ start: { x: 3, y: 3 } }); // pelaren (6-8,3) står mellan spelaren och roboten
    w.robots = [robot(10.5, 3.5)];
    w.player.angle = 0;
    expect(shoot(w)).toEqual(['shoot']);
    expect(robotsLeft(w)).toBe(1);
  });

  it('robotar bakom en tittar man inte på träffas inte', () => {
    const w = make();
    w.robots = [robot(0.8, 2.5)];
    w.player.angle = 0;
    expect(shoot(w)).toEqual(['shoot']);
    expect(robotsLeft(w)).toBe(1);
  });

  it('man vinner när den sista roboten förstörs', () => {
    const w = make();
    w.robots = [robot(8.5, 2.5)];
    w.player.angle = 0;
    expect(shoot(w)).toEqual(['shoot', 'kill', 'won']);
    expect(w.won).toBe(true);
    expect(w.over).toBe(true);
  });

  it('tomt magasin ger "empty", och man kan inte skjuta för snabbt', () => {
    const w = make();
    w.robots = [robot(12.5, 4.5)];
    expect(shoot(w)).toEqual(['shoot']);
    expect(shoot(w)).toEqual([]); // kyls av
    w.cooldown = 0; w.ammo = 0;
    expect(shoot(w)).toEqual(['empty']);
    expect(w.ammo).toBe(0);
  });

  it('man styr med svängning och gång, och går inte genom väggar', () => {
    const w = make();
    const a0 = w.player.angle;
    step(w, { turn: 1, move: 0, strafe: 0 }, 0.5);
    expect(w.player.angle).toBeGreaterThan(a0);
    w.player.angle = Math.PI; // mot västra väggen
    for (let i = 0; i < 100; i++) step(w, { turn: 0, move: 1, strafe: 0 }, 0.05);
    expect(w.player.x - w.player.r).toBeGreaterThanOrEqual(1 - 1e-6);
    const w2 = make();
    w2.player.angle = 0;
    const x = w2.player.x;
    step(w2, { turn: 0, move: 1, strafe: 0 }, 0.1);
    expect(w2.player.x).toBeCloseTo(x + PLAYER_SPEED * 0.1, 5);
    step(w2, { turn: 0, move: -1, strafe: 0 }, 0.1);
    expect(w2.player.x).toBeCloseTo(x, 5);
  });

  it('slumpade banor har alltid robotar och en fri startplats', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const w = createFpsWorld(seeded(seed));
      expect(w.robots.length).toBeGreaterThanOrEqual(4);
      expect(robotsLeft(w)).toBe(w.robots.length);
    }
  });

  // ---- svårighetsgrader ----
  const walked = (difficulty) => {
    const w = make({ difficulty });
    w.time = WAKE_AT; w.awake = true;
    w.robots = [robot(12.5, 2.5)];
    const x0 = w.robots[0].x;
    step(w, none, 0.05); // ett steg efter vaknandet
    for (let i = 0; i < 9; i++) step(w, none, 0.05);
    return x0 - w.robots[0].x; // hur långt roboten gått mot spelaren på 0,5 s
  };

  it('Mellan är som förut: 20 skott och robotfart 2,3 rutor/s', () => {
    const w = createFpsWorld(seeded(3));
    expect(w.difficulty).toBe('medium');
    expect(w.ammo).toBe(20);
    expect(w.robotSpeed).toBeCloseTo(2.3, 5);
    expect(DIFFICULTIES.medium).toMatchObject({ label: 'Mellan', speed: 1, ammo: FPS_AMMO });
  });

  it('Lätt: robotarna rör sig långsammare än på Mellan', () => {
    expect(createFpsWorld(seeded(3), { difficulty: 'easy' }).robotSpeed).toBeLessThan(2.3);
    expect(createFpsWorld(seeded(3), { difficulty: 'easy' }).ammo).toBe(20);
    expect(walked('easy')).toBeLessThan(walked('medium'));
  });

  it('Svårt: robotarna är snabbare men man har färre skott', () => {
    const hard = createFpsWorld(seeded(3), { difficulty: 'hard' });
    expect(hard.robotSpeed).toBeGreaterThan(2.3);
    expect(hard.ammo).toBeLessThan(20);
    expect(hard.ammo).toBe(12);
    expect(walked('hard')).toBeGreaterThan(walked('medium'));
  });

  it('även Svårt går att fly från: roboten är långsammare än spelaren', () => {
    // även den snabbaste roboten (fartvariation +10 %) är långsammare än spelaren
    expect(createFpsWorld(seeded(3), { difficulty: 'hard' }).robotSpeed * 1.1).toBeLessThan(PLAYER_SPEED);
  });

  it('okänd svårighetsgrad blir Mellan', () => {
    expect(createFpsWorld(seeded(3), { difficulty: 'omöjligt' }).difficulty).toBe('medium');
  });
});

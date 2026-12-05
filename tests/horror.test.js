import { describe, it, expect } from 'vitest';
import { createWorld, step, isWall, distanceMap, addMonster, nearestMonsterDistance, rayLength, generateMap, shoot, START_AMMO, AMMO_PER_CANDY, SHOTS_TO_KILL, KNOCKBACK, COLS, ROWS, PLAYER_SPEED } from '../src/game/horror.js';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const none = { dx: 0, dy: 0 };
// Fast bana för förutsägbara tester (samma som den ursprungliga).
const FIXTURE = [
  '#################', '#...#.......#...#', '#...#.......#...#', '#...............#', '###.#########.###',
  '#...............#', '#.##.#.....#.##.#', '#.#..#.....#..#.#', '#.##.#######.##.#', '#...............#',
  '#..#.........#..#', '#..#.........#..#', '#################',
];
const fixed = (seed = 1) => createWorld(seeded(seed), { grid: FIXTURE, start: { x: 8, y: 5 } });

describe('horror candy house', () => {
  it('slumpade banor: alla golvrutor går att nå, ytterväggar finns och startplatsen är fri', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld(seeded(seed));
      expect(w.cols).toBe(COLS); expect(w.rows).toBe(ROWS);
      const sx = Math.floor(COLS / 2), sy = Math.floor(ROWS / 2);
      const d = distanceMap(w, sx, sy);
      for (const [x, y] of w.floor) expect(d[y * w.cols + x], `seed ${seed} ${x},${y}`).toBeGreaterThanOrEqual(0);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) expect(isWall(w, sx + dx, sy + dy)).toBe(false);
      for (let x = 0; x < w.cols; x++) { expect(isWall(w, x, 0)).toBe(true); expect(isWall(w, x, w.rows - 1)).toBe(true); }
      for (let y = 0; y < w.rows; y++) { expect(isWall(w, 0, y)).toBe(true); expect(isWall(w, w.cols - 1, y)).toBe(true); }
    }
  });

  it('banan är bredare än hög och olika varje gång, med lagom många väggar', () => {
    expect(COLS).toBeGreaterThan(17);
    const maps = new Set();
    for (let seed = 1; seed <= 30; seed++) {
      const m = generateMap(seeded(seed));
      maps.add(m.join('\n'));
      const walls = m.join('').split('#').length - 1;
      expect(walls / (COLS * ROWS)).toBeGreaterThan(0.2);
      expect(walls / (COLS * ROWS)).toBeLessThan(0.5);
    }
    expect(maps.size).toBe(30);
  });

  it('en ny omgång ger en ny bana', () => {
    const a = createWorld().grid.map((r) => r.join('')).join('');
    const b = createWorld().grid.map((r) => r.join('')).join('');
    expect(a).not.toBe(b);
  });

  it('kartan är rektangulär och omgiven av väggar (fast bana)', () => {
    for (const row of FIXTURE) expect(row).toHaveLength(FIXTURE[0].length);
    const w = fixed();
    for (let x = 0; x < w.cols; x++) { expect(isWall(w, x, 0)).toBe(true); expect(isWall(w, x, w.rows - 1)).toBe(true); }
    for (let y = 0; y < w.rows; y++) { expect(isWall(w, 0, y)).toBe(true); expect(isWall(w, w.cols - 1, y)).toBe(true); }
  });

  it('spelaren rör sig med piltangenterna men går inte genom väggar', () => {
    const w = fixed();
    w.grace = 999;
    const x0 = w.player.x;
    step(w, { dx: 1, dy: 0 }, 0.1);
    expect(w.player.x).toBeCloseTo(x0 + PLAYER_SPEED * 0.1, 5);
    for (let i = 0; i < 400; i++) step(w, { dx: 0, dy: -1 }, 0.05); // rakt uppåt mot väggen
    expect(w.player.y).toBeGreaterThan(0.9);
    expect(w.player.y - w.player.r).toBeGreaterThanOrEqual(1 - 1e-6);
  });

  it('monstren börjar röra sig först efter en kort frist och jagar sedan spelaren', () => {
    const w = fixed(3);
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
    const w = fixed();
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

  it('en stillastående spelare blir till slut fångad (slumpad bana)', () => {
    const w = createWorld(seeded(5));
    for (let i = 0; i < 2000 && !w.over; i++) step(w, none, 0.05);
    expect(w.over).toBe(true);
  });

  it('man kan fly genom att hålla sig i rörelse bort från monstret (spelaren är snabbare)', () => {
    const w = fixed(2);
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
    const w = fixed();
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
    const w = fixed();
    w.grace = 0;
    w.player.x = 1.5; w.player.y = 1.5;
    for (let i = 0; i < 30; i++) { w.nextSpawn = 0; w.monsters.forEach((m) => { m.x = 15.5; m.y = 11.5; }); step(w, none, 0.01); }
    expect(w.monsters.length).toBe(4);
  });

  it('nya monster hamnar långt från spelaren', () => {
    const w = fixed(9);
    for (let i = 0; i < 20; i++) {
      addMonster(w, 8);
      const m = w.monsters.at(-1);
      expect(w.dist[Math.floor(m.y) * w.cols + Math.floor(m.x)]).toBeGreaterThanOrEqual(8);
    }
    expect(nearestMonsterDistance(w)).toBeGreaterThan(1);
  });

  it('ficklampans ljus stoppas av väggar men når långt i öppna rum', () => {
    const w = fixed();
    // Rad 5 är en öppen korridor: långt åt sidorna, väggen på rad 4 rakt upp, väggen på rad 8 rakt ner.
    expect(rayLength(w, 8.5, 5.5, 0, 20)).toBeGreaterThan(6);
    expect(rayLength(w, 8.5, 5.5, 0, 3)).toBe(3);
    expect(rayLength(w, 8.5, 5.5, -Math.PI / 2, 20)).toBeCloseTo(0.5, 1);
    expect(rayLength(w, 8.5, 5.5, Math.PI / 2, 20)).toBeCloseTo(2.5, 1);
  });

  // ---- pistol ----
  const monsterAt = (x, y) => ({ x, y, speedMul: 1, hue: 0, hp: SHOTS_TO_KILL, stun: 0, flash: 0 });
  const faceRight = (w) => { w.player.fx = 1; w.player.fy = 0; };
  const fire = (w) => { const ev = shoot(w); step(w, none, 0.6); return ev; }; // 0.6 s: skottet hinner flyga (även efter knockback) och vapnet kyls av

  it('man börjar med 10 skott och 3 skott krävs per monster', () => {
    expect(START_AMMO).toBe(10);
    expect(SHOTS_TO_KILL).toBe(3);
    expect(fixed().ammo).toBe(10);
  });

  it('ett skott minskar ammunitionen och flyger i riktningen man tittar', () => {
    const w = fixed();
    w.grace = 999; faceRight(w);
    expect(shoot(w)).toEqual(['shoot']);
    expect(w.ammo).toBe(9);
    expect(w.bullets).toHaveLength(1);
    expect(w.bullets[0].vx).toBeGreaterThan(0);
    expect(w.bullets[0].vy).toBe(0);
  });

  it('tre träffar dödar ett monster, färre gör det inte', () => {
    const w = fixed();
    w.grace = 999; faceRight(w);
    w.monsters = [monsterAt(12.5, 5.5)];
    fire(w); fire(w);
    expect(w.monsters).toHaveLength(1);
    expect(w.monsters[0].hp).toBe(1);
    const ev = shoot(w); w.cooldown = 0; step(w, none, 0.6);
    expect(w.monsters).toHaveLength(0);
    expect(w.kills).toBe(1);
    expect(w.ammo).toBe(START_AMMO - 3);
    expect(ev).toEqual(['shoot']);
  });

  it('ett träffat monster slängs 2 rutor bakåt (men inte genom väggar)', () => {
    const w = fixed();
    w.grace = 999; faceRight(w);
    w.monsters = [monsterAt(10.5, 5.5)];
    fire(w);
    expect(KNOCKBACK).toBe(2);
    expect(w.monsters[0].x).toBeCloseTo(12.5, 1);
    expect(w.monsters[0].y).toBeCloseTo(5.5, 5);
    w.monsters[0].x = 14.5; w.cooldown = 0;
    fire(w);
    expect(w.monsters[0].x).toBeLessThan(16); // stoppas av ytterväggen (x=16)
  });

  it('skott stoppas av väggar och missar inte genom dem', () => {
    const w = fixed();
    w.grace = 999;
    w.player.fx = 0; w.player.fy = -1; // upp mot väggen på rad 4
    w.monsters = [monsterAt(8.5, 3.5)]; // bakom väggen
    fire(w);
    expect(w.bullets).toHaveLength(0);
    expect(w.monsters[0].hp).toBe(SHOTS_TO_KILL);
  });

  it('inga skott kvar ger "empty" och ammunitionen blir aldrig negativ', () => {
    const w = fixed();
    w.grace = 999; w.ammo = 0;
    expect(shoot(w)).toEqual(['empty']);
    expect(w.ammo).toBe(0);
    expect(w.bullets).toHaveLength(0);
  });

  it('man kan inte skjuta snabbare än vapnet kyls av', () => {
    const w = fixed();
    w.grace = 999;
    expect(shoot(w)).toEqual(['shoot']);
    expect(shoot(w)).toEqual([]);
    expect(w.ammo).toBe(9);
    step(w, none, 0.3);
    expect(shoot(w)).toEqual(['shoot']);
  });

  it('godis ger 3 skott', () => {
    const w = fixed();
    w.grace = 999;
    const c = w.candies[0];
    w.player.x = c.x + 0.5; w.player.y = c.y + 0.5;
    step(w, none, 0.01);
    expect(w.ammo).toBe(START_AMMO + AMMO_PER_CANDY);
  });

  it('ett träffat monster stannar till en kort stund', () => {
    const w = fixed();
    w.grace = 0; faceRight(w);
    w.monsters = [monsterAt(12.5, 5.5)];
    shoot(w);
    const m = w.monsters[0];
    for (let i = 0; i < 100 && m.hp === 3; i++) step(w, none, 0.02); // tills skottet träffar
    expect(m.hp).toBe(2);
    const x = m.x;
    step(w, none, 0.05); // fortfarande stunnad (0,12 s)
    expect(m.x).toBe(x);
    for (let i = 0; i < 10; i++) step(w, none, 0.05);
    expect(m.x).toBeLessThan(x); // går sedan mot spelaren igen
  });

  it('ett nytt monster kommer snart när alla är dödade', () => {
    const w = fixed();
    w.grace = 0; w.monsters = [];
    for (let i = 0; i < 70; i++) step(w, { dx: 0, dy: 0 }, 0.05);
    expect(w.monsters.length).toBeGreaterThan(0);
  });
});

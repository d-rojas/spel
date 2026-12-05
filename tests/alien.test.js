import { describe, it, expect } from 'vitest';
import { createWorld, step, switchAlien, free, missionText, missionDone, COLORS, CRYSTALS_PER_ALIEN } from '../src/game/alien.js';

const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const empty = (w) => { w.maps = w.maps.map((m) => m.map((r) => r.map(() => false))); };

describe('aliens på månen', () => {
  it('skapar två våningar med utomjordingar, kristaller, trappa och en sovande robot', () => {
    for (let s = 1; s < 20; s++) {
      const w = createWorld(seeded(s));
      expect(w.aliens).toHaveLength(COLORS.length);
      expect(w.crystals).toHaveLength(COLORS.length * CRYSTALS_PER_ALIEN);
      expect(w.robot.awake).toBe(false);
      for (const o of [...w.aliens, ...w.crystals, w.robot]) expect(free(w, o.x, o.y, o.floor)).toBe(true);
      for (const f of [0, 1]) expect(free(w, w.stairs.x, w.stairs.y, f)).toBe(true);
      expect(w.crystals.some((c) => c.floor === 1)).toBe(true);
    }
  });

  it('mellanslag byter aktiv utomjording runt', () => {
    const w = createWorld(seeded());
    expect(switchAlien(w)).toBe(1);
    expect(switchAlien(w)).toBe(2);
    expect(switchAlien(w)).toBe(0);
  });

  it('bara den aktiva utomjordingen rör sig', () => {
    const w = createWorld(seeded());
    empty(w);
    w.aliens.forEach((a, i) => { a.x = 5.5; a.y = 2.5 + i * 2; });
    w.stairs = { x: 15.5, y: 9.5 };
    step(w, 0.1, { dx: 1, dy: 0 });
    expect(w.aliens[0].x).toBeGreaterThan(5.5);
    expect(w.aliens[1].x).toBe(5.5);
  });

  it('kan inte gå genom stenar eller ut ur kartan', () => {
    const w = createWorld(seeded());
    empty(w);
    w.stairs = { x: 15.5, y: 9.5 };
    w.maps[0][3][6] = true;
    w.aliens[0].x = 5.5; w.aliens[0].y = 3.5;
    for (let i = 0; i < 50; i++) step(w, 0.05, { dx: 1, dy: 0 });
    expect(w.aliens[0].x).toBeLessThan(6);
    for (let i = 0; i < 400; i++) step(w, 0.05, { dx: -1, dy: -1 });
    expect(w.aliens[0].x).toBeGreaterThan(0);
    expect(w.aliens[0].y).toBeGreaterThan(0);
  });

  it('plockar bara kristaller i egen färg, på rätt våning, ', () => {
    const w = createWorld(seeded());
    w.stairs = { x: 15.5, y: 9.5 };
    w.robot.x = 0.5; w.robot.y = 0.5;
    w.missions = [{ type: 'gather' }];
    w.crystals = [
      { x: 5.5, y: 5.5, owner: 1, color: COLORS[1], floor: 0 },
      { x: 5.5, y: 5.5, owner: 0, color: COLORS[0], floor: 1 },
      { x: 5.5, y: 5.5, owner: 0, color: COLORS[0], floor: 0 },
    ];
    w.aliens[0].x = 5.5; w.aliens[0].y = 5.5;
    expect(step(w, 0.01)).toEqual(['crystal']);
    expect(w.crystals).toHaveLength(2);
    w.aliens[0].floor = 1;
    expect(step(w, 0.01)).toEqual(['crystal']);
    w.aliens[0].floor = 0;
    switchAlien(w);
    w.aliens[1].x = 5.5; w.aliens[1].y = 5.5;
    expect(step(w, 0.01)).toEqual(['crystal']);
    expect(w.crystals).toHaveLength(0);
  });

  it('trappan tar utomjordingen upp och ner, en gång per besök', () => {
    const w = createWorld(seeded());
    w.stairs = { x: 5.5, y: 5.5 };
    w.aliens[0].x = 5.5; w.aliens[0].y = 5.5; w.aliens[0].floor = 0; w.aliens[0].onStairs = false;
    expect(step(w, 0.01)).toContain('stairs');
    expect(w.aliens[0].floor).toBe(1);
    step(w, 0.01); step(w, 0.01);
    expect(w.aliens[0].floor).toBe(1); // står kvar på trappan utan att åka tillbaka
    w.aliens[0].x = 9.5; step(w, 0.01); w.aliens[0].x = 5.5;
    step(w, 0.01);
    expect(w.aliens[0].floor).toBe(0);
  });

  it('roboten vaknar av mellanslag på nedre våningen men inte på övre', () => {
    const w = createWorld(seeded());
    w.aliens[0].floor = 1;
    switchAlien(w);
    expect(w.robot.awake).toBe(false);
    switchAlien(w); // utomjording 1 står nere
    expect(w.robot.awake).toBe(true);
  });

  it('en vaken robot jagar den som är nere, fångar den och somnar om', () => {
    const w = createWorld(seeded());
    empty(w);
    w.stairs = { x: 15.5, y: 9.5 };
    w.aliens.forEach((a, i) => { a.x = 8.5; a.y = 5.5; a.sx = 1.5; a.sy = 1.5 + i; });
    Object.assign(w.robot, { x: 3.5, y: 5.5, hx: 3.5, hy: 5.5, awake: true });
    let caught = false;
    for (let i = 0; i < 200 && !caught; i++) caught = step(w, 0.05).includes('caught');
    expect(caught).toBe(true);
    expect(w.robot.awake).toBe(false);
    expect([w.aliens[0].x, w.aliens[0].y]).toEqual([1.5, 1.5]);
  });

  it('roboten rör sig inte när den aktiva är på övre våningen', () => {
    const w = createWorld(seeded());
    w.robot.awake = true; w.aliens[0].floor = 1; w.aliens[0].onStairs = true;
    const { x, y } = w.robot;
    step(w, 0.2);
    expect([w.robot.x, w.robot.y]).toEqual([x, y]);
  });
});

describe('trappan blockerar aldrig vägen', () => {
  it('alla andra rutor på båda våningarna hänger ihop utan trappans ruta', () => {
    for (let s = 1; s < 60; s++) {
      const w = createWorld(seeded(s));
      const sx = Math.floor(w.stairs.x), sy = Math.floor(w.stairs.y);
      for (const rocks of w.maps) {
        const seen = new Set(), open = [];
        for (let y = 0; y < rocks.length; y++) for (let x = 0; x < rocks[0].length; x++) if (!rocks[y][x] && (x !== sx || y !== sy)) open.push([x, y]);
        const q = [open[0]]; seen.add(open[0].join());
        while (q.length) {
          const [x, y] = q.pop();
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || ny >= rocks.length || nx >= rocks[0].length || rocks[ny][nx] || (nx === sx && ny === sy) || seen.has(nx + ',' + ny)) continue;
            seen.add(nx + ',' + ny); q.push([nx, ny]);
          }
        }
        expect(seen.size).toBe(open.length);
      }
    }
  });
});

describe('drottningen och uppdragen', () => {
  it('ger tre olika uppdrag med text, och drottningen står på övre våningen', () => {
    for (let s = 1; s < 30; s++) {
      const w = createWorld(seeded(s));
      expect(w.missions).toHaveLength(3);
      expect(new Set(w.missions.map(missionText)).size).toBe(3);
      expect(w.queen.floor).toBe(1);
      expect(free(w, w.queen.x, w.queen.y, 1)).toBe(true);
      expect(w.missionDone).toBe(false);
    }
  });

  it('klart uppdrag måste rapporteras till drottningen innan nästa ges; sista ger vinst', () => {
    const w = createWorld(seeded());
    w.stairs = { x: 15.5, y: 9.5 };
    w.robot.awake = false;
    w.missions = [{ type: 'color', owner: 0 }, { type: 'gather' }];
    w.crystals = [{ x: 2.5, y: 2.5, owner: 0, color: COLORS[0], floor: 0 }, { x: 9.5, y: 9.5, owner: 1, color: COLORS[1], floor: 0 }];
    w.aliens.forEach((a) => { a.x = 2.5; a.y = 2.5; a.floor = 0; });
    expect(step(w, 0.01)).toEqual(['crystal', 'mission']);
    expect(w.missionDone).toBe(true);
    expect(w.mi).toBe(0);
    w.aliens[0].floor = 1; w.queen = { x: 6.5, y: 6.5, floor: 1 };
    w.aliens[0].x = 6.5; w.aliens[0].y = 6.5;
    expect(step(w, 0.01)).toEqual(['newmission']);
    expect(w.mi).toBe(1);
    w.aliens.forEach((a) => { a.floor = 1; });
    expect(missionDone(w, w.missions[1])).toBe(true);
    expect(step(w, 0.01)).toEqual(['mission', 'win']);
    expect(w.won).toBe(true);
  });

  it('uppdrag utan att nå drottningen vinner inte', () => {
    const w = createWorld(seeded());
    w.missions = [{ type: 'gather' }];
    w.aliens.forEach((a) => { a.floor = 1; });
    w.queen = { x: 15.5, y: 9.5, floor: 1 };
    w.aliens[0].x = 1.5; w.aliens[0].y = 1.5; w.robot.awake = false;
    step(w, 0.01);
    expect(w.won).toBe(false);
    expect(w.missionDone).toBe(true);
  });
});

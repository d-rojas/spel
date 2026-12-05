import { createAudio } from './audio.js';
import { createWorld, step, switchAlien, missionText, COLS, ROWS, RADIUS, COLORS } from '../game/alien.js';

// Aliens på månen: tre utomjordingar, mellanslag byter vem man styr. Samla kristaller i samma färg som utomjordingen.
export function mount(root) {
  root.innerHTML = `
  <div class="alien">
    <canvas id="acanvas" aria-label="Aliens på månen"></canvas>
    <div class="hud">
      <span id="atime">⏱ 0 s</span>
      <span id="acount">💎 0/12</span>
      <span id="afloor">⬇️ Nere</span>
      <button id="amute" type="button" aria-label="Ljud av/på">🔊</button>
    </div>
    <div id="aqueen" class="queenbar"></div>
    <div id="astart" class="hover">
      <h2>👽 Aliens på månen</h2>
      <p>Tre utomjordingar har landat på månen!<br>👑 Drottningen på övre våningen ger er uppdrag. Klarar ni ett uppdrag går ni till henne för nästa.<br>Varje utomjording tar bara kristaller i sin egen färg.</p>
      <p class="keys">Piltangenter ⬆️⬇️⬅️➡️ flyttar utomjordingen<br>Gå in i trappan 🪜 för att byta våning<br>Mellanslag byter vem du styr 🔁 – men det väcker roboten 🤖 som sover på nedre våningen!</p>
      <button id="ago" type="button">Starta</button>
    </div>
    <div id="aover" class="hover" hidden>
      <h2>Bra jobbat! 🚀</h2>
      <p id="aresult"></p>
      <button id="aretry" type="button">Spela igen</button>
    </div>
    <button class="fire" id="aswitch" type="button" aria-label="Byt utomjording">🔁</button>
    <div class="dpad" aria-label="Styrkors">
      <button data-k="up" type="button">▲</button>
      <button data-k="left" type="button">◀</button>
      <button data-k="down" type="button">▼</button>
      <button data-k="right" type="button">▶</button>
    </div>
  </div>`;

  const $ = (s) => root.querySelector(s);
  const canvas = $('#acanvas');
  const ctx = canvas.getContext('2d');
  let world = createWorld();
  window.__alien = { get world() { return world; } }; // för felsökning och tester
  let started = false, raf = 0, last = 0, ts = 40, ox = 0, oy = 0, dpr = 1;
  const stars = Array.from({ length: 70 }, (_, i) => [(i * 97 % 100) / 100, (i * 53 % 100) / 100, 0.5 + (i % 3) * 0.5]);
  const craters = Array.from({ length: 14 }, (_, i) => [(i * 37 % 16) + 0.5, (i * 61 % 10) + 0.5, 0.25 + (i % 4) * 0.12]);

  const audio = createAudio();
  const tone = (...a) => audio.tone(...a);
  function sound(ev) {
    if (ev === 'crystal') { tone(880, 0.1, 'triangle', 0.18); setTimeout(() => tone(1320, 0.14, 'triangle', 0.18), 70); }
    if (ev === 'switch') tone(300, 0.12, 'square', 0.12, 600);
    if (ev === 'stairs') { tone(330, 0.08, 'triangle', 0.15); setTimeout(() => tone(440, 0.08, 'triangle', 0.15), 80); setTimeout(() => tone(550, 0.1, 'triangle', 0.15), 160); }
    if (ev === 'mission') [660, 880].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.2), i * 130));
    if (ev === 'newmission') [440, 554, 659].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'square', 0.12), i * 90));
    if (ev === 'wake') tone(90, 0.7, 'sawtooth', 0.25, 220);
    if (ev === 'caught') tone(200, 0.5, 'square', 0.25, 50);
    if (ev === 'win') [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.2), i * 120));
  }

  // ---------- Styrning ----------
  const keys = new Set();
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
  function doSwitch() {
    if (!started || world.won) return;
    const was = world.robot.awake;
    switchAlien(world);
    sound('switch');
    if (!was && world.robot.awake) sound('wake');
  }
  function onKeyDown(e) {
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      if (!started) start();
      else if (!e.repeat) doSwitch();
      return;
    }
    const k = KEYMAP[e.key];
    if (!k) { if (e.key === 'Enter' && !started) { e.preventDefault(); start(); } return; }
    e.preventDefault();
    if (!started) { start(); return; }
    keys.add(k);
  }
  const onKeyUp = (e) => { const k = KEYMAP[e.key]; if (k) keys.delete(k); };
  const onBlur = () => keys.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  for (const b of root.querySelectorAll('.dpad button')) {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (started) keys.add(k); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(k));
  }
  $('#aswitch').addEventListener('pointerdown', (e) => { e.preventDefault(); doSwitch(); });
  $('#amute').addEventListener('click', () => { $('#amute').textContent = audio.toggleMute() ? '🔇' : '🔊'; });

  function start() {
    audio.init();
    world = createWorld();
    started = true;
    keys.clear();
    $('#astart').hidden = true;
    $('#aover').hidden = true;
  }
  $('#ago').addEventListener('click', start);
  $('#aretry').addEventListener('click', start);

  // ---------- Rendering ----------
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = canvas;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ts = Math.max(16, Math.floor(Math.min(w / COLS, h / ROWS)));
    ox = Math.round((w - COLS * ts) / 2);
    oy = Math.round((h - ROWS * ts) / 2);
  }
  window.addEventListener('resize', resize);

  function drawAlien(a, t, active) {
    const cx = ox + a.x * ts, cy = oy + a.y * ts + (active ? Math.sin(t * 8) * ts * 0.03 : 0);
    ctx.save(); ctx.translate(cx, cy);
    if (active) { // ring + pil runt den aktiva
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(0, 0, ts * 0.5, t * 2, t * 2 + 6.28); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, -ts * 0.78 + Math.sin(t * 5) * 3); ctx.lineTo(-ts * 0.12, -ts * 0.95 + Math.sin(t * 5) * 3); ctx.lineTo(ts * 0.12, -ts * 0.95 + Math.sin(t * 5) * 3); ctx.fill();
    }
    ctx.fillStyle = a.color;
    ctx.beginPath(); ctx.ellipse(0, 0, RADIUS * ts, RADIUS * ts * 1.05, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = a.color; ctx.lineWidth = 2; // antenner
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * ts * 0.12, -ts * 0.3); ctx.lineTo(s * ts * 0.22, -ts * 0.5); ctx.stroke(); ctx.beginPath(); ctx.arc(s * ts * 0.22, -ts * 0.52, ts * 0.05, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fff';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * ts * 0.13, -ts * 0.04, ts * 0.1, ts * 0.13, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#102';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * ts * 0.13 + a.face * ts * 0.03, -ts * 0.02, ts * 0.045, 0, 7); ctx.fill(); }
    ctx.restore();
  }

  function drawCrystal(c, t) {
    const cx = ox + c.x * ts, cy = oy + c.y * ts + Math.sin(t * 3 + c.x) * ts * 0.04, r = ts * 0.26;
    ctx.save(); ctx.translate(cx, cy);
    ctx.shadowColor = c.color; ctx.shadowBlur = 10;
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.moveTo(0, -r * 1.2); ctx.lineTo(r, 0); ctx.lineTo(0, r * 1.2); ctx.lineTo(-r, 0); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff6';
    ctx.beginPath(); ctx.moveTo(0, -r * 1.2); ctx.lineTo(r * 0.4, -r * 0.1); ctx.lineTo(0, r * 0.2); ctx.lineTo(-r * 0.5, -r * 0.1); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawRobot(r, t) {
    const cx = ox + r.x * ts, cy = oy + r.y * ts, b = r.awake ? Math.sin(t * 10) * ts * 0.03 : 0;
    ctx.save(); ctx.translate(cx, cy + b);
    ctx.fillStyle = r.awake ? '#d94848' : '#7c8794';
    ctx.beginPath(); ctx.roundRect(-ts * 0.32, -ts * 0.3, ts * 0.64, ts * 0.6, ts * 0.1); ctx.fill();
    ctx.strokeStyle = '#444'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -ts * 0.3); ctx.lineTo(0, -ts * 0.46); ctx.stroke();
    ctx.fillStyle = r.awake ? '#ff0' : '#aab'; ctx.beginPath(); ctx.arc(0, -ts * 0.48, ts * 0.05, 0, 7); ctx.fill();
    if (r.awake) {
      ctx.fillStyle = '#ff0';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * ts * 0.14, -ts * 0.08, ts * 0.08, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#222'; ctx.fillRect(-ts * 0.18, ts * 0.1, ts * 0.36, ts * 0.06);
    } else {
      ctx.strokeStyle = '#222'; ctx.lineWidth = 2;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * ts * 0.22, -ts * 0.08); ctx.lineTo(s * ts * 0.06, -ts * 0.08); ctx.stroke(); }
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(ts * 0.3)}px sans-serif`;
      const z = (t * 1.5) % 1;
      ctx.globalAlpha = 1 - z; ctx.fillText('z', ts * 0.25, -ts * 0.35 - z * ts * 0.3); ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawQueen(q, t) {
    const cx = ox + q.x * ts, cy = oy + q.y * ts, b = Math.sin(t * 3) * ts * 0.02;
    ctx.save(); ctx.translate(cx, cy + b);
    ctx.fillStyle = '#b3379b'; // klänning
    ctx.beginPath(); ctx.moveTo(-ts * 0.2, -ts * 0.05); ctx.lineTo(ts * 0.2, -ts * 0.05); ctx.lineTo(ts * 0.4, ts * 0.4); ctx.lineTo(-ts * 0.4, ts * 0.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff7ae0'; ctx.beginPath(); ctx.ellipse(0, -ts * 0.15, ts * 0.3, ts * 0.32, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * ts * 0.12, -ts * 0.15, ts * 0.08, ts * 0.11, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#102';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * ts * 0.12, -ts * 0.13, ts * 0.04, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ffd23f'; // krona
    ctx.beginPath(); ctx.moveTo(-ts * 0.22, -ts * 0.38); ctx.lineTo(-ts * 0.24, -ts * 0.62); ctx.lineTo(-ts * 0.1, -ts * 0.5); ctx.lineTo(0, -ts * 0.68); ctx.lineTo(ts * 0.1, -ts * 0.5); ctx.lineTo(ts * 0.24, -ts * 0.62); ctx.lineTo(ts * 0.22, -ts * 0.38); ctx.closePath(); ctx.fill();
    if (world.missionDone) { // "kom hit!"
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(ts * 0.3, -ts * 0.95, ts * 0.5, ts * 0.4, ts * 0.12); ctx.fill();
      ctx.fillStyle = '#c0302f'; ctx.font = `bold ${Math.round(ts * 0.34)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('!', ts * 0.55, -ts * 0.63); ctx.textAlign = 'start';
    }
    ctx.restore();
  }

  function drawStairs(floor) {
    const px = ox + (world.stairs.x - 0.5) * ts, py = oy + (world.stairs.y - 0.5) * ts;
    ctx.fillStyle = '#5b4a35'; ctx.fillRect(px, py, ts, ts);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#c9a46b' : '#e2c48d';
      ctx.fillRect(px + ts * 0.08, py + ts * (0.08 + i * 0.22), ts * 0.84, ts * 0.18);
    }
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(ts * 0.3)}px sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(floor === 0 ? '⬆' : '⬇', px + ts / 2, py + ts * 0.62); ctx.textAlign = 'start';
  }

  function draw(t) {
    const W = canvas.width / dpr, H = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const [sx, sy, sz] of stars) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 2 + sx * 20); ctx.fillRect(sx * W, sy * H, sz, sz); }
    ctx.globalAlpha = 1;
    // månytan
    const floor = world.aliens[world.active].floor;
    ctx.fillStyle = floor === 0 ? '#9a9aa8' : '#7f93b8'; ctx.fillRect(ox, oy, COLS * ts, ROWS * ts);
    ctx.fillStyle = floor === 0 ? '#8a8a98' : '#6f83a8';
    for (const [cx, cy, cr] of craters) { ctx.beginPath(); ctx.arc(ox + cx * ts, oy + cy * ts, cr * ts, 0, 7); ctx.fill(); }
    // stenar
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (!world.maps[floor][y][x]) continue;
      const px = ox + x * ts, py = oy + y * ts;
      ctx.fillStyle = '#4a4a58'; ctx.beginPath(); ctx.roundRect(px + ts * 0.04, py + ts * 0.08, ts * 0.92, ts * 0.88, ts * 0.3); ctx.fill();
      ctx.fillStyle = '#6a6a7a'; ctx.beginPath(); ctx.roundRect(px + ts * 0.14, py + ts * 0.14, ts * 0.5, ts * 0.3, ts * 0.15); ctx.fill();
    }
    drawStairs(floor);
    for (const c of world.crystals) if (c.floor === floor) drawCrystal(c, t);
    if (world.queen.floor === floor) drawQueen(world.queen, t);
    if (world.robot.floor === floor) drawRobot(world.robot, t);
    world.aliens.forEach((a, i) => { if (i !== world.active && a.floor === floor) drawAlien(a, t, false); });
    drawAlien(world.aliens[world.active], t, true);
    // jordklot i hörnet
    ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.arc(W - 28, 28, 14, 0, 7); ctx.fill();
    ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(W - 32, 26, 6, 0, 7); ctx.fill();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (started && !world.won) {
      const input = { dx: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0), dy: (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) };
      for (const ev of step(world, dt, input)) {
        sound(ev);
        if (ev === 'win') {
          started = false;
          $('#aresult').textContent = `Drottningen är nöjd! Alla uppdrag klara på ${Math.round(world.time)} sekunder.`;
          $('#aover').hidden = false;
        }
      }
    }
    $('#atime').textContent = `⏱ ${Math.floor(world.time)} s`;
    $('#acount').textContent = `💎 ${world.collected}/${world.total}`;
    const qb = $('#aqueen');
    qb.textContent = world.missionDone ? '👑 Uppdraget är klart! Gå upp till drottningen och rapportera.' : `👑 Uppdrag ${world.mi + 1}/${world.missions.length}: ${missionText(world.missions[world.mi])}`;
    qb.classList.toggle('done', world.missionDone);
    $('#afloor').textContent = world.aliens[world.active].floor === 0 ? '⬇️ Nere' : '⬆️ Uppe';
    $('#acount').style.color = COLORS[world.active];
    draw(now / 1000);
  }

  resize();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', resize);
    audio.close();
    delete window.__alien;
  };
}

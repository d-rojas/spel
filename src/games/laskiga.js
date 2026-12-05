import { createFpsWorld, step, shoot, robotsLeft, DIFFICULTIES, FPS_AMMO, WAKE_AT, ROBOT_COUNT } from '../game/fps.js';
import { createAudio } from './audio.js';

const FOV_PLANE = 0.8;      // kameraplanets längd (≈77° synfält)
const COL_W = 2;            // bredd på varje raycast-kolumn i skärmpixlar
const FOG_DIST = 9;         // hur långt man ser innan allt är svart
const TEX = 64;
const LEVEL_NOTES = { easy: 'Långsammare robotar', medium: 'Normal fart', hard: 'Snabbare robotar' };
const levelKey = 'spel.fps.level';
const savedLevel = () => { try { const v = localStorage.getItem(levelKey); return DIFFICULTIES[v] ? v : 'medium'; } catch { return 'medium'; } };

// Stenvägg med fogar, sprickor och mossa, ritad en gång.
function makeWallTexture() {
  const c = document.createElement('canvas'); c.width = c.height = TEX;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2a33'; g.fillRect(0, 0, TEX, TEX);
  const rowH = TEX / 4;
  for (let r = 0; r < 4; r++) {
    const off = r % 2 ? TEX / 4 : 0;
    for (let b = -1; b < 3; b++) {
      const x = off + b * (TEX / 2);
      const shade = 70 + ((r * 31 + b * 17 + 40) % 28);
      g.fillStyle = `rgb(${shade},${shade},${shade + 12})`;
      g.fillRect(x + 1, r * rowH + 1, TEX / 2 - 2, rowH - 2);
      g.fillStyle = '#ffffff12'; g.fillRect(x + 1, r * rowH + 1, TEX / 2 - 2, 2);
    }
  }
  g.fillStyle = '#3f6b3f88'; // mossa
  for (const [x, y, r] of [[10, 58, 8], [44, 61, 7], [28, 8, 5], [58, 40, 6]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.strokeStyle = '#15151c'; g.lineWidth = 1.2; // spricka
  g.beginPath(); g.moveTo(20, 4); g.lineTo(24, 20); g.lineTo(19, 34); g.lineTo(26, 50); g.stroke();
  return c;
}

// Robot sedd framifrån: sovande (mörka ögon, armar nedåt) eller vaken (röda ögon, kniv i handen).
function makeRobot(awake) {
  const c = document.createElement('canvas'); c.width = 96; c.height = 128;
  const g = c.getContext('2d');
  const metal = g.createLinearGradient(0, 0, 96, 0);
  metal.addColorStop(0, '#6b7280'); metal.addColorStop(0.5, '#cbd5e1'); metal.addColorStop(1, '#6b7280');
  g.fillStyle = metal;
  g.fillRect(34, 20, 28, 26);               // huvud
  g.fillRect(22, 50, 52, 42);               // bål
  g.fillRect(28, 94, 14, 32); g.fillRect(54, 94, 14, 32); // ben
  g.fillStyle = '#374151'; g.fillRect(26, 120, 20, 8); g.fillRect(50, 120, 20, 8); // fötter
  g.fillStyle = metal;
  g.fillRect(46, 8, 4, 12); g.beginPath(); g.arc(48, 7, 4, 0, 7); g.fillStyle = awake ? '#ff3030' : '#445'; g.fill(); // antenn
  g.fillStyle = '#4b5563'; g.fillRect(14, 52, 8, 34); // vänster arm
  if (awake) { // höger arm lyft med kniv
    g.fillStyle = '#4b5563'; g.save(); g.translate(74, 54); g.rotate(-0.5); g.fillRect(0, -30, 8, 36); g.restore();
    g.fillStyle = '#f1f5f9'; g.beginPath(); g.moveTo(84, 8); g.lineTo(92, 2); g.lineTo(88, 34); g.lineTo(80, 34); g.closePath(); g.fill(); // kniv
    g.fillStyle = '#7c2d12'; g.fillRect(79, 33, 10, 8);
  } else { g.fillStyle = '#4b5563'; g.fillRect(74, 52, 8, 34); }
  g.fillStyle = '#0b1220'; g.fillRect(38, 26, 20, 10); // visir
  g.fillStyle = awake ? '#ff3030' : '#2a6f7a';
  g.fillRect(41, 29, 5, 4); g.fillRect(50, 29, 5, 4); // ögon
  g.fillStyle = '#111827'; for (let i = 0; i < 4; i++) g.fillRect(26, 58 + i * 8, 44, 2); // bålets spår
  return c;
}

export function mount(root) {
  root.innerHTML = `
    <div class="horror fps">
      <canvas id="fcanvas" aria-label="Läskiga huset"></canvas>
      <div class="hud">
        <span id="ftimer">🤖 vaknar om ${WAKE_AT} s</span>
        <span id="frobots">🤖 ${ROBOT_COUNT}</span>
        <span id="fammo" class="ammo" title="Skott kvar">🔫 ${FPS_AMMO}</span>
        <button id="fmute" type="button" aria-label="Ljud av/på">🔊</button>
      </div>
      <canvas id="fradar" class="radar" aria-label="Radar som visar robotar i närheten"></canvas>
      <div id="fbanner" class="banner" hidden>🤖🔪 ROBOTARNA HAR VAKNAT!</div>
      <div id="fstart" class="hover">
        <h2>👻 Läskiga huset</h2>
        <p>Robotarna står stilla i ${WAKE_AT} sekunder.<br>Sedan vaknar de, tar fram knivar och jagar dig!</p>
        <p class="keys">⬆️⬇️ gå · ⬅️➡️ titta runt · A/D sidosteg<br>Mellanslag eller klick skjuter 🔫 · ett skott förstör en robot</p>
        <p class="pick">Välj svårighetsgrad:</p>
        <div class="levels">
          ${Object.entries(DIFFICULTIES).map(([id, d], i) => `<button type="button" class="level" data-level="${id}"><strong>${d.label}</strong><small>${LEVEL_NOTES[id]}<br>${d.ammo} skott</small><kbd>${i + 1}</kbd></button>`).join('')}
        </div>
      </div>
      <div id="fover" class="hover" hidden>
        <h2 id="ftitle"></h2>
        <p id="fresult"></p>
        <button id="fretry" type="button">Försök igen</button>
        <button id="fchange" type="button" class="secondary">Byt svårighet</button>
      </div>
      <button class="fire" id="ffire" type="button" aria-label="Skjut">🔫</button>
      <div class="dpad" aria-label="Styrkors">
        <button data-k="up" type="button">▲</button>
        <button data-k="left" type="button">◀</button>
        <button data-k="down" type="button">▼</button>
        <button data-k="right" type="button">▶</button>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const canvas = $('#fcanvas');
  const ctx = canvas.getContext('2d');
  const audio = createAudio();
  const wallTex = makeWallTexture();
  const robotAsleep = makeRobot(false), robotAwake = makeRobot(true);

  let world = createFpsWorld();
  window.__fps = { get world() { return world; } }; // för felsökning och automatiska tester
  let started = false;
  let difficulty = savedLevel();
  let muzzle = 0, wakeFlash = 0, hurt = 0, bannerT = 0, hitMark = 0, nextBeat = 0;
  let zbuf = [];
  const keys = new Set();
  let mouseLook = 0;

  // ---------- Styrning ----------
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', W: 'up', s: 'down', S: 'down', a: 'strafeL', A: 'strafeL', d: 'strafeR', D: 'strafeR' };

  function sound(ev) {
    if (ev === 'shoot') audio.tone(520, 0.1, 'square', 0.2, 80);
    if (ev === 'kill') { audio.tone(300, 0.4, 'sawtooth', 0.25, 50); audio.tone(900, 0.2, 'square', 0.12, 200); }
    if (ev === 'empty') audio.tone(90, 0.05, 'square', 0.12);
    if (ev === 'wake') { for (let i = 0; i < 4; i++) setTimeout(() => audio.tone(i % 2 ? 660 : 440, 0.18, 'square', 0.18), i * 200); }
    if (ev === 'eaten') { audio.tone(220, 0.9, 'sawtooth', 0.35, 40); audio.tone(1200, 0.25, 'square', 0.2, 300); }
    if (ev === 'won') { audio.tone(520, 0.15, 'triangle', 0.2); setTimeout(() => audio.tone(780, 0.2, 'triangle', 0.2), 150); setTimeout(() => audio.tone(1040, 0.3, 'triangle', 0.2), 320); }
  }

  function fire() {
    if (!started || world.over) return;
    for (const ev of shoot(world)) {
      sound(ev);
      if (ev === 'shoot') muzzle = 0.09;
      if (ev === 'kill') hitMark = 0.25;
      if (ev === 'won' || ev === 'kill') continue;
    }
    if (world.over && world.won) finish();
  }

  function onKeyDown(e) {
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      if (!started) start(); else if (!e.repeat) fire();
      return;
    }
    if (!started) {
      const level = { 1: 'easy', 2: 'medium', 3: 'hard' }[e.key];
      if (level) { e.preventDefault(); start(level); }
      else if (e.key === 'Enter') { e.preventDefault(); start(); }
      return;
    }
    const k = KEYMAP[e.key];
    if (!k) return;
    e.preventDefault();
    keys.add(k);
  }
  const onKeyUp = (e) => { const k = KEYMAP[e.key]; if (k) keys.delete(k); };
  const onBlur = () => keys.clear();
  const onMouseMove = (e) => { if (document.pointerLockElement === canvas) mouseLook += e.movementX * 0.0025; };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', (e) => {
    if (!started || world.over) return;
    if (document.pointerLockElement !== canvas && e.pointerType !== 'touch') { try { canvas.requestPointerLock(); } catch { /* ignoreras */ } }
    fire();
  });
  for (const b of root.querySelectorAll('.dpad button')) {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (started) keys.add(k); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(k));
  }
  $('#ffire').addEventListener('pointerdown', (e) => { e.preventDefault(); fire(); });
  $('#fmute').addEventListener('click', () => { $('#fmute').textContent = audio.toggleMute() ? '🔇' : '🔊'; });

  function start(level = difficulty) {
    difficulty = DIFFICULTIES[level] ? level : 'medium';
    try { localStorage.setItem(levelKey, difficulty); } catch { /* ignoreras */ }
    audio.init();
    audio.startMusic('robots');
    world = createFpsWorld(Math.random, { difficulty });
    started = true;
    keys.clear();
    muzzle = wakeFlash = hurt = bannerT = hitMark = 0;
    $('#fstart').hidden = true;
    $('#fover').hidden = true;
    $('#fbanner').hidden = true;
  }
  for (const b of root.querySelectorAll('.level')) b.addEventListener('click', () => start(b.dataset.level));
  $('#fretry').addEventListener('click', () => start());
  $('#fchange').addEventListener('click', () => { // tillbaka till nivåvalet
    started = false;
    $('#fover').hidden = true;
    $('#fstart').hidden = false;
    markLevel();
  });
  function markLevel() { for (const b of root.querySelectorAll('.level')) b.classList.toggle('current', b.dataset.level === difficulty); }
  markLevel();

  function finish() {
    audio.stopMusic();
    try { document.exitPointerLock(); } catch { /* ignoreras */ }
    keys.clear();
    const secs = Math.floor(world.time);
    $('#ftitle').textContent = world.won ? 'Du klarade dig! 🎉' : 'Roboten tog dig! 🤖🔪';
    $('#fresult').textContent = world.won
      ? `Alla robotar är förstörda efter ${secs} s med ${world.ammo} skott kvar. (${DIFFICULTIES[difficulty].label})`
      : `Du överlevde ${secs} s och förstörde ${world.kills} av ${world.robots.length} robotar. (${DIFFICULTIES[difficulty].label})`;
    $('#fover').hidden = false;
  }

  // ---------- Rendering (raycasting) ----------
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
  }
  window.addEventListener('resize', resize);

  // Projicerar en punkt i banan till skärmen: returnerar { x, depth } eller null om den är bakom spelaren.
  function project(px, py, W) {
    const p = world.player, dx = px - p.x, dy = py - p.y;
    const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
    const depth = dx * cos + dy * sin;
    if (depth < 0.15) return null;
    const lateral = -dx * sin + dy * cos;
    return { x: (W / 2) * (1 + lateral / (FOV_PLANE * depth)), depth };
  }

  function drawWorld(t) {
    const W = canvas.width / (window.devicePixelRatio || 1), H = canvas.height / (window.devicePixelRatio || 1);
    ctx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    // Tak och golv med dimma mot horisonten
    const sky = ctx.createLinearGradient(0, 0, 0, H / 2);
    sky.addColorStop(0, '#0b0813'); sky.addColorStop(1, '#030206');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H / 2);
    const floor = ctx.createLinearGradient(0, H / 2, 0, H);
    floor.addColorStop(0, '#030206'); floor.addColorStop(1, '#241810');
    ctx.fillStyle = floor; ctx.fillRect(0, H / 2, W, H / 2);

    const p = world.player;
    const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
    const planeX = -dirY * FOV_PLANE, planeY = dirX * FOV_PLANE;
    const N = Math.ceil(W / COL_W);
    zbuf = new Array(N);
    const flicker = 1 + Math.sin(t * 11) * 0.03;

    for (let i = 0; i < N; i++) {
      const camX = (2 * i) / N - 1;
      const rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      let mx = Math.floor(p.x), my = Math.floor(p.y);
      const ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
      let stepX, stepY, sideX, sideY;
      if (rdx < 0) { stepX = -1; sideX = (p.x - mx) * ddx; } else { stepX = 1; sideX = (mx + 1 - p.x) * ddx; }
      if (rdy < 0) { stepY = -1; sideY = (p.y - my) * ddy; } else { stepY = 1; sideY = (my + 1 - p.y) * ddy; }
      let side = 0;
      for (let n = 0; n < 64; n++) {
        if (sideX < sideY) { sideX += ddx; mx += stepX; side = 0; } else { sideY += ddy; my += stepY; side = 1; }
        if (world.grid[my]?.[mx] === '#' || world.grid[my]?.[mx] === undefined) break;
      }
      const dist = Math.max(0.05, side === 0 ? sideX - ddx : sideY - ddy);
      zbuf[i] = dist;
      const lineH = H / dist;
      const top = H / 2 - lineH / 2;
      let wallX = side === 0 ? p.y + dist * rdy : p.x + dist * rdx;
      wallX -= Math.floor(wallX);
      let tx = Math.floor(wallX * TEX);
      if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) tx = TEX - tx - 1;
      ctx.drawImage(wallTex, tx, 0, 1, TEX, i * COL_W, top, COL_W, lineH);
      const fog = Math.min(1, Math.pow((dist * flicker) / FOG_DIST, 1.15) + (side ? 0.18 : 0));
      ctx.fillStyle = `rgba(3,1,6,${fog})`;
      ctx.fillRect(i * COL_W, top, COL_W, lineH + 1);
    }

    // Robotar och effekter som sprites, längst bort först
    const sprites = [];
    for (const r of world.robots) if (r.alive) sprites.push({ kind: 'robot', x: r.x, y: r.y });
    for (const f of world.puffs) sprites.push({ kind: 'puff', x: f.x, y: f.y, t: f.t });
    for (const s of sprites) { const pr = project(s.x, s.y, W); s.pr = pr; s.d = pr ? pr.depth : -1; }
    sprites.filter((s) => s.pr).sort((a, b) => b.d - a.d).forEach((s) => {
      const { x: sx, depth } = s.pr;
      const full = H / depth;
      if (s.kind === 'puff') {
        const col = Math.min(N - 1, Math.max(0, Math.floor(sx / COL_W)));
        if (depth > zbuf[col]) return;
        const k = s.t / 0.6, rad = full * (0.15 + k * 0.45);
        const g = ctx.createRadialGradient(sx, H / 2 + full * 0.1, 0, sx, H / 2 + full * 0.1, rad);
        g.addColorStop(0, `rgba(255,240,180,${1 - k})`); g.addColorStop(0.5, `rgba(255,120,40,${0.7 * (1 - k)})`); g.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = g; ctx.fillRect(sx - rad, H / 2 + full * 0.1 - rad, rad * 2, rad * 2);
        return;
      }
      const h = full * 0.85, w = h * 0.75;
      const bottom = H / 2 + full / 2;
      const y0 = bottom - h;
      const sprite = world.awake ? robotAwake : robotAsleep;
      const fog = Math.min(1, Math.pow(depth / FOG_DIST, 1.15));
      ctx.globalAlpha = 1 - fog * 0.9;
      const left = sx - w / 2;
      const c0 = Math.max(0, Math.floor(left / COL_W)), c1 = Math.min(N - 1, Math.floor((left + w) / COL_W));
      for (let c = c0; c <= c1; c++) {
        if (depth > zbuf[c]) continue; // bakom en vägg
        const u = ((c * COL_W - left) / w) * 96;
        ctx.drawImage(sprite, Math.max(0, Math.min(95, u)), 0, (COL_W / w) * 96, 128, c * COL_W, y0, COL_W, h);
      }
      ctx.globalAlpha = 1;
      // Ögonen lyser i mörkret så man ser robotarna på långt håll
      const mid = Math.min(N - 1, Math.max(0, Math.floor(sx / COL_W)));
      if (depth <= zbuf[mid]) {
        const glow = world.awake ? '#ff3030' : '#3fd0e0', size = h * (world.awake ? 0.14 : 0.08);
        for (const side of [-1, 1]) {
          const gx = sx + side * w * 0.11, gy = y0 + h * 0.25;
          const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, size);
          g.addColorStop(0, glow); g.addColorStop(0.4, glow + '88'); g.addColorStop(1, glow + '00');
          ctx.fillStyle = g; ctx.fillRect(gx - size, gy - size, size * 2, size * 2);
        }
      }
    });

    // Röd kant när en vaken robot är nära
    const near = world.awake ? Math.min(Infinity, ...world.robots.filter((r) => r.alive).map((r) => Math.hypot(r.x - p.x, r.y - p.y))) : Infinity;
    if (!world.over && near < 4) {
      const a = (1 - near / 4) * (0.4 + 0.15 * Math.sin(t * 12));
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      v.addColorStop(0, 'rgba(200,0,0,0)'); v.addColorStop(1, `rgba(200,0,0,${a})`);
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
    if (wakeFlash > 0) { ctx.fillStyle = `rgba(255,0,0,${wakeFlash * 0.5})`; ctx.fillRect(0, 0, W, H); }
    if (world.over && !world.won) { ctx.fillStyle = 'rgba(160,0,0,0.55)'; ctx.fillRect(0, 0, W, H); }

    drawGun(W, H);
    // Sikte
    const cx = W / 2, cy = H / 2, m = 8 + (hitMark > 0 ? 6 : 0);
    ctx.strokeStyle = hitMark > 0 ? '#ff5050' : '#ffffffcc'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - m, cy); ctx.lineTo(cx - 3, cy); ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + m, cy);
    ctx.moveTo(cx, cy - m); ctx.lineTo(cx, cy - 3); ctx.moveTo(cx, cy + 3); ctx.lineTo(cx, cy + m); ctx.stroke();
  }

  function drawGun(W, H) {
    const s = H / 700, recoil = muzzle > 0 ? 18 * s : 0;
    const gx = W * 0.58, gy = H + 10 * s + recoil;
    ctx.fillStyle = '#23232b'; // handtag
    ctx.beginPath(); ctx.moveTo(gx - 34 * s, gy); ctx.lineTo(gx + 44 * s, gy); ctx.lineTo(gx + 30 * s, gy - 150 * s); ctx.lineTo(gx - 12 * s, gy - 150 * s); ctx.fill();
    ctx.fillStyle = '#61616f'; // slid
    ctx.beginPath(); ctx.roundRect(gx - 16 * s, gy - 230 * s, 44 * s, 100 * s, 6 * s); ctx.fill();
    ctx.fillStyle = '#9a9aab'; ctx.fillRect(gx - 12 * s, gy - 226 * s, 36 * s, 8 * s);
    ctx.fillStyle = '#16161c'; ctx.beginPath(); ctx.arc(gx + 6 * s, gy - 231 * s, 7 * s, 0, 7); ctx.fill(); // pipa
    ctx.fillStyle = '#d9a381'; ctx.beginPath(); ctx.ellipse(gx - 10 * s, gy - 70 * s, 34 * s, 46 * s, 0.2, 0, 7); ctx.fill(); // hand
    if (muzzle > 0) {
      const fx = gx + 6 * s, fy = gy - 236 * s;
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, 80 * s);
      g.addColorStop(0, '#fffbd0'); g.addColorStop(0.35, '#ffb52ecc'); g.addColorStop(1, '#ff6a0000');
      ctx.fillStyle = g; ctx.fillRect(fx - 80 * s, fy - 80 * s, 160 * s, 160 * s);
    }
  }

  // ---------- Radar (uppe till höger): spelaren i mitten, framåt är uppåt ----------
  const radar = $('#fradar');
  const rg = radar.getContext('2d');
  const RADAR_RANGE = 12; // rutor
  function drawRadar(t) {
    const dpr = window.devicePixelRatio || 1, size = radar.clientWidth;
    if (!size) return;
    if (radar.width !== Math.round(size * dpr)) { radar.width = radar.height = Math.round(size * dpr); }
    rg.setTransform(dpr, 0, 0, dpr, 0, 0);
    rg.clearRect(0, 0, size, size);
    const cx = size / 2, cy = size / 2, R = size / 2 - 3, scale = R / RADAR_RANGE;
    rg.fillStyle = 'rgba(2,20,10,0.85)'; rg.beginPath(); rg.arc(cx, cy, R, 0, 7); rg.fill();
    rg.save(); rg.beginPath(); rg.arc(cx, cy, R, 0, 7); rg.clip();
    rg.strokeStyle = 'rgba(80,255,140,0.28)'; rg.lineWidth = 1;
    for (let k = 1; k <= 3; k++) { rg.beginPath(); rg.arc(cx, cy, (R * k) / 3, 0, 7); rg.stroke(); }
    rg.beginPath(); rg.moveTo(cx - R, cy); rg.lineTo(cx + R, cy); rg.moveTo(cx, cy - R); rg.lineTo(cx, cy + R); rg.stroke();
    // synfältet (det du ser rakt fram)
    const half = Math.atan(FOV_PLANE);
    rg.fillStyle = 'rgba(80,255,140,0.10)'; rg.beginPath(); rg.moveTo(cx, cy); rg.arc(cx, cy, R, -Math.PI / 2 - half, -Math.PI / 2 + half); rg.closePath(); rg.fill();
    // roterande svep med efterglöd
    const a = (t * 2.2) % (Math.PI * 2);
    for (let k = 0; k < 16; k++) {
      rg.fillStyle = `rgba(80,255,140,${0.2 * (1 - k / 16)})`;
      rg.beginPath(); rg.moveTo(cx, cy); rg.arc(cx, cy, R, a - (k + 1) * 0.05, a - k * 0.05); rg.closePath(); rg.fill();
    }
    // robotar
    const p = world.player, cos = Math.cos(p.angle), sin = Math.sin(p.angle);
    for (const r of world.robots) {
      if (!r.alive) continue;
      const dx = r.x - p.x, dy = r.y - p.y, dist = Math.hypot(dx, dy);
      const fwd = dx * cos + dy * sin, side = -dx * sin + dy * cos; // framåt / åt höger
      const k = dist > RADAR_RANGE ? (R - 5) / (dist * scale) : 1;     // utanför räckvidden: fastnar vid kanten
      const bx = cx + side * scale * k, by = cy - fwd * scale * k;
      const far = dist > RADAR_RANGE;
      if (world.awake) {
        const pulse = 0.5 + 0.5 * Math.sin(t * (4 + Math.max(0, RADAR_RANGE - dist) * 0.9));
        const rad = (far ? 3 : 4) + (dist < 6 ? 3 * pulse : 0);
        const g = rg.createRadialGradient(bx, by, 0, bx, by, rad * 3);
        g.addColorStop(0, `rgba(255,60,60,${far ? 0.5 : 0.95})`); g.addColorStop(1, 'rgba(255,60,60,0)');
        rg.fillStyle = g; rg.beginPath(); rg.arc(bx, by, rad * 3, 0, 7); rg.fill();
        rg.fillStyle = far ? '#ff6b6b99' : '#ff4040'; rg.beginPath(); rg.arc(bx, by, rad, 0, 7); rg.fill();
      } else { // sovande: små kalla prickar
        rg.fillStyle = far ? '#4ad8e855' : '#4ad8e8cc'; rg.beginPath(); rg.arc(bx, by, 3, 0, 7); rg.fill();
      }
    }
    rg.restore();
    rg.strokeStyle = 'rgba(80,255,140,0.7)'; rg.lineWidth = 2; rg.beginPath(); rg.arc(cx, cy, R, 0, 7); rg.stroke();
    rg.fillStyle = '#fff'; rg.beginPath(); rg.moveTo(cx, cy - 6); rg.lineTo(cx - 4, cy + 4); rg.lineTo(cx + 4, cy + 4); rg.closePath(); rg.fill(); // du
  }

  // ---------- Spel-loop ----------
  let last = performance.now(), raf = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    muzzle = Math.max(0, muzzle - dt); wakeFlash = Math.max(0, wakeFlash - dt * 0.8);
    hitMark = Math.max(0, hitMark - dt); bannerT = Math.max(0, bannerT - dt);
    $('#fbanner').hidden = bannerT <= 0;
    if (started && !world.over) {
      const input = {
        turn: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0),
        move: (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0),
        strafe: (keys.has('strafeR') ? 1 : 0) - (keys.has('strafeL') ? 1 : 0),
        look: mouseLook,
      };
      mouseLook = 0;
      for (const ev of step(world, input, dt)) {
        sound(ev);
        if (ev === 'wake') { wakeFlash = 1; bannerT = 2.5; }
        if (ev === 'eaten') finish();
      }
      const near = world.awake ? Math.min(Infinity, ...world.robots.filter((r) => r.alive).map((r) => Math.hypot(r.x - world.player.x, r.y - world.player.y))) : Infinity;
      // Lugn och spänd tills robotarna vaknar, därefter jaktrytm som blir intensivare ju närmare de kommer.
      audio.setIntensity(world.awake ? 0.6 + 0.4 * Math.max(0, Math.min(1, 1 - near / 6)) : 0.15);
      if (audio.ready && world.awake && now / 1000 >= nextBeat) {
        if (near < 7) { audio.tone(62, 0.14, 'sine', 0.35); nextBeat = now / 1000 + 0.35 + near * 0.12; }
      }
    }
    $('#ftimer').textContent = !started ? `🤖 vaknar om ${WAKE_AT} s` : world.awake ? '⚠️ De jagar dig!' : `🤖 vaknar om ${Math.max(0, Math.ceil(WAKE_AT - world.time))} s`;
    $('#frobots').textContent = `🤖 ${robotsLeft(world)}`;
    $('#fammo').textContent = world.ammo > 0 ? `🔫 ${world.ammo}` : '🔫 0 – slut!';
    $('#fammo').classList.toggle('low', world.ammo <= 3);
    drawWorld(now / 1000);
    drawRadar(now / 1000);
    raf = requestAnimationFrame(frame);
  }
  resize();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', resize);
    document.removeEventListener('mousemove', onMouseMove);
    try { document.exitPointerLock(); } catch { /* ignoreras */ }
    audio.close();
    delete window.__fps;
  };
}

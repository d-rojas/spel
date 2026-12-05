import {
  createBloodyWorld, step, shoot, startReload, autoAim, anomaliesScanned, shiftClock,
  ANOMALY_KINDS, ANOMALY_COUNT, MAG_SIZE,
} from '../game/bloody.js';
import { rayLength } from '../game/horror.js';
import { createAudio } from './audio.js';

const FLASH_RANGE = 7.5;   // ficklampans räckvidd i rutor
const FLASH_HALF = 0.42;   // halva konvinkeln (radianer)
const AMBIENT_R = 1.8;     // svagt ljus runt Mara

// ---------- Procedurella texturer ----------
function noiseCanvas(size, alpha) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = alpha; }
  g.putImageData(img, 0, 0);
  return c;
}

// Sjukhusgolv: smutsigt linoleum med fogar, repor och gamla fläckar. Ritas en gång per tile-storlek.
function makeFloorTile(S, variant) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const base = 58 + variant * 5;
  g.fillStyle = `rgb(${base},${base + 6},${base + 4})`; g.fillRect(0, 0, S, S);
  const n = g.getImageData(0, 0, S, S);
  for (let i = 0; i < n.data.length; i += 4) { const v = (Math.random() - 0.5) * 16; n.data[i] += v; n.data[i + 1] += v; n.data[i + 2] += v; }
  g.putImageData(n, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
  g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1; g.strokeRect(3, 3, S - 6, S - 6);
  for (let i = 0; i < 5; i++) { // repor efter rullstolar och stövlar
    g.strokeStyle = `rgba(0,0,0,${0.1 + Math.random() * 0.15})`; g.lineWidth = 1 + Math.random();
    g.beginPath(); const x = Math.random() * S, y = Math.random() * S; g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * S * 0.7, y + (Math.random() - 0.5) * S * 0.7); g.stroke();
  }
  if (variant === 2) { // gammal torkad fläck
    const gr = g.createRadialGradient(S * 0.55, S * 0.5, 0, S * 0.55, S * 0.5, S * 0.35);
    gr.addColorStop(0, 'rgba(70,8,8,.45)'); gr.addColorStop(1, 'rgba(70,8,8,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  return c;
}

function makeWallFace(S, H) {
  const c = document.createElement('canvas'); c.width = S; c.height = H;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#5d6a66'); gr.addColorStop(1, '#2d3532');
  g.fillStyle = gr; g.fillRect(0, 0, S, H);
  g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = H * 0.55; y < H; y += 1) g.fillRect(0, y, S, 1); // mörkare socklar
  g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.moveTo(0, H * 0.55); g.lineTo(S, H * 0.55); g.stroke();
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.18})`; g.fillRect(Math.random() * S, Math.random() * H, 1 + Math.random() * 3, 1 + Math.random() * 8); }
  return c;
}

export function mount(root) {
  root.innerHTML = `
    <div class="horror bloody">
      <canvas id="bcanvas" aria-label="Bloody"></canvas>
      <div class="hud">
        <span id="bclock">🕑 02:00</span>
        <span id="banom" title="Skannade anomalier">🔎 0/${ANOMALY_COUNT}</span>
        <span id="bammo" class="ammo" title="Magasin / reserv">🔫 ${MAG_SIZE}/0</span>
        <button id="bmute" type="button" aria-label="Ljud av/på">🔊</button>
      </div>
      <div class="hpbar" aria-label="Hälsa"><i id="bhp"></i></div>
      <ul id="blog" class="log" aria-label="Skiftlogg"></ul>
      <div id="bscan" class="scanbar" hidden><span id="bscanlabel"></span><i><b id="bscanfill"></b></i></div>
      <div id="bbanner" class="banner small" hidden></div>
      <div id="bstart" class="hover">
        <h2>🩸 Bloody</h2>
        <p>Natt på Sankt Elins övergivna sjukhus. Du heter Mara och har nattskift i källaren.<br>Ditt jobb: <strong>skanna alla ${ANOMALY_COUNT} anomalier</strong> och rapportera dem före gryningen.</p>
        <p>Vissa vaknar när du skannar dem – och något annat i huset söker upp dig. Skjut allt som rör sig.</p>
        <p class="keys">WASD / piltangenter: gå · Mus: sikta · Klick eller mellanslag: skjut 🔫<br>Håll E (eller högerklick): skanna · R: ladda om</p>
        <button id="bgo" type="button">Stämpla in</button>
      </div>
      <div id="bover" class="hover" hidden>
        <h2 id="btitle"></h2>
        <p id="bresult"></p>
        <button id="bretry" type="button">Nytt skift</button>
      </div>
      <button class="fire" id="bfire" type="button" aria-label="Skjut">🔫</button>
      <div class="actions">
        <button id="bscanbtn" type="button" aria-label="Skanna">📡</button>
        <button id="breload" type="button" aria-label="Ladda om">🔄</button>
      </div>
      <div class="dpad" aria-label="Styrkors">
        <button data-k="up" type="button">▲</button>
        <button data-k="left" type="button">◀</button>
        <button data-k="down" type="button">▼</button>
        <button data-k="right" type="button">▶</button>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const canvas = $('#bcanvas'), ctx = canvas.getContext('2d');
  const dark = document.createElement('canvas'), dctx = dark.getContext('2d');
  const audio = createAudio();
  const grain = noiseCanvas(160, 38);

  let world = createBloodyWorld();
  window.__bloody = { get world() { return world; } }; // för felsökning och automatiska tester
  let started = false;
  let TS = 56, WALL_H = 14, floorTiles = [], wallFace = null;
  let W = 0, H = 0, dpr = 1;
  const keys = new Set();
  let mouse = null, mouseAim = false, scanHeld = false, touchFire = false, fireHeld = false;
  let hurtFlash = 0, bannerT = 0, lightFlick = 1, nextBeat = 0, shake = 0;
  let hairLag = 0, lamps = [];
  const logLines = [];

  // ---------- Styrning ----------
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', W: 'up', s: 'down', S: 'down', a: 'left', A: 'left', d: 'right', D: 'right' };
  const banner = (text, secs = 2.6) => { $('#bbanner').textContent = text; $('#bbanner').hidden = false; bannerT = secs; };

  function sound(ev) {
    if (ev === 'shoot') { audio.noise(0.22, 0.5, 2600); audio.tone(180, 0.12, 'square', 0.18, 50); }
    if (ev === 'empty') audio.tone(110, 0.05, 'square', 0.12);
    if (ev === 'reload') { audio.noise(0.05, 0.25, 4000); setTimeout(() => audio.tone(240, 0.05, 'square', 0.12), 450); setTimeout(() => audio.noise(0.06, 0.3, 3000), 1000); }
    if (ev === 'hit') { audio.noise(0.12, 0.35, 900); audio.tone(120, 0.1, 'sawtooth', 0.12, 60); }
    if (ev === 'kill') { audio.tone(160, 0.5, 'sawtooth', 0.22, 40); audio.noise(0.4, 0.25, 600); }
    if (ev === 'hurt') { audio.tone(90, 0.35, 'sawtooth', 0.35, 40); audio.noise(0.2, 0.4, 700); }
    if (ev === 'scanning') audio.tone(1200, 0.08, 'sine', 0.08);
    if (ev === 'scanned') { audio.tone(880, 0.12, 'triangle', 0.2); setTimeout(() => audio.tone(1320, 0.25, 'triangle', 0.2), 120); }
    if (ev === 'wake') { audio.tone(70, 1.2, 'sawtooth', 0.3, 35); audio.noise(0.8, 0.3, 500); }
    if (ev === 'pickup') audio.tone(660, 0.12, 'triangle', 0.15);
    if (ev === 'spawn') audio.tone(55, 0.9, 'sine', 0.3);
    if (ev === 'dead') { audio.tone(200, 1.2, 'sawtooth', 0.3, 30); }
    if (ev === 'won') { for (const [i, f] of [523, 659, 784, 1046].entries()) setTimeout(() => audio.tone(f, 0.3, 'triangle', 0.2), i * 160); }
  }

  function fire() {
    if (!started || world.over) return;
    if (!mouseAim) { const a = autoAim(world); if (a !== null) world.player.angle = a; }
    for (const ev of shoot(world)) { sound(ev); if (ev === 'shoot') shake = 3; }
  }
  function reload() { if (started) for (const ev of startReload(world)) sound(ev); }

  const onKeyDown = (e) => {
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (!started) start(); else if (!e.repeat) fireHeld = true; return; }
    if (!started) { if (e.key === 'Enter') { e.preventDefault(); start(); } return; }
    if (e.key === 'e' || e.key === 'E') { scanHeld = true; return; }
    if (e.key === 'r' || e.key === 'R') { reload(); return; }
    const k = KEYMAP[e.key];
    if (!k) return;
    e.preventDefault(); keys.add(k);
  };
  const onKeyUp = (e) => {
    if (e.key === ' ' || e.code === 'Space') fireHeld = false;
    if (e.key === 'e' || e.key === 'E') scanHeld = false;
    const k = KEYMAP[e.key]; if (k) keys.delete(k);
  };
  const onBlur = () => { keys.clear(); scanHeld = false; fireHeld = false; };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; mouse = toLocal(e); mouseAim = true; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || !started) return;
    mouse = toLocal(e); mouseAim = true;
    if (e.button === 2) { scanHeld = true; return; }
    fireHeld = true;
  });
  window.addEventListener('pointerup', (e) => { if (e.button === 2) scanHeld = false; else if (e.pointerType !== 'touch') fireHeld = false; });
  for (const b of root.querySelectorAll('.dpad button')) {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (started) keys.add(k); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(k));
  }
  $('#bfire').addEventListener('pointerdown', (e) => { e.preventDefault(); mouseAim = false; touchFire = true; fire(); });
  for (const ev of ['pointerup', 'pointercancel']) $('#bfire').addEventListener(ev, () => { touchFire = false; });
  const scanBtn = $('#bscanbtn');
  scanBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); scanBtn.setPointerCapture(e.pointerId); scanHeld = true; });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) scanBtn.addEventListener(ev, () => { scanHeld = false; });
  $('#breload').addEventListener('pointerdown', (e) => { e.preventDefault(); reload(); });
  $('#bmute').addEventListener('click', () => { $('#bmute').textContent = audio.toggleMute() ? '🔇' : '🔊'; });

  function start() {
    audio.init(); audio.startMusic('robots');
    world = createBloodyWorld();
    started = true; keys.clear(); scanHeld = fireHeld = false;
    hurtFlash = shake = 0; logLines.length = 0;
    lamps = makeLamps(world);
    renderLog();
    $('#bstart').hidden = true; $('#bover').hidden = true;
    banner('Nattskift 02:00 – hitta och skanna alla anomalier', 4);
  }
  $('#bgo').addEventListener('click', start);
  $('#bretry').addEventListener('click', start);

  function finish() {
    audio.stopMusic(); keys.clear(); scanHeld = fireHeld = false;
    $('#btitle').textContent = world.won ? 'Skiftet slut – rapporten inskickad 📋' : 'Mara klarade sig inte 🩸';
    $('#bresult').textContent = world.won
      ? `Alla ${ANOMALY_COUNT} anomalier skannade kl ${shiftClock(world)}. ${world.kills} varelser nedskjutna, ${world.shots} skott avlossade.`
      : `Hon hann skanna ${anomaliesScanned(world)} av ${ANOMALY_COUNT} anomalier och skjuta ${world.kills} varelser innan klockan ${shiftClock(world)}.`;
    $('#bover').hidden = false;
  }

  function renderLog() {
    $('#blog').innerHTML = world.anomalies.map((a) => a.scanned
      ? `<li class="done">✔ #${a.id} ${ANOMALY_KINDS[a.kind].label}</li>`
      : `<li>▫ #${a.id} ???</li>`).join('');
  }

  // Lampor i taket: fasta ljuspunkter som flimrar. Några är trasiga.
  function makeLamps(w) {
    const out = [];
    for (let y = 2; y < w.rows - 1; y += 5) for (let x = 2; x < w.cols - 1; x += 6) {
      const tx = x + ((x * 7 + y * 3) % 3) - 1, ty = y + ((x + y * 5) % 3) - 1;
      if (w.grid[ty]?.[tx] === '.') out.push({ x: tx + 0.5, y: ty + 0.5, seed: tx * 13 + ty * 7, broken: (tx + ty * 3) % 4 === 0 });
    }
    return out;
  }

  // ---------- Rendering ----------
  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    W = canvas.width / dpr; H = canvas.height / dpr;
    dark.width = canvas.width; dark.height = canvas.height;
    const ts = Math.round(Math.min(76, Math.max(44, Math.min(W, H) / 8.5)));
    if (ts !== TS || !floorTiles.length) {
      TS = ts; WALL_H = Math.round(TS * 0.26);
      floorTiles = [0, 1, 2, 3].map((v) => makeFloorTile(TS, v));
      wallFace = makeWallFace(TS, WALL_H);
    }
  }
  window.addEventListener('resize', resize);

  const cam = { x: 0, y: 0 };
  const sx = (x) => (x - cam.x) * TS + W / 2;
  const sy = (y) => (y - cam.y) * TS + H / 2;
  const onScreen = (x, y, m = 1) => Math.abs(x - cam.x) * TS < W / 2 + m * TS && Math.abs(y - cam.y) * TS < H / 2 + m * TS;

  function drawFloorAndWalls() {
    const x0 = Math.max(0, Math.floor(cam.x - W / 2 / TS) - 1), x1 = Math.min(world.cols - 1, Math.ceil(cam.x + W / 2 / TS) + 1);
    const y0 = Math.max(0, Math.floor(cam.y - H / 2 / TS) - 1), y1 = Math.min(world.rows - 1, Math.ceil(cam.y + H / 2 / TS) + 2);
    ctx.fillStyle = '#050606'; ctx.fillRect(0, 0, W, H);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (world.grid[y][x] === '#') continue;
      ctx.drawImage(floorTiles[(x * 3 + y * 5 + ((x * y) % 3)) % 4], Math.floor(sx(x)), Math.floor(sy(y)));
    }
    // blodpölar, skottskador och sprutor ligger på golvet
    for (const d of world.decals) {
      if (!onScreen(d.x, d.y)) continue;
      if (d.kind === 'pool') {
        const r = TS * (d.size ?? 0.5) * Math.min(1, 0.4 + d.t * 0.8);
        const g = ctx.createRadialGradient(sx(d.x), sy(d.y), 0, sx(d.x), sy(d.y), r);
        g.addColorStop(0, 'rgba(110,6,10,.95)'); g.addColorStop(0.7, 'rgba(70,4,8,.85)'); g.addColorStop(1, 'rgba(60,3,6,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(sx(d.x), sy(d.y), r, r * 0.85, d.x * 3, 0, 7); ctx.fill();
      } else if (d.t < 0.12) { ctx.fillStyle = '#ffd58a'; ctx.beginPath(); ctx.arc(sx(d.x), sy(d.y), 3, 0, 7); ctx.fill(); }
    }
    // väggar: ovansida + framsida (3D-känsla uppifrån)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (world.grid[y][x] !== '#') continue;
      const px = Math.floor(sx(x)), py = Math.floor(sy(y)) - WALL_H;
      ctx.fillStyle = '#16191a'; ctx.fillRect(px, py, TS, TS);
      ctx.fillStyle = '#242a29'; ctx.fillRect(px + 2, py + 2, TS - 4, TS - 4);
      if (world.grid[y + 1]?.[x] === '.') ctx.drawImage(wallFace, px, py + TS);
      ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(px, py, TS, 2);
    }
  }

  // ---------- Figurer ----------

  function drawGirl(t) {
    const p = world.player;
    ctx.save();
    ctx.translate(sx(p.x), sy(p.y));
    const u = TS; // 1 enhet = en ruta
    ctx.scale(u, u);
    // mjuk skugga
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(0.02, 0.06, 0.34, 0.26, 0, 0, 7); ctx.fill();
    ctx.rotate(p.angle);
    const walk = p.moving ? Math.sin(p.stride * 2) : 0;
    // ben / skor
    ctx.fillStyle = '#20262c';
    ctx.beginPath(); ctx.ellipse(-0.02 + walk * 0.12, -0.1, 0.14, 0.075, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-0.02 - walk * 0.12, 0.1, 0.14, 0.075, 0, 0, 7); ctx.fill();
    // överkropp: arbetsjacka med reflexrand
    const body = ctx.createLinearGradient(0, -0.26, 0, 0.26);
    body.addColorStop(0, '#2c4258'); body.addColorStop(0.5, '#3d5d78'); body.addColorStop(1, '#2c4258');
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(-0.02, 0, 0.17, 0.27, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(200,215,225,.5)'; ctx.lineWidth = 0.018; ctx.beginPath(); ctx.moveTo(-0.1, -0.2); ctx.lineTo(-0.1, 0.2); ctx.stroke();
    // armar framåt – håller pistol (och skannern i andra handen)
    const scanning = !!world.scanTarget;
    ctx.strokeStyle = '#3d5d78'; ctx.lineCap = 'round'; ctx.lineWidth = 0.1;
    ctx.beginPath(); ctx.moveTo(0.02, -0.2); ctx.lineTo(0.3, scanning ? -0.12 : -0.06); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.02, 0.2); ctx.lineTo(0.3, 0.06); ctx.stroke();
    ctx.fillStyle = '#e2b79a'; ctx.beginPath(); ctx.arc(0.32, scanning ? -0.12 : -0.06, 0.05, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(0.32, 0.06, 0.05, 0, 7); ctx.fill();
    // pistol
    ctx.fillStyle = '#14161a'; ctx.fillRect(0.32, 0.03, 0.2, 0.065);
    if (world.flash > 0) { const g = ctx.createRadialGradient(0.56, 0.06, 0, 0.56, 0.06, 0.28); g.addColorStop(0, '#fff6c8'); g.addColorStop(0.4, 'rgba(255,170,40,.8)'); g.addColorStop(1, 'rgba(255,100,0,0)'); ctx.fillStyle = g; ctx.fillRect(0.28, -0.22, 0.56, 0.56); }
    // skannern: liten enhet med pulserande grön skärm
    ctx.fillStyle = '#10161a'; ctx.fillRect(0.3, scanning ? -0.2 : -0.15, 0.14, 0.1);
    ctx.fillStyle = scanning ? `rgba(80,255,150,${0.6 + 0.4 * Math.sin(t * 20)})` : 'rgba(60,160,110,.6)'; ctx.fillRect(0.32, scanning ? -0.18 : -0.13, 0.1, 0.06);

    // ---- Långt hår, utan lugg: vågar bakåt över ryggen ----
    hairLag += ((p.moving ? 1 : 0.3) - hairLag) * 0.05;
    const sway = Math.sin(t * 2.2 + p.stride) * 0.03 * (0.4 + hairLag) + (p.moving ? Math.sin(p.stride * 2) * 0.035 : 0);
    const len = 0.5 + (p.moving ? 0.08 : 0);
    const hairGrad = ctx.createLinearGradient(0, 0, -len, 0);
    hairGrad.addColorStop(0, '#4a2a18'); hairGrad.addColorStop(1, '#241209');
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(0.02, -0.15);
    ctx.bezierCurveTo(-0.15, -0.26 + sway, -len * 0.7, -0.22 + sway, -len, -0.12 + sway * 2.4);
    ctx.quadraticCurveTo(-len - 0.06, sway * 2, -len, 0.12 + sway * 2.4);
    ctx.bezierCurveTo(-len * 0.7, 0.22 + sway, -0.15, 0.26 + sway, 0.02, 0.15);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,40,.55)'; ctx.lineWidth = 0.012; // slingor
    for (const off of [-0.1, -0.04, 0.03, 0.09]) {
      ctx.beginPath(); ctx.moveTo(-0.03, off * 1.2);
      ctx.bezierCurveTo(-0.2, off * 1.7 + sway, -len * 0.7, off * 1.5 + sway * 1.5, -len + 0.03, off * 1.2 + sway * 2.2); ctx.stroke();
    }
    // huvud: hjässan med mittbena (ingen lugg), öron och en skymt av pannan framåt
    ctx.fillStyle = '#e2b79a'; ctx.beginPath(); ctx.arc(0.07, 0, 0.14, -1.2, 1.2); ctx.fill();               // panna/ansikte framåt
    ctx.beginPath(); ctx.arc(-0.01, -0.145, 0.03, 0, 7); ctx.arc(-0.01, 0.145, 0.03, 0, 7); ctx.fill();       // öron
    ctx.fillStyle = '#4a2a18'; ctx.beginPath(); ctx.arc(-0.01, 0, 0.15, 0, 7); ctx.fill();
    ctx.strokeStyle = '#d1a384'; ctx.lineWidth = 0.014; ctx.beginPath(); ctx.moveTo(0.14, 0); ctx.lineTo(-0.12, 0); ctx.stroke(); // bena
    ctx.strokeStyle = 'rgba(190,120,80,.5)'; ctx.lineWidth = 0.01;
    ctx.beginPath(); ctx.arc(-0.01, 0, 0.1, 0.5, 2.6); ctx.stroke();
    ctx.restore();
  }

  function drawStalker(s, t) {
    ctx.save();
    ctx.translate(sx(s.x), sy(s.y)); ctx.scale(TS, TS);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(0.03, 0.05, 0.36, 0.28, 0, 0, 7); ctx.fill();
    ctx.rotate(s.facing);
    const w = Math.sin(t * (s.runner ? 14 : 6) + s.phase), hit = s.flash > 0;
    const skin = hit ? '#ffffff' : s.runner ? '#6f6a66' : '#a9a29a';
    // armar: långa, krokiga, sträcker sig framåt
    ctx.strokeStyle = skin; ctx.lineCap = 'round'; ctx.lineWidth = 0.07;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(0, side * 0.17);
      ctx.quadraticCurveTo(0.28, side * (0.3 + w * 0.05 * side), 0.62 + w * 0.05, side * 0.1);
      ctx.stroke();
      ctx.strokeStyle = hit ? '#fff' : '#d8d1c4'; ctx.lineWidth = 0.02; // klor
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(0.62 + w * 0.05, side * 0.1); ctx.lineTo(0.74 + w * 0.05, side * 0.1 + i * 0.05); ctx.stroke(); }
      ctx.strokeStyle = skin; ctx.lineWidth = 0.07;
    }
    // kropp med blodiga trasor
    ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(-0.03, 0, s.runner ? 0.17 : 0.2, s.runner ? 0.22 : 0.27, 0, 0, 7); ctx.fill();
    if (!hit) { ctx.fillStyle = 'rgba(120,10,14,.75)'; ctx.beginPath(); ctx.ellipse(0.02, 0.03 + w * 0.01, 0.1, 0.13, 0.4, 0, 7); ctx.fill(); }
    // vilt svart hår som hänger över huvudet
    ctx.fillStyle = hit ? '#ddd' : '#0b0909';
    ctx.beginPath(); ctx.arc(0.1, 0 + w * 0.02, 0.13, 0, 7); ctx.fill();
    for (let i = 0; i < 7; i++) { const a = 2 + i * 0.35 + w * 0.05; ctx.beginPath(); ctx.moveTo(0.1, 0); ctx.quadraticCurveTo(-0.1 + Math.cos(a) * 0.1, Math.sin(a) * 0.3, -0.18 - (i % 3) * 0.06, (i - 3) * 0.07); ctx.strokeStyle = hit ? '#ddd' : '#0b0909'; ctx.lineWidth = 0.022; ctx.stroke(); }
    ctx.restore();
    // hälsostreck bara när den är skadad
    if (s.hp < s.maxHp) { ctx.fillStyle = '#000a'; ctx.fillRect(sx(s.x) - 15, sy(s.y) - TS * 0.5, 30, 4); ctx.fillStyle = '#d03030'; ctx.fillRect(sx(s.x) - 15, sy(s.y) - TS * 0.5, 30 * (s.hp / s.maxHp), 4); }
  }

  function drawAnomaly(a, t) {
    ctx.save();
    ctx.translate(sx(a.x), sy(a.y)); ctx.scale(TS, TS);
    const done = a.scanned, breathe = Math.sin(t * 1.6 + a.seed * 9);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(0.04, 0.08, 0.42, 0.3, 0, 0, 7); ctx.fill();
    const pool = (r) => { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(120,8,12,.95)'); g.addColorStop(1, 'rgba(80,5,8,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); };
    switch (a.kind) {
      case 'corpse': { // likpåse
        pool(0.55 + (done ? 0.1 : 0));
        ctx.rotate(a.seed * 2 - 1);
        ctx.fillStyle = '#4b5156'; ctx.beginPath(); ctx.roundRect(-0.5, -0.17 * (1 + breathe * 0.07), 1, 0.34 * (1 + breathe * 0.07), 0.16); ctx.fill();
        ctx.strokeStyle = '#272b2e'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(-0.44, 0); ctx.lineTo(0.4, 0); ctx.stroke(); // dragkedja
        ctx.fillStyle = 'rgba(110,6,10,.8)'; ctx.beginPath(); ctx.ellipse(0.12, 0.04, 0.09, 0.06, 0, 0, 7); ctx.fill();
        break; }
      case 'mannequin': { // skyltdocka som vrider sig mot spelaren
        const p = world.player, ang = Math.atan2(p.y - a.y, p.x - a.x);
        ctx.rotate(done ? ang : ang * 0.0 + Math.sin(t * 0.4) * 0.2 + Math.atan2(p.y - a.y, p.x - a.x) * (Math.hypot(p.x - a.x, p.y - a.y) < 5 ? 1 : 0));
        ctx.fillStyle = '#d9d2c7'; ctx.beginPath(); ctx.ellipse(0, 0, 0.14, 0.26, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = '#d9d2c7'; ctx.lineWidth = 0.06; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, -0.22); ctx.lineTo(0.3, -0.1); ctx.moveTo(0, 0.22); ctx.lineTo(0.3, 0.1); ctx.stroke();
        ctx.fillStyle = '#e8e2d8'; ctx.beginPath(); ctx.arc(0.04, 0, 0.12, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(120,10,14,.8)'; ctx.beginPath(); ctx.ellipse(0.12, 0, 0.03, 0.06, 0, 0, 7); ctx.fill(); // grin
        break; }
      case 'bloodwall': { // blödande fläck med droppar som faller
        pool(0.7);
        ctx.fillStyle = 'rgba(150,10,14,.95)';
        for (let i = 0; i < 6; i++) { const f = ((t * 0.5 + i * 0.37 + a.seed) % 1); ctx.beginPath(); ctx.ellipse(-0.3 + i * 0.12, -0.35 + f * 0.7, 0.02, 0.05, 0, 0, 7); ctx.fill(); }
        ctx.strokeStyle = 'rgba(140,8,12,.9)'; ctx.lineWidth = 0.05; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-0.3, -0.4); ctx.bezierCurveTo(-0.2, -0.1, -0.35, 0.1, -0.25, 0.3); ctx.moveTo(0.1, -0.4); ctx.bezierCurveTo(0.2, -0.1, 0.05, 0.1, 0.2, 0.35); ctx.stroke();
        break; }
      case 'chair': { // rullstol som rullar sakta
        ctx.rotate(t * 0.15 + a.seed * 6);
        ctx.fillStyle = '#272b30'; ctx.fillRect(-0.18, -0.2, 0.36, 0.4);
        ctx.fillStyle = '#7a1c20'; ctx.fillRect(-0.14, -0.16, 0.28, 0.32);
        ctx.fillStyle = '#111'; ctx.fillRect(-0.12, -0.32, 0.24, 0.08); ctx.fillRect(-0.12, 0.24, 0.24, 0.08);
        ctx.strokeStyle = '#8a9096'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.arc(0, -0.28, 0.06, 0, 7); ctx.arc(0, 0.28, 0.06, 0, 7); ctx.stroke();
        break; }
      case 'clock': { // klocka med visare som snurrar baklänges
        ctx.fillStyle = '#d6cdb8'; ctx.beginPath(); ctx.arc(0, 0, 0.3, 0, 7); ctx.fill();
        ctx.strokeStyle = '#1a1512'; ctx.lineWidth = 0.03; ctx.stroke();
        ctx.lineCap = 'round'; ctx.lineWidth = 0.035; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(-t * 1.5) * 0.2, Math.sin(-t * 1.5) * 0.2); ctx.stroke();
        ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(-t * 18) * 0.26, Math.sin(-t * 18) * 0.26); ctx.stroke();
        ctx.fillStyle = 'rgba(130,8,12,.7)'; ctx.beginPath(); ctx.arc(0.12, 0.1, 0.07, 0, 7); ctx.fill();
        break; }
      case 'handprints': { // glasruta med blodiga händer
        ctx.fillStyle = 'rgba(150,190,200,.35)'; ctx.fillRect(-0.4, -0.12, 0.8, 0.24);
        ctx.strokeStyle = 'rgba(200,230,240,.5)'; ctx.lineWidth = 0.02; ctx.strokeRect(-0.4, -0.12, 0.8, 0.24);
        ctx.fillStyle = 'rgba(150,10,14,.9)';
        for (const [x, y] of [[-0.25, -0.02], [-0.05, 0.04], [0.15, -0.04], [0.3, 0.02]]) {
          ctx.beginPath(); ctx.ellipse(x, y, 0.05, 0.06, 0, 0, 7); ctx.fill();
          for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(x - 0.045 + i * 0.03, y - 0.075, 0.011, 0.035, 0, 0, 7); ctx.fill(); }
        }
        break; }
      case 'doll': { // docka med blodtårar
        ctx.rotate(a.seed * 6);
        ctx.fillStyle = '#9b5a6c'; ctx.beginPath(); ctx.ellipse(0, 0.1, 0.1, 0.16, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#e4cdb8'; ctx.beginPath(); ctx.arc(0, -0.1, 0.11, 0, 7); ctx.fill();
        ctx.fillStyle = '#6b4a2a'; ctx.beginPath(); ctx.arc(0, -0.12, 0.11, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#220'; ctx.fillRect(-0.06, -0.1, 0.03, 0.025); ctx.fillRect(0.03, -0.1, 0.03, 0.025);
        ctx.fillStyle = 'rgba(160,10,14,.95)'; ctx.fillRect(-0.055, -0.075, 0.015, 0.1 + 0.03 * Math.sin(t * 2)); ctx.fillRect(0.04, -0.075, 0.015, 0.1 + 0.03 * Math.sin(t * 2 + 1));
        pool(0.25);
        break; }
      case 'shadow': { // skugga som inte har någon ägare
        ctx.rotate(Math.sin(t * 0.7 + a.seed * 9) * 0.3);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.45); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 0.45, 0.28, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(210,230,240,.35)'; ctx.beginPath(); ctx.ellipse(-0.14, 0, 0.012, 0.03, 0, 0, 7); ctx.ellipse(-0.14 + 0.28, 0, 0.012, 0.03, 0, 0, 7); ctx.fill();
        break; }
    }
    ctx.restore();
  }

  function drawPickup(k, t) {
    ctx.save(); ctx.translate(sx(k.x), sy(k.y)); ctx.scale(TS, TS);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(0.02, 0.05, 0.2, 0.14, 0, 0, 7); ctx.fill();
    if (k.kind === 'medkit') {
      ctx.fillStyle = '#e8e8e8'; ctx.fillRect(-0.16, -0.12, 0.32, 0.24);
      ctx.fillStyle = '#c0242b'; ctx.fillRect(-0.04, -0.09, 0.08, 0.18); ctx.fillRect(-0.12, -0.04, 0.24, 0.08);
    } else {
      ctx.fillStyle = '#5a4a2a'; ctx.fillRect(-0.14, -0.1, 0.28, 0.2);
      ctx.fillStyle = '#d6b24c'; for (let i = 0; i < 4; i++) ctx.fillRect(-0.1 + i * 0.055, -0.06, 0.035, 0.12);
    }
    ctx.restore();
    void t;
  }

  // ---------- Ljus: ficklampa med skuggor, svagt ambient runt Mara, flimrande taklampor ----------
  function lightPoly(g, x, y, a0, a1, range, rays) {
    g.beginPath(); g.moveTo(sx(x), sy(y));
    for (let i = 0; i <= rays; i++) {
      const a = a0 + ((a1 - a0) * i) / rays;
      const d = rayLength(world, x, y, a, range) + 0.12;
      g.lineTo(sx(x + Math.cos(a) * d), sy(y + Math.sin(a) * d));
    }
    g.closePath();
  }
  function cutLight(x, y, a0, a1, range, rays, strength) {
    const cxp = sx(x), cyp = sy(y);
    const grad = dctx.createRadialGradient(cxp, cyp, 0, cxp, cyp, range * TS);
    grad.addColorStop(0, `rgba(0,0,0,${strength})`); grad.addColorStop(0.55, `rgba(0,0,0,${strength * 0.55})`); grad.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = grad;
    lightPoly(dctx, x, y, a0, a1, range, rays);
    dctx.fill();
  }

  function drawDarkness(t) {
    const p = world.player;
    dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = 'rgba(0,0,2,0.965)'; dctx.fillRect(0, 0, W, H);
    dctx.globalCompositeOperation = 'destination-out';
    cutLight(p.x, p.y, p.angle - FLASH_HALF, p.angle + FLASH_HALF, FLASH_RANGE, 44, 0.97 * lightFlick);
    cutLight(p.x, p.y, 0, Math.PI * 2, AMBIENT_R, 72, 0.55);
    if (world.flash > 0) cutLight(p.x, p.y, 0, Math.PI * 2, 6, 60, 0.7); // mynningsflamman lyser upp rummet
    for (const l of lamps) {
      if (!onScreen(l.x, l.y, 4)) continue;
      const f = l.broken ? (Math.sin(t * 17 + l.seed) > 0.55 && Math.sin(t * 3.1 + l.seed) > 0 ? 0.7 : 0.05) : 0.5 + 0.12 * Math.sin(t * 9 + l.seed) * (Math.sin(t * 0.7 + l.seed) > 0.8 ? 3 : 0.4);
      cutLight(l.x, l.y, 0, Math.PI * 2, 3.6, 48, Math.max(0, Math.min(0.85, f)));
    }
    dctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(dark, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Ficklampans kalla sken över det den träffar + röda lysande ögon på varelser i mörkret
  function drawCoolLight() {
    const p = world.player;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(sx(p.x), sy(p.y), 0, sx(p.x), sy(p.y), FLASH_RANGE * TS * 0.8);
    g.addColorStop(0, 'rgba(120,150,170,.14)'); g.addColorStop(1, 'rgba(120,150,170,0)');
    ctx.fillStyle = g;
    lightPoly(ctx, p.x, p.y, p.angle - FLASH_HALF, p.angle + FLASH_HALF, FLASH_RANGE, 30); ctx.fill();
    ctx.restore();
  }

  function drawEyes(t) {
    const p = world.player;
    for (const s of world.stalkers) {
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d > 10 || !onScreen(s.x, s.y)) continue;
      if (rayLength(world, p.x, p.y, Math.atan2(s.y - p.y, s.x - p.x), d) < d - 0.3) continue;
      const a = s.facing, r = TS * 0.16, ex = sx(s.x) + Math.cos(a) * TS * 0.12, ey = sy(s.y) + Math.sin(a) * TS * 0.12;
      for (const side of [-1, 1]) {
        const x = ex + Math.cos(a + Math.PI / 2) * side * TS * 0.05, y = ey + Math.sin(a + Math.PI / 2) * side * TS * 0.05;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,40,30,.95)'); g.addColorStop(1, 'rgba(255,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    void t;
  }

  // Skannerns kompass: pil mot närmaste oskannade anomali, tätare blinkning ju närmare man är
  function drawScannerArrow(t) {
    const p = world.player;
    let best = null, bd = Infinity;
    for (const a of world.anomalies) if (!a.scanned) { const d = Math.hypot(a.x - p.x, a.y - p.y); if (d < bd) { bd = d; best = a; } }
    if (!best || bd < 1.2) return;
    const ang = Math.atan2(best.y - p.y, best.x - p.x), R = TS * 1.35;
    const pulse = 0.5 + 0.5 * Math.sin(t * (2 + Math.max(0, 14 - bd) * 0.6));
    ctx.save(); ctx.translate(sx(p.x) + Math.cos(ang) * R, sy(p.y) + Math.sin(ang) * R); ctx.rotate(ang);
    ctx.globalAlpha = 0.25 + 0.55 * pulse * Math.min(1, 14 / bd);
    ctx.fillStyle = '#58ffa0'; ctx.shadowColor = '#58ffa0'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -7); ctx.lineTo(-3, 0); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawScanRing(t) {
    const a = world.scanTarget; if (!a) return;
    const x = sx(a.x), y = sy(a.y), r = TS * 0.62;
    ctx.save(); ctx.strokeStyle = 'rgba(88,255,160,.9)'; ctx.lineWidth = 3; ctx.shadowColor = '#58ffa0'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * world.scanProgress); ctx.stroke();
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 25); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.stroke();
    const p = world.player; ctx.globalAlpha = 0.6; ctx.setLineDash([4, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx(p.x), sy(p.y)); ctx.lineTo(x, y); ctx.stroke();
    ctx.restore();
  }

  function drawOverlay(t) {
    // filmkorn och vinjett
    ctx.save();
    ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = 'overlay';
    const ox = Math.floor(Math.random() * 160), oy = Math.floor(Math.random() * 160);
    ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.translate(-ox, -oy); ctx.fillRect(0, 0, W + 160, H + 160);
    ctx.restore();
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.7)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    const hp = world.player.hp;
    if (hurtFlash > 0) { ctx.fillStyle = `rgba(190,0,0,${hurtFlash * 0.45})`; ctx.fillRect(0, 0, W, H); }
    if (hp < 35 && !world.over) { // blodig kant och puls när hälsan är låg
      const a = 0.25 + 0.15 * Math.sin(t * 7), g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(150,0,0,0)'); g.addColorStop(1, `rgba(150,0,0,${a * (1 - hp / 35) + 0.15})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (world.over && !world.won) { ctx.fillStyle = 'rgba(120,0,0,.55)'; ctx.fillRect(0, 0, W, H); }
  }

  function drawWorld(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const p = world.player;
    const jx = shake > 0 ? (Math.random() - 0.5) * shake : 0, jy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    cam.x = p.x + jx / TS; cam.y = p.y + jy / TS;
    drawFloorAndWalls();
    for (const k of world.pickups) if (onScreen(k.x, k.y)) drawPickup(k, t);
    for (const a of world.anomalies) if (onScreen(a.x, a.y)) drawAnomaly(a, t);
    for (const s of world.stalkers) if (onScreen(s.x, s.y)) drawStalker(s, t);
    for (const f of world.splats) { // blodstänk när man träffar
      const k = f.t / 0.5;
      ctx.fillStyle = `rgba(140,8,12,${0.9 * (1 - k)})`;
      for (let i = 0; i < 6; i++) { const d = (0.1 + i * 0.07) * (0.4 + k); ctx.beginPath(); ctx.arc(sx(f.x) + Math.cos(f.ang + (i - 2.5) * 0.35) * d * TS, sy(f.y) + Math.sin(f.ang + (i - 2.5) * 0.35) * d * TS, 2.5 - k * 1.5, 0, 7); ctx.fill(); }
    }
    for (const b of world.bullets) { ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx(b.x), sy(b.y)); ctx.lineTo(sx(b.x - b.vx * 0.02), sy(b.y - b.vy * 0.02)); ctx.stroke(); }
    drawGirl(t);
    drawCoolLight();
    drawDarkness(t);
    drawEyes(t);
    drawScanRing(t);
    drawScannerArrow(t);
    drawOverlay(t);
  }

  // ---------- Spel-loop ----------
  let last = performance.now(), raf = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    hurtFlash = Math.max(0, hurtFlash - dt * 1.6); shake = Math.max(0, shake - dt * 30);
    bannerT = Math.max(0, bannerT - dt); $('#bbanner').hidden = bannerT <= 0;
    lightFlick = Math.random() < 0.015 ? 0.6 : Math.min(1, lightFlick + dt * 6);
    if (started && !world.over) {
      const input = { dx: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0), dy: (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0), scan: scanHeld };
      if (mouseAim && mouse) input.aim = Math.atan2(mouse.y - H / 2, mouse.x - W / 2);
      if (fireHeld || touchFire) fire();
      for (const ev of step(world, input, dt)) {
        sound(ev);
        if (ev === 'hurt') { hurtFlash = 1; shake = 8; }
        if (ev === 'scanned') { renderLog(); const a = world.anomalies.filter((x) => x.scanned).at(-1); banner(`📋 Anomali #${a.id}: ${ANOMALY_KINDS[a.kind].label}`, 3); }
        if (ev === 'wake') banner('⚠️ Den vaknar!', 2);
        if (ev === 'spawn') banner('…något rör sig i mörkret', 2);
        if (ev === 'dead' || ev === 'won') finish();
      }
      const near = Math.min(Infinity, ...world.stalkers.map((s) => Math.hypot(s.x - world.player.x, s.y - world.player.y)));
      audio.setIntensity(near < 8 ? 0.6 + 0.4 * (1 - near / 8) : 0.2);
      if (audio.ready && now / 1000 >= nextBeat && near < 8) { audio.tone(58, 0.14, 'sine', 0.35); nextBeat = now / 1000 + 0.3 + near * 0.1; }
    }
    // HUD
    $('#bclock').textContent = `🕑 ${shiftClock(world)}`;
    $('#banom').textContent = `🔎 ${anomaliesScanned(world)}/${ANOMALY_COUNT}`;
    $('#bammo').textContent = world.reload > 0 ? '🔫 laddar om…' : `🔫 ${world.ammo}/${world.reserve}`;
    $('#bammo').classList.toggle('low', world.reload <= 0 && world.ammo <= 3);
    $('#bhp').style.width = `${world.player.hp}%`;
    const sc = $('#bscan');
    sc.hidden = !world.scanTarget;
    if (world.scanTarget) { $('#bscanlabel').textContent = `Skannar anomali #${world.scanTarget.id}…`; $('#bscanfill').style.width = `${Math.min(100, world.scanProgress * 100)}%`; }
    drawWorld(t);
    raf = requestAnimationFrame(frame);
  }
  resize();
  lamps = makeLamps(world);
  renderLog();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', resize);
    audio.close();
    delete window.__bloody;
  };
}

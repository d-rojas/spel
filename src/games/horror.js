import { createWorld, step, nearestMonsterDistance, rayLength, COLS, ROWS, isWall } from '../game/horror.js';

const CANDY_COLORS = ['#ff4d6d', '#ffd23f', '#4dd2ff', '#9b5de5', '#2eea8b'];
const MONSTER_TINTS = [['#1b0f24', '#5b2a7a'], ['#0e1a14', '#1f6b4a'], ['#240f0f', '#7a2a2a']];

export function mount(root) {
  root.innerHTML = `
    <div class="horror">
      <canvas id="hcanvas" aria-label="Horror candy house"></canvas>
      <div class="hud"><span id="htime">⏱ 0 s</span><span id="hcandy">🍬 0</span><button id="hmute" type="button" aria-label="Ljud av/på">🔊</button></div>
      <div id="hstart" class="hover">
        <h2>🏚️ Horror candy house</h2>
        <p>Monster jagar dig i godishuset!<br>Plocka godis och låt dig inte bli uppäten.</p>
        <p class="keys">Styr med piltangenterna ⬆️⬇️⬅️➡️</p>
        <button id="hgo" type="button">Starta</button>
      </div>
      <div id="hover" class="hover" hidden>
        <h2>Du blev uppäten! 👻</h2>
        <p id="hresult"></p>
        <button id="hretry" type="button">Försök igen</button>
      </div>
      <div class="dpad" aria-label="Styrkors">
        <button data-k="up" type="button">▲</button>
        <button data-k="left" type="button">◀</button>
        <button data-k="down" type="button">▼</button>
        <button data-k="right" type="button">▶</button>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const canvas = $('#hcanvas');
  const ctx = canvas.getContext('2d');
  const timeEl = $('#htime'), candyEl = $('#hcandy');

  let world = createWorld();
  window.__horror = { get world() { return world; } }; // för felsökning och automatiska tester
  let started = false;
  let ts = 20, ox = 0, oy = 0, dpr = 1, layer = null;
  let beam = Math.PI / 2;             // ficklampans riktning (radianer), mjukt efter spelarens riktning
  const dark = document.createElement('canvas'); // mörkerlager där ljuskäglan stansas ut
  const BEAM_HALF = Math.PI / 4;      // 45° åt vänster + 45° åt höger = 90° totalt
  const BEAM_RANGE = 6.5;             // rutor

  // ---------- Ljud (WebAudio, startas först efter användarens första tryck) ----------
  let audio = null, muted = false, nextBeat = 0;
  const bestKey = 'spel.horror.best';
  const best = () => { try { return Number(localStorage.getItem(bestKey)) || 0; } catch { return 0; } };

  function initAudio() {
    if (audio) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const drone = ac.createOscillator(); const dg = ac.createGain();
      drone.type = 'sawtooth'; drone.frequency.value = 48; dg.gain.value = 0.025;
      const lfo = ac.createOscillator(); const lg = ac.createGain();
      lfo.frequency.value = 0.15; lg.gain.value = 6; lfo.connect(lg); lg.connect(drone.frequency);
      drone.connect(dg); dg.connect(ac.destination); drone.start(); lfo.start();
      audio = { ac, dg };
    } catch { audio = null; }
  }
  function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
    if (!audio || muted) return;
    const { ac } = audio, t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
  }
  const thump = () => { tone(62, 0.14, 'sine', 0.35); setTimeout(() => tone(55, 0.14, 'sine', 0.25), 150); };
  function sound(ev) {
    if (ev === 'candy') { tone(880, 0.1, 'triangle', 0.15); setTimeout(() => tone(1320, 0.12, 'triangle', 0.15), 70); }
    if (ev === 'spawn') tone(110, 0.8, 'sawtooth', 0.12, 55);
    if (ev === 'eaten') { tone(220, 0.9, 'sawtooth', 0.35, 40); tone(90, 0.9, 'square', 0.2, 30); }
  }

  // ---------- Styrning ----------
  const keys = new Set();
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
  function onKeyDown(e) {
    const k = KEYMAP[e.key];
    if (!k) {
      if ((e.key === 'Enter' || e.key === ' ') && !started) { e.preventDefault(); start(); }
      return;
    }
    e.preventDefault();
    if (!started) { start(); return; }
    keys.add(k);
  }
  const onKeyUp = (e) => { const k = KEYMAP[e.key]; if (k) keys.delete(k); };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => keys.clear());
  for (const b of root.querySelectorAll('.dpad button')) {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (started) keys.add(k); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => keys.delete(k));
  }
  $('#hmute').addEventListener('click', () => {
    muted = !muted;
    $('#hmute').textContent = muted ? '🔇' : '🔊';
    if (audio) audio.dg.gain.value = muted ? 0 : 0.025;
  });

  function start() {
    initAudio();
    world = createWorld();
    started = true;
    keys.clear();
    $('#hstart').hidden = true;
    $('#hover').hidden = true;
  }
  $('#hgo').addEventListener('click', start);
  $('#hretry').addEventListener('click', start);

  // ---------- Rendering ----------
  function buildLayer() {
    layer = document.createElement('canvas');
    layer.width = Math.ceil(COLS * ts * dpr);
    layer.height = Math.ceil(ROWS * ts * dpr);
    const c = layer.getContext('2d');
    c.scale(dpr, dpr);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const px = x * ts, py = y * ts;
        if (isWall(world, x, y)) {
          c.fillStyle = '#e0457b'; c.fillRect(px, py, ts, ts);
          c.fillStyle = '#fff1f6'; // glasyr
          c.beginPath(); c.roundRect(px + ts * 0.08, py + ts * 0.08, ts * 0.84, ts * 0.6, ts * 0.25); c.fill();
          c.fillStyle = '#fff1f6';
          c.beginPath(); c.arc(px + ts * 0.3, py + ts * 0.72, ts * 0.12, 0, 7); c.arc(px + ts * 0.7, py + ts * 0.78, ts * 0.15, 0, 7); c.fill();
          c.fillStyle = ['#ffd23f', '#4dd2ff', '#2eea8b'][(x * 7 + y * 13) % 3]; // strössel
          c.fillRect(px + ts * 0.25, py + ts * 0.3, ts * 0.18, ts * 0.06);
          c.fillRect(px + ts * 0.6, py + ts * 0.42, ts * 0.06, ts * 0.18);
        } else {
          c.fillStyle = (x + y) % 2 ? '#3a2218' : '#40271b'; c.fillRect(px, py, ts, ts);
          c.strokeStyle = '#0003'; c.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
        }
      }
    }
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = canvas;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ts = Math.max(8, Math.floor(Math.min(w / COLS, h / ROWS)));
    ox = Math.floor((w - COLS * ts) / 2);
    oy = Math.floor((h - ROWS * ts) / 2);
    buildLayer();
  }
  window.addEventListener('resize', resize);

  function drawCandy(c, t) {
    const cx = ox + (c.x + 0.5) * ts, cy = oy + (c.y + 0.5) * ts + Math.sin(t * 3 + c.x) * ts * 0.04;
    const col = CANDY_COLORS[c.kind % CANDY_COLORS.length];
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.sin(t * 2 + c.y) * 0.2);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(-ts * 0.38, -ts * 0.18); ctx.lineTo(-ts * 0.18, 0); ctx.lineTo(-ts * 0.38, ts * 0.18); ctx.closePath();
    ctx.moveTo(ts * 0.38, -ts * 0.18); ctx.lineTo(ts * 0.18, 0); ctx.lineTo(ts * 0.38, ts * 0.18); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, ts * 0.22, ts * 0.17, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6'; ctx.beginPath(); ctx.ellipse(-ts * 0.06, -ts * 0.06, ts * 0.08, ts * 0.05, 0, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawMonsterBody(m, t) {
    const [dark, rim] = MONSTER_TINTS[m.hue % 3];
    const x = ox + m.x * ts, y = oy + m.y * ts;
    const r = ts * 0.44 * (1 + Math.sin(t * 7 + m.x * 3) * 0.05);
    const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.2, x, y, r);
    g.addColorStop(0, rim); g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) { // taggig kropp
      const a = (i / 16) * Math.PI * 2, rr = r * (i % 2 ? 1 : 0.86);
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.fill();
    ctx.fillStyle = '#1a0008'; // gapande mun
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.35, r * 0.62, r * 0.3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; // vassa tänder
    const n = 6, w = (r * 1.24) / n;
    for (let i = 0; i < n; i++) {
      const tx = x - r * 0.62 + i * w;
      ctx.beginPath(); ctx.moveTo(tx, y + r * 0.1); ctx.lineTo(tx + w, y + r * 0.1); ctx.lineTo(tx + w / 2, y + r * 0.34); ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx, y + r * 0.6); ctx.lineTo(tx + w, y + r * 0.6); ctx.lineTo(tx + w / 2, y + r * 0.36); ctx.fill();
    }
  }

  function drawEyes(m) { // lyser i mörkret så man ser dem komma
    const x = ox + m.x * ts, y = oy + m.y * ts - ts * 0.1;
    for (const s of [-1, 1]) {
      const ex = x + s * ts * 0.15;
      const g = ctx.createRadialGradient(ex, y, 0, ex, y, ts * 0.3);
      g.addColorStop(0, '#ff3030'); g.addColorStop(0.35, '#ff303099'); g.addColorStop(1, '#ff303000');
      ctx.fillStyle = g; ctx.fillRect(ex - ts * 0.3, y - ts * 0.3, ts * 0.6, ts * 0.6);
      ctx.fillStyle = '#ffeb3b'; ctx.beginPath(); ctx.ellipse(ex, y, ts * 0.075, ts * 0.06, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#000'; ctx.fillRect(ex - ts * 0.012, y - ts * 0.06, ts * 0.024, ts * 0.12);
    }
  }

  function drawPlayer() {
    const p = world.player, x = ox + p.x * ts, y = oy + p.y * ts;
    ctx.fillStyle = '#0006'; ctx.beginPath(); ctx.ellipse(x, y + ts * 0.12, ts * 0.3, ts * 0.2, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#3d8bfd'; ctx.beginPath(); ctx.arc(x, y, ts * 0.3, 0, 7); ctx.fill(); // jacka
    ctx.fillStyle = '#ffd9b3'; ctx.beginPath(); ctx.arc(x + p.fx * ts * 0.05, y + p.fy * ts * 0.05, ts * 0.2, 0, 7); ctx.fill(); // huvud
    ctx.fillStyle = '#5a3a1a'; ctx.beginPath(); ctx.arc(x - p.fx * ts * 0.03, y - p.fy * ts * 0.03, ts * 0.2, 0, 7); // hår bak
    ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffd9b3'; ctx.beginPath(); ctx.arc(x + p.fx * ts * 0.06, y + p.fy * ts * 0.06, ts * 0.16, 0, 7); ctx.fill();
    ctx.fillStyle = '#222';
    for (const s of [-1, 1]) { // ögon i gångriktningen
      ctx.beginPath(); ctx.arc(x + p.fx * ts * 0.12 - p.fy * s * ts * 0.06, y + p.fy * ts * 0.12 + p.fx * s * ts * 0.06, ts * 0.03, 0, 7); ctx.fill();
    }
  }

  function draw(t, dt) {
    const W = canvas.width / dpr, H = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0d0610'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(layer, ox, oy, COLS * ts, ROWS * ts);
    for (const c of world.candies) drawCandy(c, t);
    for (const m of world.monsters) drawMonsterBody(m, t);

    // Mörker: allt är mörkt utom en 90° ljuskägla framför spelaren som stoppas av väggar.
    const p = world.player, px = ox + p.x * ts, py = oy + p.y * ts;
    const target = Math.atan2(p.fy, p.fx);
    let diff = target - beam;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // kortaste vägen runt
    beam += diff * Math.min(1, dt * 14);
    const flicker = 1 + Math.sin(t * 9) * 0.03 + (Math.sin(t * 23) > 0.97 ? -0.2 : 0);
    const range = BEAM_RANGE * flicker;

    dark.width = canvas.width; dark.height = canvas.height;
    const dc = dark.getContext('2d');
    dc.setTransform(dpr, 0, 0, dpr, 0, 0);
    dc.fillStyle = 'rgba(6,0,10,0.97)'; dc.fillRect(0, 0, W, H);
    dc.globalCompositeOperation = 'destination-out';
    const punch = (half, strength) => {
      dc.beginPath(); dc.moveTo(px, py);
      const rays = 48;
      for (let i = 0; i <= rays; i++) {
        const a = beam - half + (i / rays) * half * 2;
        const len = rayLength(world, p.x, p.y, a, range);
        dc.lineTo(px + Math.cos(a) * len * ts, py + Math.sin(a) * len * ts);
      }
      dc.closePath();
      const g = dc.createRadialGradient(px, py, ts * 0.3, px, py, range * ts);
      g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.6, `rgba(0,0,0,${strength * 0.7})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      dc.fillStyle = g; dc.fill();
    };
    punch(BEAM_HALF * 1.12, 0.45); // mjuk kant
    punch(BEAM_HALF, 0.95);        // själva ljuskäglan
    ctx.drawImage(dark, 0, 0, W, H);
    drawPlayer(); // spelaren syns alltid, även utanför ljuset
    // Ficklampans glödande lins
    const lens = ctx.createRadialGradient(px, py, 0, px, py, ts * 0.9);
    lens.addColorStop(0, 'rgba(255,240,180,0.25)'); lens.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = lens; ctx.fillRect(px - ts, py - ts, ts * 2, ts * 2);

    for (const m of world.monsters) drawEyes(m);

    const d = nearestMonsterDistance(world);
    if (started && !world.over && d < 4) { // röd kant när något är nära
      const a = (1 - d / 4) * (0.35 + 0.15 * Math.sin(t * 12));
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.65);
      v.addColorStop(0, 'rgba(200,0,0,0)'); v.addColorStop(1, `rgba(200,0,0,${a})`);
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------- Spel-loop ----------
  let last = performance.now();
  let raf = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (started && !world.over) {
      const input = { dx: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0), dy: (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) };
      for (const ev of step(world, input, dt)) {
        sound(ev);
        if (ev === 'eaten') {
          const secs = Math.floor(world.time);
          const prev = best();
          if (secs > prev) { try { localStorage.setItem(bestKey, String(secs)); } catch { /* ignoreras */ } }
          $('#hresult').textContent = `Du överlevde ${secs} s och plockade ${world.collected} godis. Rekord: ${Math.max(secs, prev)} s`;
          $('#hover').hidden = false;
          keys.clear();
        }
      }
      if (audio && !muted && now / 1000 >= nextBeat) {
        const d = nearestMonsterDistance(world);
        if (d < 6) { thump(); nextBeat = now / 1000 + 0.35 + d * 0.12; }
      }
    }
    timeEl.textContent = `⏱ ${Math.floor(world.time)} s`;
    candyEl.textContent = `🍬 ${world.collected}`;
    draw(now / 1000, dt);
    raf = requestAnimationFrame(frame);
  }
  resize();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    if (audio) audio.ac.close();
    delete window.__horror;
  };
}

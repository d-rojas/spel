import { createWorld, step, shoot, nearestMonsterDistance, rayLength, isWall, START_AMMO, AMMO_PER_CANDY, SHOTS_TO_KILL } from '../game/horror.js';

// Två teman på samma spelmotor: godishuset och det läskiga (spök)huset.
const THEMES = {
  candy: {
    title: '🏚️ Horror candy house',
    intro: 'Monster jagar dig i godishuset!',
    pickup: { icon: '🍬', name: 'godis' },
    overTitle: 'Du blev uppäten! 👻',
    eye: { glow: '#ff3030', iris: '#ffeb3b' },
    monsterStyle: 'teeth',
    tints: [['#1b0f24', '#5b2a7a'], ['#0e1a14', '#1f6b4a'], ['#240f0f', '#7a2a2a']],
    floor: ['#3a2218', '#40271b'],
    wall: 'candy',
    pickupStyle: 'candy',
  },
  haunted: {
    title: '👻 Läskiga huset',
    intro: 'Spöken spökar i det gamla huset!',
    pickup: { icon: '🔮', name: 'kristaller' },
    overTitle: 'Spökena tog dig! 👻',
    eye: { glow: '#5df2ff', iris: '#10202a' },
    monsterStyle: 'ghost',
    tints: [['#9fb4e8', '#eef2ff'], ['#9be0c4', '#ecfff7'], ['#d2a8ea', '#fbefff']],
    floor: ['#2a1d14', '#33241a'],
    wall: 'stone',
    pickupStyle: 'orb',
  },
};
const CANDY_COLORS = ['#ff4d6d', '#ffd23f', '#4dd2ff', '#9b5de5', '#2eea8b'];

function createGame(theme) {
  return function mount(root) {
    root.innerHTML = `
    <div class="horror">
      <canvas id="hcanvas" aria-label="${theme.title}"></canvas>
      <div class="hud">
        <span id="htime">⏱ 0 s</span>
        <span id="hcandy">${theme.pickup.icon} 0</span>
        <span id="hammo" class="ammo" title="Skott kvar">🔫 ${START_AMMO}</span>
        <button id="hmute" type="button" aria-label="Ljud av/på">🔊</button>
      </div>
      <div id="hstart" class="hover">
        <h2>${theme.title}</h2>
        <p>${theme.intro}<br>Plocka ${theme.pickup.name} och låt dig inte bli uppäten.</p>
        <p class="keys">Styr med piltangenterna ⬆️⬇️⬅️➡️<br>Mellanslag skjuter 🔫 (${SHOTS_TO_KILL} skott dödar ett monster)<br>Du har ${START_AMMO} skott · ${theme.pickup.icon} ger +${AMMO_PER_CANDY} skott</p>
        <button id="hgo" type="button">Starta</button>
      </div>
      <div id="hover" class="hover" hidden>
        <h2>${theme.overTitle}</h2>
        <p id="hresult"></p>
        <button id="hretry" type="button">Försök igen</button>
      </div>
      <button class="fire" id="hfire" type="button" aria-label="Skjut">🔫</button>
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
    const timeEl = $('#htime'), candyEl = $('#hcandy'), ammoEl = $('#hammo');

    let world = createWorld();
    window.__horror = { get world() { return world; } }; // för felsökning och automatiska tester
    let started = false;
    let ts = 20, ox = 0, oy = 0, dpr = 1, layer = null;
    let beam = Math.PI / 2;             // ficklampans riktning (radianer), mjukt efter spelarens riktning
    const dark = document.createElement('canvas'); // mörkerlager där ljuskäglan stansas ut
    const BEAM_HALF = Math.PI / 4;      // 45° åt vänster + 45° åt höger = 90° totalt
    const BEAM_RANGE = 6.5;             // rutor
    let muzzle = 0;                     // sekunder kvar av mynningsflamman
    let particles = [];

    // ---------- Ljud (WebAudio, startas först efter användarens första tryck) ----------
    let audio = null, muted = false, nextBeat = 0;
    const bestKey = 'spel.horror.best.' + (theme === THEMES.haunted ? 'haunted' : 'candy');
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
      if (ev === 'shoot') tone(520, 0.09, 'square', 0.18, 90);
      if (ev === 'hit') tone(160, 0.12, 'sawtooth', 0.22, 60);
      if (ev === 'kill') { tone(300, 0.4, 'sawtooth', 0.25, 50); tone(150, 0.4, 'triangle', 0.2, 40); }
      if (ev === 'empty') tone(90, 0.05, 'square', 0.12);
    }

    // ---------- Styrning ----------
    const keys = new Set();
    const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };

    function fire() {
      if (!started || world.over) return;
      for (const ev of shoot(world)) {
        sound(ev);
        if (ev === 'shoot') muzzle = 0.08;
      }
    }
    function onKeyDown(e) {
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (!started) start();
        else if (!e.repeat) fire(); // ett tryck = ett skott
        return;
      }
      const k = KEYMAP[e.key];
      if (!k) {
        if (e.key === 'Enter' && !started) { e.preventDefault(); start(); }
        return;
      }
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
    $('#hfire').addEventListener('pointerdown', (e) => { e.preventDefault(); fire(); });
    $('#hmute').addEventListener('click', () => {
      muted = !muted;
      $('#hmute').textContent = muted ? '🔇' : '🔊';
      if (audio) audio.dg.gain.value = muted ? 0 : 0.025;
    });

    function start() {
      initAudio();
      world = createWorld(); // ny slumpad bana varje gång
      buildLayer();
      beam = Math.PI / 2;
      particles = [];
      started = true;
      keys.clear();
      $('#hstart').hidden = true;
      $('#hover').hidden = true;
    }
    $('#hgo').addEventListener('click', start);
    $('#hretry').addEventListener('click', start);

    // ---------- Rendering ----------
    function paintWall(c, x, y, px, py) {
      if (theme.wall === 'candy') {
        c.fillStyle = '#e0457b'; c.fillRect(px, py, ts, ts);
        c.fillStyle = '#fff1f6'; // glasyr
        c.beginPath(); c.roundRect(px + ts * 0.08, py + ts * 0.08, ts * 0.84, ts * 0.6, ts * 0.25); c.fill();
        c.beginPath(); c.arc(px + ts * 0.3, py + ts * 0.72, ts * 0.12, 0, 7); c.arc(px + ts * 0.7, py + ts * 0.78, ts * 0.15, 0, 7); c.fill();
        c.fillStyle = ['#ffd23f', '#4dd2ff', '#2eea8b'][(x * 7 + y * 13) % 3]; // strössel
        c.fillRect(px + ts * 0.25, py + ts * 0.3, ts * 0.18, ts * 0.06);
        c.fillRect(px + ts * 0.6, py + ts * 0.42, ts * 0.06, ts * 0.18);
      } else { // gammal stenmur med mossa
        c.fillStyle = '#4b4b5a'; c.fillRect(px, py, ts, ts);
        c.strokeStyle = '#25252f'; c.lineWidth = Math.max(1, ts * 0.05);
        const bh = ts / 3;
        for (let r = 0; r < 3; r++) {
          const off = (r + x + y) % 2 ? ts * 0.3 : 0;
          c.strokeRect(px + off - ts * 0.3, py + r * bh, ts * 0.6, bh);
          c.strokeRect(px + off + ts * 0.3, py + r * bh, ts * 0.6, bh);
        }
        if ((x * 5 + y * 11) % 4 === 0) { c.fillStyle = '#3f6b3f99'; c.beginPath(); c.arc(px + ts * 0.3, py + ts * 0.85, ts * 0.2, 0, 7); c.fill(); }
        if ((x * 3 + y * 7) % 5 === 0) { c.strokeStyle = '#1a1a22'; c.beginPath(); c.moveTo(px + ts * 0.5, py + ts * 0.1); c.lineTo(px + ts * 0.4, py + ts * 0.5); c.lineTo(px + ts * 0.55, py + ts * 0.9); c.stroke(); }
      }
    }

    function buildLayer() {
      const { cols, rows } = world;
      layer = document.createElement('canvas');
      layer.width = Math.ceil(cols * ts * dpr);
      layer.height = Math.ceil(rows * ts * dpr);
      const c = layer.getContext('2d');
      c.scale(dpr, dpr);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const px = x * ts, py = y * ts;
          if (isWall(world, x, y)) paintWall(c, x, y, px, py);
          else {
            c.fillStyle = theme.floor[(x + y) % 2]; c.fillRect(px, py, ts, ts);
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
      // Rutstorleken är fast; kameran följer spelaren över den större banan.
      ts = Math.max(20, Math.min(64, Math.round(Math.min(w / 17, h / 11))));
      buildLayer();
    }
    window.addEventListener('resize', resize);

    // Kameran centreras på spelaren men stannar vid banans kanter (och centrerar banan om den ryms).
    function updateCamera() {
      const W = canvas.width / dpr, H = canvas.height / dpr;
      const fit = (view, map, center) => (map <= view ? Math.round((view - map) / 2) : Math.round(Math.min(0, Math.max(view - map, view / 2 - center))));
      ox = fit(W, world.cols * ts, world.player.x * ts);
      oy = fit(H, world.rows * ts, world.player.y * ts);
    }

    function drawPickup(c, t) {
      const cx = ox + (c.x + 0.5) * ts, cy = oy + (c.y + 0.5) * ts + Math.sin(t * 3 + c.x) * ts * 0.04;
      ctx.save(); ctx.translate(cx, cy);
      if (theme.pickupStyle === 'orb') { // glödande kristallkula
        const g = ctx.createRadialGradient(-ts * 0.05, -ts * 0.06, 0, 0, 0, ts * 0.26);
        g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#6fe3ff'); g.addColorStop(1, '#2a6bff');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, ts * 0.22, 0, 7); ctx.fill();
        ctx.fillStyle = '#6fe3ff44'; ctx.beginPath(); ctx.arc(0, 0, ts * 0.34, 0, 7); ctx.fill();
      } else {
        ctx.rotate(Math.sin(t * 2 + c.y) * 0.2);
        ctx.fillStyle = CANDY_COLORS[c.kind % CANDY_COLORS.length];
        ctx.beginPath(); ctx.moveTo(-ts * 0.38, -ts * 0.18); ctx.lineTo(-ts * 0.18, 0); ctx.lineTo(-ts * 0.38, ts * 0.18); ctx.closePath();
        ctx.moveTo(ts * 0.38, -ts * 0.18); ctx.lineTo(ts * 0.18, 0); ctx.lineTo(ts * 0.38, ts * 0.18); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0, ts * 0.22, ts * 0.17, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff6'; ctx.beginPath(); ctx.ellipse(-ts * 0.06, -ts * 0.06, ts * 0.08, ts * 0.05, 0, 0, 7); ctx.fill();
      }
      ctx.restore();
    }

    function drawMonsterBody(m, t) {
      const [dark1, light1] = theme.tints[m.hue % 3];
      const x = ox + m.x * ts, y = oy + m.y * ts;
      const r = ts * 0.44 * (1 + Math.sin(t * 7 + m.x * 3) * 0.05);
      const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.2, x, y, r);
      if (theme.monsterStyle === 'ghost') {
        g.addColorStop(0, light1); g.addColorStop(1, dark1);
        ctx.fillStyle = g; ctx.globalAlpha = 0.92;
        ctx.beginPath(); ctx.arc(x, y - r * 0.1, r, Math.PI, 0); // kupol
        const waves = 5;
        for (let i = waves; i >= 0; i--) { // vågig underkant
          const px = x - r + (i / waves) * r * 2;
          ctx.lineTo(px, y + r * 0.85 + Math.sin(t * 6 + i * 1.7) * r * 0.12);
        }
        ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = '#10202a'; // gapande mun
        ctx.beginPath(); ctx.ellipse(x, y + r * 0.4, r * 0.2, r * 0.3, 0, 0, 7); ctx.fill();
      } else {
        g.addColorStop(0, light1); g.addColorStop(1, dark1);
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
      if (m.flash > 0) { // vit blixt när monstret träffas
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, m.flash / 0.15) * 0.8})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
    }

    function drawEyes(m) { // lyser i mörkret så man ser dem komma
      const x = ox + m.x * ts, y = oy + m.y * ts - ts * 0.1;
      const { glow, iris } = theme.eye;
      for (const s of [-1, 1]) {
        const ex = x + s * ts * 0.15;
        const g = ctx.createRadialGradient(ex, y, 0, ex, y, ts * 0.3);
        g.addColorStop(0, glow); g.addColorStop(0.35, glow + '99'); g.addColorStop(1, glow + '00');
        ctx.fillStyle = g; ctx.fillRect(ex - ts * 0.3, y - ts * 0.3, ts * 0.6, ts * 0.6);
        ctx.fillStyle = iris; ctx.beginPath(); ctx.ellipse(ex, y, ts * 0.075, ts * 0.06, 0, 0, 7); ctx.fill();
        ctx.fillStyle = theme.monsterStyle === 'ghost' ? '#fff' : '#000';
        ctx.fillRect(ex - ts * 0.012, y - ts * 0.06, ts * 0.024, ts * 0.12);
      }
    }

    function drawPlayer() {
      const p = world.player, x = ox + p.x * ts, y = oy + p.y * ts;
      ctx.fillStyle = '#0006'; ctx.beginPath(); ctx.ellipse(x, y + ts * 0.12, ts * 0.3, ts * 0.2, 0, 0, 7); ctx.fill();
      // pistol: ett skaft och ett pipa som pekar dit man tittar
      const bx = x + p.fx * ts * 0.18, by = y + p.fy * ts * 0.18;
      const tx = x + p.fx * ts * 0.58, ty = y + p.fy * ts * 0.58;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#2b2b33'; ctx.lineWidth = ts * 0.13; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = '#8f8f9c'; ctx.lineWidth = ts * 0.05; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = '#3d8bfd'; ctx.beginPath(); ctx.arc(x, y, ts * 0.3, 0, 7); ctx.fill(); // jacka
      ctx.fillStyle = '#ffd9b3'; ctx.beginPath(); ctx.arc(bx, by, ts * 0.08, 0, 7); ctx.fill(); // handen på pistolen
      ctx.fillStyle = '#5a3a1a'; ctx.beginPath(); ctx.arc(x - p.fx * ts * 0.03, y - p.fy * ts * 0.03, ts * 0.2, 0, 7); ctx.fill(); // hår
      ctx.fillStyle = '#ffd9b3'; ctx.beginPath(); ctx.arc(x + p.fx * ts * 0.06, y + p.fy * ts * 0.06, ts * 0.16, 0, 7); ctx.fill(); // ansikte
      ctx.fillStyle = '#222';
      for (const s of [-1, 1]) { // ögon i gångriktningen
        ctx.beginPath(); ctx.arc(x + p.fx * ts * 0.12 - p.fy * s * ts * 0.06, y + p.fy * ts * 0.12 + p.fx * s * ts * 0.06, ts * 0.03, 0, 7); ctx.fill();
      }
      if (muzzle > 0) { // mynningsflamma
        const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, ts * 0.5);
        g.addColorStop(0, '#fff7c2'); g.addColorStop(0.4, '#ffb52e99'); g.addColorStop(1, '#ff6a0000');
        ctx.fillStyle = g; ctx.fillRect(tx - ts * 0.5, ty - ts * 0.5, ts, ts);
      }
    }

    function drawShots() {
      ctx.lineCap = 'round';
      for (const b of world.bullets) {
        const x = ox + b.x * ts, y = oy + b.y * ts, len = Math.hypot(b.vx, b.vy) || 1;
        const tx = (b.vx / len) * ts * 0.45, ty = (b.vy / len) * ts * 0.45;
        ctx.strokeStyle = '#ffdf6e66'; ctx.lineWidth = ts * 0.22; ctx.beginPath(); ctx.moveTo(x - tx, y - ty); ctx.lineTo(x, y); ctx.stroke();
        ctx.strokeStyle = '#fff6b0'; ctx.lineWidth = ts * 0.09; ctx.beginPath(); ctx.moveTo(x - tx, y - ty); ctx.lineTo(x, y); ctx.stroke();
      }
      for (const q of particles) {
        ctx.globalAlpha = Math.max(0, q.life / 0.6);
        ctx.fillStyle = q.color;
        ctx.beginPath(); ctx.arc(ox + q.x * ts, oy + q.y * ts, ts * 0.07, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function draw(t, dt) {
      const W = canvas.width / dpr, H = canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      updateCamera();
      ctx.fillStyle = '#0d0610'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(layer, ox, oy, world.cols * ts, world.rows * ts);
      for (const c of world.candies) drawPickup(c, t);
      for (const m of world.monsters) drawMonsterBody(m, t);

      // Mörker: allt är helt mörkt utom en 90° ljuskägla framför spelaren som stoppas av väggar.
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
      dc.fillStyle = '#06000a'; dc.fillRect(0, 0, W, H);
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
      drawShots();  // skott och gnistor lyser i mörkret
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
      muzzle = Math.max(0, muzzle - dt);
      if (started && !world.over) {
        const input = { dx: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0), dy: (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) };
        for (const ev of step(world, input, dt)) {
          sound(ev);
          if (ev === 'eaten') {
            const secs = Math.floor(world.time);
            const prev = best();
            if (secs > prev) { try { localStorage.setItem(bestKey, String(secs)); } catch { /* ignoreras */ } }
            $('#hresult').textContent = `Du överlevde ${secs} s, plockade ${world.collected} ${theme.pickup.name} och dödade ${world.kills} monster. Rekord: ${Math.max(secs, prev)} s`;
            $('#hover').hidden = false;
            keys.clear();
          }
        }
        for (const b of world.burst.splice(0)) { // gnistor där ett monster dog
          for (let i = 0; i < 14; i++) {
            const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3;
            particles.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6, color: theme.eye.glow });
          }
        }
        if (audio && !muted && now / 1000 >= nextBeat) {
          const d = nearestMonsterDistance(world);
          if (d < 6) { thump(); nextBeat = now / 1000 + 0.35 + d * 0.12; }
        }
      }
      for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
      particles = particles.filter((q) => q.life > 0);

      timeEl.textContent = `⏱ ${Math.floor(world.time)} s`;
      candyEl.textContent = `${theme.pickup.icon} ${world.collected}`;
      ammoEl.textContent = world.ammo > 0 ? `🔫 ${world.ammo}` : '🔫 0 – slut!';
      ammoEl.classList.toggle('low', world.ammo <= 3);
      draw(now / 1000, dt);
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
      if (audio) audio.ac.close();
      delete window.__horror;
    };
  };
}

export const mountCandy = createGame(THEMES.candy);
export const mountHaunted = createGame(THEMES.haunted);

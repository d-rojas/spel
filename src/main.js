import './style.css';
import { createWorld, update, tap, newWord } from './game/balloons.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const wordEl = document.getElementById('word');
const winEl = document.getElementById('win');
const statusEl = document.getElementById('status');

const world = createWorld(300, 300);
window.__spel = { world }; // för felsökning och automatiska tester

function renderWord() {
  wordEl.replaceChildren(
    ...[...world.word].map((ch, i) => {
      const el = document.createElement('span');
      el.className = 'letter' + (world.found[i] ? ' off' : '');
      el.textContent = ch;
      return el;
    }),
  );
  winEl.hidden = !world.won;
}
renderWord();

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const { clientWidth: w, clientHeight: h } = canvas;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  world.width = w;
  world.height = h;
}
window.addEventListener('resize', resize);
resize();

canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  if (tap(world, e.clientX - rect.left, e.clientY - rect.top) === 'hit') renderWord();
});

document.getElementById('again').addEventListener('click', () => {
  newWord(world);
  renderWord();
});

function draw(now) {
  ctx.clearRect(0, 0, world.width, world.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const b of world.balloons) {
    const x = b.x + (b.wobble > 0 ? Math.sin(now / 25) * 6 : 0);
    ctx.strokeStyle = '#0003';
    ctx.beginPath();
    ctx.moveTo(x, b.y + b.r);
    ctx.lineTo(x, b.y + b.r + 28);
    ctx.stroke();
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.ellipse(x, b.y, b.r * 0.85, b.r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${Math.round(b.r * 1.1)}px system-ui, sans-serif`;
    ctx.fillText(b.letter, x, b.y + 2);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(world, dt);
  draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Visar vilken commit/build som är live, för att bekräfta att deployen fungerade.
statusEl.textContent = `build ${__COMMIT__} · ${__BUILD_TIME__.slice(0, 16).replace('T', ' ')} UTC`;

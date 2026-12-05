import './style.css';
import { createWorld, update, tap } from './game/balloons.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const statusEl = document.getElementById('status');

let world = createWorld(300, 300);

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
  tap(world, e.clientX - rect.left, e.clientY - rect.top);
  scoreEl.textContent = `Score: ${world.score}`;
});

function draw() {
  ctx.clearRect(0, 0, world.width, world.height);
  for (const b of world.balloons) {
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.r * 0.85, b.r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0003';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + b.r);
    ctx.lineTo(b.x, b.y + b.r + 25);
    ctx.stroke();
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(world, dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Deploy check: shows which commit/build is live, so you can confirm the pipeline worked.
statusEl.textContent = `build ${__COMMIT__} · ${__BUILD_TIME__.slice(0, 16).replace('T', ' ')} UTC`;

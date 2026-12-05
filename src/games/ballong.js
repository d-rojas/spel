import { createWorld, update, tap, newWord } from '../game/balloons.js';

export function mount(root) {
  root.innerHTML = `
    <header class="ballong-head"><div id="word" aria-live="polite"></div></header>
    <canvas id="game" aria-label="Ballongspel"></canvas>
    <div id="win" hidden>
      <div class="smile">😊</div>
      <p>Bra jobbat!</p>
      <button id="again" type="button">Nytt ord</button>
    </div>`;
  const canvas = root.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const wordEl = root.querySelector('#word');
  const winEl = root.querySelector('#win');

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

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = canvas;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    world.width = w;
    world.height = h;
  }

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    if (tap(world, e.clientX - rect.left, e.clientY - rect.top) === 'hit') renderWord();
  });
  root.querySelector('#again').addEventListener('click', () => {
    newWord(world);
    renderWord();
  });
  window.addEventListener('resize', resize);
  renderWord();
  resize();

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
  let raf = requestAnimationFrame(function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(world, dt);
    draw(now);
    raf = requestAnimationFrame(frame);
  });

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    delete window.__spel;
  };
}

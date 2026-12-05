import './style.css';
import { mount as ballong } from './games/ballong.js';
import { mount as farg } from './games/farg.js';
import { mount as horror } from './games/horror.js';
import { mount as laskiga } from './games/laskiga.js';

// Lägg till nya spel här: id används i URL:en (#ballong), label visas i menyn.
const GAMES = [
  { id: 'ballong', label: '🎈 Ballong', mount: ballong },
  { id: 'farg', label: '🐰 Gissa färg', mount: farg },
  { id: 'horror', label: '🍭 Horror candy house', mount: horror },
  { id: 'laskiga', label: '👻 Läskiga huset', mount: laskiga },
];

const nav = document.getElementById('nav');
const stage = document.getElementById('stage');
const statusEl = document.getElementById('status');
let unmount = null;

function show(id) {
  const game = GAMES.find((g) => g.id === id) ?? GAMES[0];
  if (unmount) unmount();
  stage.replaceChildren();
  stage.dataset.game = game.id;
  unmount = game.mount(stage);
  for (const btn of nav.children) btn.setAttribute('aria-current', String(btn.dataset.id === game.id));
}

for (const g of GAMES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.id = g.id;
  btn.textContent = g.label;
  btn.addEventListener('click', () => { location.hash = g.id; });
  nav.append(btn);
}
// Helskärmsknapp (Fullscreen API finns inte på iPhone – där används "Lägg till på hemskärmen").
const root = document.documentElement;
const canFs = root.requestFullscreen || root.webkitRequestFullscreen;
if (canFs) {
  const fs = document.createElement('button');
  fs.type = 'button'; fs.id = 'fsBtn'; fs.textContent = '⛶'; fs.title = 'Helskärm'; fs.setAttribute('aria-label', 'Helskärm');
  fs.addEventListener('click', () => {
    const on = document.fullscreenElement || document.webkitFullscreenElement;
    if (on) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch { /* ignoreras */ }
    }
  });
  nav.append(fs);
}
window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));

// Visar vilken commit/build som är live, för att bekräfta att deployen fungerade.
statusEl.textContent = `build ${__COMMIT__} · ${__BUILD_TIME__.slice(0, 16).replace('T', ' ')} UTC`;

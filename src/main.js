import './style.css';
import { mount as ballong } from './games/ballong.js';
import { mount as farg } from './games/farg.js';
import { mount as horror } from './games/horror.js';
import { mount as laskiga } from './games/laskiga.js';
import { mount as bloody } from './games/bloody.js';
import { mount as alien } from './games/alien.js';

// Lägg till nya spel här: id används i URL:en (#ballong), label visas i menyn.
const GAMES = [
  { id: 'ballong', label: '🎈 Ballong', mount: ballong },
  { id: 'farg', label: '🐰 Gissa färg', mount: farg },
  { id: 'horror', label: '🍭 Horror candy house', mount: horror },
  { id: 'laskiga', label: '👻 Läskiga huset', mount: laskiga },
  { id: 'bloody', label: '🩸 Bloody', mount: bloody },
  { id: 'alien', label: '👽 Aliens på månen', mount: alien },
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
// Helskärm: knappen visas bara om API:t finns, och tas bort om det ändå inte fungerar.
// Då (eller om API:t saknas, t.ex. iPhone/DuckDuckGo) visas en tips-ruta.
const root = document.documentElement;
const reqFs = root.requestFullscreen || root.webkitRequestFullscreen;
const isFs = () => document.fullscreenElement || document.webkitFullscreenElement;
const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
const touch = matchMedia('(pointer: coarse)').matches;

function showHint() {
  if (standalone || !touch || document.getElementById('fsHint')) return;
  try { if (localStorage.getItem('fsHintDismissed')) return; } catch { /* ignoreras */ }
  const hint = document.createElement('div');
  hint.id = 'fsHint';
  hint.innerHTML = '<span>För helskärm: öppna i Safari eller Chrome och välj “Lägg till på hemskärmen”.</span><button type="button" aria-label="Stäng">✕</button>';
  hint.querySelector('button').addEventListener('click', () => {
    hint.remove();
    try { localStorage.setItem('fsHintDismissed', '1'); } catch { /* ignoreras */ }
  });
  nav.after(hint);
}

if (standalone) {
  // redan helskärm/installerad – inget att göra
} else if (reqFs) {
  const fs = document.createElement('button');
  fs.type = 'button'; fs.id = 'fsBtn'; fs.textContent = '⛶'; fs.title = 'Helskärm'; fs.setAttribute('aria-label', 'Helskärm');
  fs.addEventListener('click', async () => {
    if (isFs()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    try { await reqFs.call(root); } catch { /* kontrolleras nedan */ }
    setTimeout(() => {
      if (isFs()) { try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch { /* ignoreras */ } }
      else { fs.remove(); showHint(); } // webbläsaren släppte inte in oss i helskärm
    }, 300);
  });
  nav.append(fs);
} else {
  showHint();
}
window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));

// Visar vilken commit/build som är live, för att bekräfta att deployen fungerade.
statusEl.textContent = `build ${__COMMIT__} · ${__BUILD_TIME__.slice(0, 16).replace('T', ' ')} UTC`;

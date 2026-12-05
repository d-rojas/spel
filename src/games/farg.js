import { newRound, targetColor, guess } from '../game/farg.js';

const rabbit = (side, x) => `
  <g class="hand" data-side="${side}" role="button" tabindex="0" aria-label="${side === 'left' ? 'Vänster' : 'Höger'} hand">
    <circle class="hit" cx="${x}" cy="150" r="62" fill="transparent"/>
    <circle class="ball" cx="${x}" cy="130" r="38" stroke="#0003" stroke-width="3"/>
    <circle cx="${x}" cy="168" r="17" fill="#f4efe9" stroke="#bdb3a8" stroke-width="3"/>
  </g>`;

export function mount(root) {
  root.innerHTML = `
    <section class="farg">
      <p class="prompt">Hitta färgen <strong id="target"></strong></p>
      <svg id="scene" viewBox="0 0 400 320" aria-label="Kanin som håller två färger">
        <g id="rabbit">
          <ellipse cx="170" cy="85" rx="16" ry="48" fill="#f4efe9" stroke="#bdb3a8" stroke-width="3"/>
          <ellipse cx="230" cy="85" rx="16" ry="48" fill="#f4efe9" stroke="#bdb3a8" stroke-width="3"/>
          <ellipse cx="170" cy="90" rx="7" ry="32" fill="#ffb7c5"/>
          <ellipse cx="230" cy="90" rx="7" ry="32" fill="#ffb7c5"/>
          <ellipse cx="200" cy="255" rx="62" ry="58" fill="#f4efe9" stroke="#bdb3a8" stroke-width="3"/>
          <line x1="150" y1="200" x2="62" y2="168" stroke="#f4efe9" stroke-width="22" stroke-linecap="round"/>
          <line x1="250" y1="200" x2="338" y2="168" stroke="#f4efe9" stroke-width="22" stroke-linecap="round"/>
          <circle cx="200" cy="150" r="52" fill="#f4efe9" stroke="#bdb3a8" stroke-width="3"/>
          <circle id="eyeL" cx="181" cy="142" r="6" fill="#333"/>
          <circle id="eyeR" cx="219" cy="142" r="6" fill="#333"/>
          <ellipse cx="200" cy="158" rx="7" ry="5" fill="#ff8fa3"/>
          <path id="mouth" d="M188 168 Q200 180 212 168" stroke="#333" stroke-width="3" fill="none" stroke-linecap="round"/>
        </g>
        ${rabbit('left', 62)}
        ${rabbit('right', 338)}
      </svg>
      <p id="msg" aria-live="polite"></p>
    </section>`;

  const target = root.querySelector('#target');
  const msg = root.querySelector('#msg');
  const scene = root.querySelector('#scene');
  let round = newRound();
  let locked = false;
  let timer = null;

  function render() {
    target.textContent = targetColor(round).name;
    for (const side of ['left', 'right']) {
      root.querySelector(`.hand[data-side="${side}"] .ball`).setAttribute('fill', round[side].hex);
    }
    scene.dataset.target = round.target; // för automatiska tester
    msg.textContent = '';
    scene.classList.remove('happy');
    locked = false;
  }

  function choose(side) {
    if (locked) return;
    const hand = root.querySelector(`.hand[data-side="${side}"]`);
    if (guess(round, side) === 'right') {
      locked = true;
      msg.textContent = 'Rätt! 🎉';
      scene.classList.add('happy');
      timer = setTimeout(() => {
        round = newRound(Math.random, round);
        render();
      }, 1400);
    } else {
      msg.textContent = 'Prova igen!';
      hand.classList.remove('shake');
      void hand.getBoundingClientRect(); // starta om animationen
      hand.classList.add('shake');
    }
  }

  for (const hand of root.querySelectorAll('.hand')) {
    hand.addEventListener('pointerdown', () => choose(hand.dataset.side));
    hand.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && choose(hand.dataset.side));
  }
  render();

  return () => clearTimeout(timer);
}

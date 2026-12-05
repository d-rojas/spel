import { newRound, check, hint } from '../game/farg.js';

const ear = (cx, rot) => `
  <g transform="rotate(${rot} ${cx} 80)">
    <ellipse cx="${cx}" cy="80" rx="27" ry="58" fill="url(#fur)" stroke="#e4d8cc" stroke-width="2"/>
    <ellipse cx="${cx}" cy="86" rx="14" ry="40" fill="#ffc0b8" opacity=".85"/>
  </g>`;

const hand = (side, x) => `
  <g class="hand" data-side="${side}">
    <circle class="ball" cx="${x}" cy="186" r="38" stroke="#0003" stroke-width="3"/>
    <circle cx="${x - 12}" cy="172" r="9" fill="#fff" opacity=".45"/>
    <circle cx="${x}" cy="232" r="21" fill="url(#fur)" stroke="#e4d8cc" stroke-width="2"/>
    <text class="label" x="${x}" y="282" text-anchor="middle"></text>
  </g>`;

export function mount(root) {
  root.innerHTML = `
    <section class="farg">
      <p class="prompt">Vilken färg blir det?</p>
      <svg id="scene" viewBox="0 0 400 390" aria-label="Kanin som håller två färger i händerna">
        <defs>
          <radialGradient id="fur" cx=".4" cy=".3" r=".8">
            <stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f6ece4"/>
          </radialGradient>
          <radialGradient id="iris" cx=".5" cy=".4" r=".7">
            <stop offset="0" stop-color="#7fc4ff"/><stop offset="1" stop-color="#1f5fd0"/>
          </radialGradient>
        </defs>
        <g id="rabbit">
          ${ear(125, -14)}
          ${ear(275, 14)}
          <ellipse cx="170" cy="372" rx="30" ry="15" fill="url(#fur)" stroke="#e4d8cc" stroke-width="2"/>
          <ellipse cx="230" cy="372" rx="30" ry="15" fill="url(#fur)" stroke="#e4d8cc" stroke-width="2"/>
          <ellipse cx="200" cy="312" rx="64" ry="60" fill="url(#fur)" stroke="#e4d8cc" stroke-width="2"/>
          <line x1="152" y1="272" x2="62" y2="236" stroke="#e4d8cc" stroke-width="30" stroke-linecap="round"/>
          <line x1="248" y1="272" x2="338" y2="236" stroke="#e4d8cc" stroke-width="30" stroke-linecap="round"/>
          <line x1="152" y1="272" x2="62" y2="236" stroke="url(#fur)" stroke-width="26" stroke-linecap="round"/>
          <line x1="248" y1="272" x2="338" y2="236" stroke="url(#fur)" stroke-width="26" stroke-linecap="round"/>
          <g id="head">
            <circle cx="200" cy="178" r="76" fill="url(#fur)" stroke="#e4d8cc" stroke-width="2"/>
            <path d="M188 104 q8 -16 22 -8 q-8 2 -6 10 z" fill="#fff" stroke="#e4d8cc" stroke-width="2"/>
            <circle cx="150" cy="200" r="17" fill="#ff9aa8" opacity=".55"/>
            <circle cx="250" cy="200" r="17" fill="#ff9aa8" opacity=".55"/>
            <g id="eyes">
              <circle cx="168" cy="172" r="15" fill="url(#iris)"/><circle cx="168" cy="174" r="8" fill="#14213d"/>
              <circle cx="173" cy="167" r="5" fill="#fff"/><circle cx="163" cy="179" r="2.5" fill="#fff"/>
              <circle cx="232" cy="172" r="15" fill="url(#iris)"/><circle cx="232" cy="174" r="8" fill="#14213d"/>
              <circle cx="237" cy="167" r="5" fill="#fff"/><circle cx="227" cy="179" r="2.5" fill="#fff"/>
            </g>
            <ellipse cx="200" cy="193" rx="7" ry="5" fill="#ff7f93"/>
            <path d="M200 198 v6 M184 204 Q200 222 216 204" stroke="#c0505f" stroke-width="3" fill="none" stroke-linecap="round"/>
          </g>
          <g id="bubble">
            <circle id="bubbleFill" cx="200" cy="50" r="38" fill="#ffffff66" stroke="#0004" stroke-width="3" stroke-dasharray="7 6"/>
            <text id="bubbleQ" x="200" y="64" text-anchor="middle">?</text>
          </g>
        </g>
        ${hand('left', 56)}
        ${hand('right', 344)}
      </svg>
      <div id="tiles" aria-live="polite"></div>
      <form id="form" autocomplete="off">
        <input id="answer" type="text" inputmode="text" lang="sv" autocapitalize="characters"
               autocomplete="off" autocorrect="off" spellcheck="false" maxlength="12" placeholder="Skriv färgen" aria-label="Skriv färgen" />
        <button id="send" type="submit">Svara</button>
      </form>
      <p id="msg" aria-live="polite"></p>
      <button id="next" type="button" hidden>Nästa färg ➜</button>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const scene = $('#scene');
  const tiles = $('#tiles');
  const form = $('#form');
  const input = $('#answer');
  const msg = $('#msg');
  const next = $('#next');
  let round = newRound();

  function renderTiles() {
    tiles.replaceChildren(
      ...hint(round).map(({ ch, shown }) => {
        const el = document.createElement('span');
        el.className = 'tile' + (shown ? ' shown' : '');
        el.textContent = shown ? ch : '';
        return el;
      }),
    );
  }

  function render() {
    for (const side of ['left', 'right']) {
      const g = $(`.hand[data-side="${side}"]`);
      g.querySelector('.ball').setAttribute('fill', round[side].hex);
      g.querySelector('.label').textContent = round[side].name;
    }
    $('#bubbleFill').setAttribute('fill', '#ffffff66');
    $('#bubbleFill').removeAttribute('stroke-dasharray');
    $('#bubbleFill').setAttribute('stroke-dasharray', '7 6');
    $('#bubbleQ').style.display = '';
    scene.classList.remove('happy');
    scene.dataset.answer = round.answer.name; // för automatiska tester
    msg.textContent = '';
    form.hidden = false;
    next.hidden = true;
    input.value = '';
    renderTiles();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = check(round, input.value);
    if (result === 'right') {
      $('#bubbleFill').setAttribute('fill', round.answer.hex);
      $('#bubbleFill').removeAttribute('stroke-dasharray');
      $('#bubbleQ').style.display = 'none';
      scene.classList.add('happy');
      msg.textContent = `Rätt! 🎉 ${round.left.name} + ${round.right.name} = ${round.answer.name}`;
      form.hidden = true;
      next.hidden = false;
      renderTiles();
    } else if (result === 'wrong') {
      msg.textContent = 'Nästan! Här kommer en bokstav till.';
      renderTiles();
      input.select();
    }
  });

  next.addEventListener('click', () => {
    round = newRound(Math.random, round);
    render();
    input.focus();
  });

  render();
  return () => {};
}

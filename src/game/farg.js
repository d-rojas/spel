// Ren logik för "Gissa färg" (ingen DOM): kaninen håller två färger,
// spelaren skriver vilken färg de blir när man blandar dem.

export const BASE = {
  RÖD: '#e63946',
  GUL: '#ffd23f',
  BLÅ: '#3d8bfd',
  GRÖN: '#2eb872',
  VIT: '#ffffff',
  SVART: '#222222',
};

export const MIXES = [
  { a: 'RÖD', b: 'GUL', name: 'ORANGE', hex: '#ff8c1a' },
  { a: 'BLÅ', b: 'GUL', name: 'GRÖN', hex: '#2eb872' },
  { a: 'RÖD', b: 'BLÅ', name: 'LILA', hex: '#9b5de5' },
  { a: 'RÖD', b: 'VIT', name: 'ROSA', hex: '#ff8fb8' },
  { a: 'BLÅ', b: 'VIT', name: 'LJUSBLÅ', hex: '#8fd3ff' },
  { a: 'SVART', b: 'VIT', name: 'GRÅ', hex: '#9a9a9a' },
  { a: 'RÖD', b: 'GRÖN', name: 'BRUN', hex: '#8d5a34' },
];

// En ny omgång: en blandning som skiljer sig från förra, med slumpad handplacering.
export function newRound(rng = Math.random, previous = null) {
  const pool = MIXES.filter((m) => !previous || m.name !== previous.answer.name);
  const mix = pool[Math.floor(rng() * pool.length)];
  const swap = rng() < 0.5;
  const hand = (name) => ({ name, hex: BASE[name] });
  return {
    left: hand(swap ? mix.b : mix.a),
    right: hand(swap ? mix.a : mix.b),
    answer: { name: mix.name, hex: mix.hex },
    wrong: 0,
    solved: false,
  };
}

// Versaler, utan mellanslag: "ljus blå" räknas som LJUSBLÅ.
export const normalize = (text) => text.toUpperCase().replace(/\s+/g, '');

// Returnerar 'right', 'wrong' eller null (tomt svar räknas inte).
export function check(round, text) {
  const t = normalize(text);
  if (!t) return null;
  if (t === round.answer.name) {
    round.solved = true;
    return 'right';
  }
  round.wrong += 1;
  return 'wrong';
}

// Rutor för svaret: varje fel gissning avslöjar en bokstav till (från början).
export function hint(round) {
  return [...round.answer.name].map((ch, i) => ({ ch, shown: round.solved || i < round.wrong }));
}

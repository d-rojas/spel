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
    revealed: new Set(), // positioner i svaret som hjälpen har avslöjat
    solved: false,
  };
}

// Versaler, utan mellanslag: "ljus blå" räknas som LJUSBLÅ.
export const normalize = (text) => text.toUpperCase().replace(/\s+/g, '');

// Returnerar 'right', 'wrong' eller null (tomt svar räknas inte).
// Varje fel svar avslöjar en bokstav på en slumpmässig, ännu dold position.
export function check(round, text, rng = Math.random) {
  const t = normalize(text);
  if (!t) return null;
  if (t === round.answer.name) {
    round.solved = true;
    return 'right';
  }
  round.wrong += 1;
  const hidden = [...round.answer.name].map((_, i) => i).filter((i) => !round.revealed.has(i));
  if (hidden.length) round.revealed.add(hidden[Math.floor(rng() * hidden.length)]);
  return 'wrong';
}

// Rutor för svaret: avslöjade bokstäver (och allt när man löst det) har shown = true.
export function hint(round) {
  return [...round.answer.name].map((ch, i) => ({ ch, shown: round.solved || round.revealed.has(i) }));
}

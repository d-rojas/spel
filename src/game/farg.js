// Ren logik för "Gissa färg" (ingen DOM).

export const COLORS = [
  { name: 'RÖD', hex: '#e63946' },
  { name: 'BLÅ', hex: '#3d8bfd' },
  { name: 'GUL', hex: '#ffd23f' },
  { name: 'GRÖN', hex: '#2eb872' },
  { name: 'ORANGE', hex: '#ff8c1a' },
  { name: 'LILA', hex: '#9b5de5' },
  { name: 'ROSA', hex: '#ff8fb8' },
  { name: 'BRUN', hex: '#8d5a34' },
];

// En ny omgång: två olika färger, en per hand, och en av dem är målet.
// Färgerna i föregående omgång undviks så att det alltid ändras.
export function newRound(rng = Math.random, previous = null) {
  const pool = COLORS.filter((c) => !previous || (c.name !== previous.left.name && c.name !== previous.right.name));
  const pick = (list) => list.splice(Math.floor(rng() * list.length), 1)[0];
  const left = pick(pool);
  const right = pick(pool);
  return { left, right, target: rng() < 0.5 ? 'left' : 'right' };
}

export const targetColor = (round) => round[round.target];

// side är 'left' eller 'right'. Returnerar 'right' (rätt) eller 'wrong'.
export function guess(round, side) {
  return side === round.target ? 'right' : 'wrong';
}

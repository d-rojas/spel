// Ren spellogik (ingen DOM) så den går att testa och återanvända.

export const WORDS = [
  'KATT', 'HUND', 'BOLL', 'SOL', 'MÅNE', 'HUS', 'BIL', 'FISK', 'ÄPPLE', 'GLASS',
  'BÅT', 'TRÄD', 'BLOMMA', 'STJÄRNA', 'HÄST', 'SKO', 'TÅG', 'KAKA', 'ROS', 'MUS',
];

const ALPHABET = 'ABCDEFGHIJKLMNOPRSTUVYÅÄÖ';
const COLORS = ['#ff5d73', '#ff9f1c', '#06b48a', '#a06cd5', '#3d8bfd'];

export function pickWord(rng = Math.random, previous = null) {
  const choices = WORDS.filter((w) => w !== previous);
  return choices[Math.floor(rng() * choices.length)];
}

export function createWorld(width, height, rng = Math.random, word = pickWord(rng)) {
  return {
    width, height, rng, word,
    found: [...word].map(() => false),
    won: false,
    balloons: [],
    spawnTimer: 0,
  };
}

export function newWord(world) {
  world.word = pickWord(world.rng, world.word);
  world.found = [...world.word].map(() => false);
  world.won = false;
  world.balloons = [];
  world.spawnTimer = 0;
}

function remainingLetters(world) {
  return [...world.word].filter((_, i) => !world.found[i]);
}

export function spawn(world) {
  const r = 34 + world.rng() * 20;
  const need = remainingLetters(world);
  // Ofta en bokstav som behövs, annars en slumpad, så det alltid går att komma vidare.
  const letter = need.length && world.rng() < 0.6
    ? need[Math.floor(world.rng() * need.length)]
    : ALPHABET[Math.floor(world.rng() * ALPHABET.length)];
  world.balloons.push({
    x: r + world.rng() * Math.max(1, world.width - 2 * r),
    y: world.height + r,
    r,
    speed: 45 + world.rng() * 55,
    color: COLORS[Math.floor(world.rng() * COLORS.length)],
    letter,
    wobble: 0,
  });
}

export function update(world, dt) {
  for (const b of world.balloons) {
    b.y -= b.speed * dt;
    if (b.wobble > 0) b.wobble = Math.max(0, b.wobble - dt);
  }
  // Ballonger som flyger iväg försvinner, utan straff.
  world.balloons = world.balloons.filter((b) => b.y + b.r > 0);
  if (world.won) return;
  world.spawnTimer -= dt;
  if (world.spawnTimer <= 0) {
    spawn(world);
    world.spawnTimer = 0.7;
  }
}

// Returnerar 'hit' (rätt bokstav, ballongen spricker), 'miss' (fel bokstav,
// ballongen skakar bara) eller null (tryckte på tomt).
export function tap(world, x, y) {
  if (world.won) return null;
  for (let i = world.balloons.length - 1; i >= 0; i--) {
    const b = world.balloons[i];
    if ((x - b.x) ** 2 + (y - b.y) ** 2 > b.r ** 2) continue;
    const idx = [...world.word].findIndex((ch, k) => ch === b.letter && !world.found[k]);
    if (idx === -1) {
      b.wobble = 0.4;
      return 'miss';
    }
    world.found[idx] = true;
    world.balloons.splice(i, 1);
    world.won = world.found.every(Boolean);
    return 'hit';
  }
  return null;
}

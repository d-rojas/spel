// Generativ bakgrundsmusik med WebAudio. Ingen ljudfil behövs: noter, ackord och rytm slumpas fram i realtid.
// style: 'candy' (olycksbådande speldosa) eller 'robots' (mörk ambient som övergår i pulserande jaktrytm).
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function reverbBuffer(ac, secs = 2.8) {
  const len = Math.floor(ac.sampleRate * secs);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  }
  return buf;
}

export function createMusic(ac, dest, style, rng = Math.random) {
  const bus = ac.createGain(); bus.gain.value = 0.9; bus.connect(dest);
  const dry = ac.createGain(); dry.gain.value = 0.8; dry.connect(bus);
  const verb = ac.createConvolver(); verb.buffer = reverbBuffer(ac);
  const wet = ac.createGain(); wet.gain.value = 0.6; verb.connect(wet); wet.connect(bus);

  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); // delat brus till slag och sus
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const route = (node, wetAmt) => {
    node.connect(dry);
    const s = ac.createGain(); s.gain.value = wetAmt; node.connect(s); s.connect(verb);
  };
  const env = (g, t, peak, attack, dur) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  };

  // ---------- Röster ----------
  function bell(t, f, vol, dur, inharmonic = false) { // speldosa / metallklang
    const parts = inharmonic ? [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]] : [[1, 1], [2, 0.35], [3, 0.12]];
    const g = ac.createGain(); env(g, t, vol, 0.004, dur); route(g, 0.55);
    for (const [r, v] of parts) {
      const o = ac.createOscillator(), pg = ac.createGain();
      o.type = 'sine'; o.frequency.value = f * r; pg.gain.value = v;
      o.connect(pg); pg.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  function pad(t, freqs, dur, vol, cutoff) { // mjuk, långsam ackordmatta
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 0.7;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.4);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    lp.connect(g); route(g, 0.4);
    for (const f of freqs) for (const det of [-7, 7]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  function thud(t, vol) { // bastrumma
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    env(g, t, vol, 0.003, 0.3); o.connect(g); route(g, 0.1); o.start(t); o.stop(t + 0.35);
  }
  function bass(t, f, dur, vol) { // pulserande bas
    const o = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, t); lp.frequency.exponentialRampToValueAtTime(140, t + dur);
    env(g, t, vol, 0.005, dur); o.connect(lp); lp.connect(g); route(g, 0.05); o.start(t); o.stop(t + dur + 0.05);
  }
  function tick(t, vol, hp = 6500) { // hi-hat
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp;
    env(g, t, vol, 0.002, 0.05); s.connect(f); f.connect(g); route(g, 0.15); s.start(t, rng() * 1.5); s.stop(t + 0.06);
  }
  function swell(t, dur, vol) { // kusligt sus som sveper upp och ner
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(1400, t + dur * 0.5); f.frequency.exponentialRampToValueAtTime(250, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.5); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); route(g, 0.7); s.start(t); s.stop(t + dur + 0.1);
  }

  // ---------- Kompositörer (ett anrop per steg) ----------
  let intensity = 0, target = 0;

  // Speldosa i a-moll över ackorden Am – F – Dm – E, 66 BPM. Mer dissonans och fler toner när något är nära.
  const SCALE = []; // a-moll (harmonisk), MIDI 69..93
  for (let base = 57; base <= 81; base += 12) for (const d of [0, 2, 3, 5, 7, 8, 11]) if (base + d >= 69 && base + d <= 93) SCALE.push(base + d);
  const CHORDS = [[45, 48, 52], [41, 45, 48], [38, 41, 45], [40, 44, 47]];
  let walk = 7;
  const candy = {
    step: 60 / 66 / 2,
    onStep(i, t) {
      const bar = Math.floor(i / 8) % 4, pos = i % 8, chord = CHORDS[bar];
      if (pos === 0) {
        pad(t, chord.map(hz), 8 * candy.step * 1.1, 0.045, 420);
        bell(t, hz(chord[0]), 0.1, 3); // ackordets grundton, en oktav över mattan
        const goal = pick(chord, rng) % 12 + 72; // melodin landar på en ackordston i början av varje takt
        walk = SCALE.reduce((best, n, k) => (Math.abs(n - goal) < Math.abs(SCALE[best] - goal) ? k : best), 0);
      }
      if (rng() < 0.42 + 0.4 * intensity) {
        walk = Math.max(0, Math.min(SCALE.length - 1, walk + pick([-2, -1, -1, 1, 1, 2], rng)));
        const f = hz(SCALE[walk]);
        bell(t, f, 0.085, 2.4);
        if (rng() < 0.05 + 0.3 * intensity) bell(t + 0.02, f * 2 ** (1 / 12) * (rng() < 0.5 ? 1 : 2 ** (5 / 12)), 0.05, 1.8); // falsk ton
      }
      if (intensity > 0.65 && pos === 0) { bell(t, hz(96), 0.04, 3); bell(t, hz(97), 0.04, 3); } // gäll dissonans
      if (pos === 0 && bar === 0 && rng() < 0.25) swell(t, 6, 0.025 + 0.02 * intensity);
    },
  };

  // Mörk ambient i d-frygiskt. Lugn före vaknandet, sedan en tung pulserande jaktrytm (110 BPM).
  const PHRYGIAN = [62, 63, 65, 67, 69, 70, 72];
  const BASS_PATTERN = [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const BASS_NOTES = [38, 38, 41, 38, 38, 39, 38, 41];
  const robots = {
    step: 60 / 110 / 4,
    onStep(i, t) {
      const bar = Math.floor(i / 16), pos = i % 16, chase = intensity >= 0.5;
      if (i % 64 === 0) pad(t, [hz(26), hz(33), hz(38)], 64 * robots.step * 1.05, 0.11, 170); // evig dyster ton
      if (!chase) {
        if (pos === 0 && bar % 2 === 0) swell(t, 6, 0.03);
        if (rng() < 0.025) bell(t, hz(pick(PHRYGIAN, rng) + (rng() < 0.5 ? 0 : 12)), 0.05, 4, true); // metalliskt klang i mörkret
        if (pos === 0 && bar % 4 === 0 && rng() < 0.5) thud(t, 0.18); // avlägset dunk
        return;
      }
      const power = 0.35 + 0.25 * intensity;
      if (pos % 4 === 0) thud(t, power);
      if (BASS_PATTERN[pos]) bass(t, hz(BASS_NOTES[(bar * 2 + (pos >> 3)) % BASS_NOTES.length]), robots.step * 1.8, 0.1 + 0.06 * intensity);
      if (pos % 4 === 2) tick(t, 0.05 + 0.04 * intensity);
      else if (pos % 2 === 1) tick(t, 0.018, 9000);
      if (pos === 0 && bar % 2 === 0) pad(t, [hz(50), hz(51), hz(57)], 2 * 16 * robots.step, 0.035, 900); // spänd ackordstöt
      if (intensity > 0.85 && pos % 8 === 0) bell(t, hz(pick(PHRYGIAN, rng) + 12), 0.04, 1.2, true);
    },
  };
  const composer = style === 'robots' ? robots : candy;

  // ---------- Schemaläggare (planerar framåt så att tonerna blir exakta) ----------
  let nextT = ac.currentTime + 0.1, i = 0, timer = null, stopped = false;
  function pump(until) {
    intensity += (target - intensity) * 0.3;
    while (nextT < until) { composer.onStep(i, nextT); nextT += composer.step; i++; }
  }
  timer = setInterval(() => pump(ac.currentTime + 0.5), 120);
  pump(ac.currentTime + 0.5);

  return {
    setIntensity(v) { target = clamp01(v); },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      const t = ac.currentTime;
      bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + 0.6);
      setTimeout(() => { try { bus.disconnect(); } catch { /* redan bortkopplad */ } }, 4000);
    },
    pump, // för offline-rendering i tester
    get intensity() { return intensity; },
  };
}

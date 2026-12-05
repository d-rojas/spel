// Litet WebAudio-hjälpmodul. Startas först efter användarens första tryck (webbläsarkrav).
export function createAudio() {
  let ac = null, drone = null, muted = false;
  return {
    init() {
      if (ac) return;
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        const o = ac.createOscillator(); drone = ac.createGain();
        o.type = 'sawtooth'; o.frequency.value = 46; drone.gain.value = 0.025;
        const lfo = ac.createOscillator(); const lg = ac.createGain();
        lfo.frequency.value = 0.15; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
        o.connect(drone); drone.connect(ac.destination); o.start(); lfo.start();
      } catch { ac = null; }
    },
    tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
      if (!ac || muted) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
    },
    toggleMute() {
      muted = !muted;
      if (drone) drone.gain.value = muted ? 0 : 0.025;
      return muted;
    },
    get ready() { return !!ac && !muted; },
    close() { if (ac) ac.close(); ac = null; },
  };
}

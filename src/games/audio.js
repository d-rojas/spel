// Delat ljud för spelen: ljudeffekter + generativ bakgrundsmusik. Startas först efter användarens första tryck.
import { createMusic } from './music.js';

export function createAudio() {
  let ac = null, sfx = null, musicOut = null, music = null, muted = false;
  return {
    init() {
      if (ac) { ac.resume?.(); return; }
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        sfx = ac.createGain(); sfx.connect(ac.destination);
        musicOut = ac.createGain(); musicOut.gain.value = 0.55; musicOut.connect(ac.destination);
        if (muted) { sfx.gain.value = 0; musicOut.gain.value = 0; }
      } catch { ac = null; }
    },
    startMusic(style) { // style: 'candy' | 'robots'
      if (!ac) return;
      music?.stop();
      music = createMusic(ac, musicOut, style);
    },
    stopMusic() { music?.stop(); music = null; },
    setIntensity(v) { music?.setIntensity(v); },
    tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
      if (!ac || muted) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur);
    },
    toggleMute() {
      muted = !muted;
      if (ac) { sfx.gain.value = muted ? 0 : 1; musicOut.gain.value = muted ? 0 : 0.55; }
      return muted;
    },
    get ready() { return !!ac && !muted; },
    close() { music?.stop(); music = null; if (ac) ac.close(); ac = null; },
  };
}

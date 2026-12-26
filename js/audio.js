/**
 * Synthèse audio procédurale via Web Audio API (aucun fichier externe requis).
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicTimer = null;
    this.enabledSfx = true;
    this.enabledMusic = true;
    this.volume = 0.7;
    this.isPlayingMusic = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  configure({ sfx = true, music = true, volume = 0.7 }) {
    this.enabledSfx = Boolean(sfx);
    this.enabledMusic = Boolean(music);
    this.volume = Math.max(0, Math.min(1, Number(volume)));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
    if (!this.enabledMusic) {
      this.stopMusic();
    } else if (this.ctx && !this.isPlayingMusic) {
      this.startMusic();
    }
  }

  toggleMuteAll() {
    const anyOn = this.enabledSfx || this.enabledMusic;
    if (anyOn) {
      this.prevSfx = this.enabledSfx;
      this.prevMusic = this.enabledMusic;
      this.enabledSfx = false;
      this.enabledMusic = false;
      this.stopMusic();
      return false;
    }
    this.enabledSfx = this.prevSfx ?? true;
    this.enabledMusic = this.prevMusic ?? true;
    this.ensureContext();
    if (this.enabledMusic) this.startMusic();
    return true;
  }

  playTone(freq, duration = 0.14, type = "sine", peakGain = 0.18, slideTo = null) {
    if (!this.enabledSfx) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playFreqSwitch(freqKey) {
    const map = { dawn: 523.25, eclipse: 392.0, zenith: 659.25 };
    this.playTone(map[freqKey] || 440, 0.09, "triangle", 0.12);
  }

  playAccord(combo = 1) {
    const boost = Math.min(220, (combo - 1) * 18);
    this.playTone(587.33 + boost, 0.16, "sine", 0.16, 880 + boost);
  }

  playMismatch() {
    this.playTone(155, 0.22, "sawtooth", 0.14, 95);
  }

  playPurge() {
    this.playTone(420, 0.25, "sine", 0.15, 190);
  }

  playPulse() {
    this.playTone(220, 0.45, "triangle", 0.22, 660);
    setTimeout(() => this.playTone(440, 0.35, "sine", 0.14, 880), 70);
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.26, "triangle", 0.16), idx * 95);
    });
  }

  playDefeat() {
    [330, 293.66, 246.94, 185].forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.28, "sawtooth", 0.12), idx * 120);
    });
  }

  startMusic() {
    if (!this.enabledMusic || this.isPlayingMusic) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.isPlayingMusic = true;
    const notes = [146.83, 174.61, 220.0, 196.0]; // Ré mineur céleste doux
    let step = 0;

    this.musicTimer = window.setInterval(() => {
      if (!this.enabledMusic || !this.ctx || !this.masterGain) return;
      if (this.ctx.state !== "running") return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(notes[step % notes.length], now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.9);
      step += 1;
    }, 1900);
  }

  stopMusic() {
    this.isPlayingMusic = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

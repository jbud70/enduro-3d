// Atari VCS / TIA-inspired Web Audio Synthesizer for Enduro 3D
// Zero external audio assets — pure procedural retro arcade sound!

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidGain = null;
    this.skidFilter = null;
    this.noiseBuf = null;
  }

  unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.28;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Shared white noise buffer for tires, wind, and Atari crunch crashes
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const out = noiseBuf.getChannelData(0);
      let lfsr = 0xACE1; // 16-bit LFSR gives gritty authentic Atari VCS noise texture!
      for (let i = 0; i < bufSize; i++) {
        const bit = ((lfsr >> 0) ^ (lfsr >> 2) ^ (lfsr >> 3) ^ (lfsr >> 5)) & 1;
        lfsr = (lfsr >> 1) | (bit << 15);
        out[i] = (lfsr & 1) ? 0.85 : -0.85;
      }
      this.noiseBuf = noiseBuf;

      // Engine synth: gritty sawtooth + sub-square through lowpass filter
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 2.5;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;

      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 27.5;

      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.45;

      osc1.connect(engFilter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // Continuous tire skid / off-road / blizzard noise layer
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 950;
      skidFilter.Q.value = 1.6;

      const skidGain = ctx.createGain();
      skidGain.gain.value = 0.0;

      noiseSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      noiseSrc.start();

      this.skidFilter = skidFilter;
      this.skidGain = skidGain;
      this.started = true;
    } catch {
      // Audio unavailable
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  updateEngine(speedRatio, gear, active, skidAmount, offRoad, snowIntensity) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.skidGain.gain.setTargetAtTime(0.0, now, 0.08);
      return;
    }

    // Virtual gearbox RPM sawtooth pitch curve (gives classic Enduro rising roar + gear shifts!)
    const gearMin = (gear - 1) * 0.24;
    const gearSpan = 0.30;
    const localRpm = Math.max(0, Math.min(1.15, (speedRatio - gearMin) / gearSpan));
    const baseFreq = 46 + localRpm * 108 + (gear - 1) * 14 + speedRatio * 28;

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 0.502, now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(280 + speedRatio * 750 + localRpm * 240, now, 0.04);
    this.engineGain.gain.setTargetAtTime(0.16 + speedRatio * 0.14, now, 0.05);

    // Skid / off-road rumble / icy wind hiss
    const totalNoise = Math.min(1, skidAmount * 0.55 + (offRoad ? 0.5 : 0) + snowIntensity * 0.12);
    const freq = offRoad ? 260 : (skidAmount > 0.2 ? 1250 : 620);
    this.skidFilter.frequency.setTargetAtTime(freq, now, 0.04);
    this.skidGain.gain.setTargetAtTime(totalNoise * 0.22, now, 0.04);
  }

  playPass(isOvertake = true) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    if (isOvertake) {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.055);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    } else {
      // Rival re-passed you
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.07);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    }
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playCrash() {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // Crunchy Atari LFSR noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(900, now);
    flt.frequency.exponentialRampToValueAtTime(140, now + 0.28);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.32);

    // Low square impact punch
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.22);
    og.gain.setValueAtTime(0.35, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playFanfare(type = 'quota') {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes =
      type === 'quota'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'day'
        ? [440, 554.37, 659.25, 880, 1108.73]
        : [392, 349.23, 311.13, 261.63, 196]; // gameover

    const dur = type === 'gameover' ? 0.16 : 0.095;
    notes.forEach((freq, idx) => {
      const t = now + idx * dur;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.20, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur * 1.2);
    });
  }
}

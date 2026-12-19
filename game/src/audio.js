// Khatulistiwa Run — procedural sound. No audio files: the engine is two
// detuned oscillators through a low-pass filter whose pitch follows the
// throttle, the wind is filtered noise that rises with airspeed, and the
// ring chime, stall horn and touchdown thump are short synth envelopes.
// Browsers require a gesture first, so everything starts on first input.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // Engine: sawtooth + sub sine, low-passed.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.oscA = ctx.createOscillator();
    this.oscA.type = "sawtooth";
    this.oscB = ctx.createOscillator();
    this.oscB.type = "square";
    const sub = ctx.createGain(); sub.gain.value = 0.5;
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(sub); sub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.oscA.start(); this.oscB.start();

    // Wind: looping noise buffer through a band-pass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSource.start();
  }

  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 0.25 + plane.throttle * 0.75;
    this.oscA.frequency.setTargetAtTime(46 + rpm * 74, t, 0.08);
    this.oscB.frequency.setTargetAtTime(23 + rpm * 37, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(
      this.muted ? 0 : flying ? 0.05 + plane.throttle * 0.11 : 0.02, t, 0.12);
    const windK = Math.min(1, plane.speed / 85);
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : windK * windK * 0.16, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(480 + windK * 900, t, 0.2);
  }

  tone(freq, dur, type = "sine", gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ring(bullseye, combo) {
    const base = 660 + Math.min(combo, 8) * 55;
    this.tone(base, 0.32, "sine", 0.18);
    this.tone(base * 1.5, 0.4, "sine", 0.13, 0.07);
    if (bullseye) this.tone(base * 2, 0.55, "triangle", 0.16, 0.14);
  }

  stallHorn() { this.tone(392, 0.22, "square", 0.05); }

  thump(hard) {
    this.tone(hard ? 58 : 74, 0.34, "sine", hard ? 0.34 : 0.2, 0, 34);
  }

  crash() {
    this.tone(90, 0.9, "sawtooth", 0.3, 0, 28);
    this.tone(1400, 0.4, "square", 0.06, 0, 220);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.5, "triangle", 0.16, i * 0.13));
  }

  click() { this.tone(880, 0.07, "triangle", 0.08); }
}
